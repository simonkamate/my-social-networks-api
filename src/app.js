const express = require("express");
const cors = require("cors");
const db = require("./db");

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

function row(table, id) {
  return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
}

function notFound(res, resource = "Resource") {
  return res.status(404).json({ error: `${resource} not found` });
}

function errorResponse(res, err) {
  if (err.code === "SQLITE_CONSTRAINT_UNIQUE") {
    return res.status(409).json({ error: "Duplicate value violates a unique constraint" });
  }
  if (err.code && err.code.startsWith("SQLITE_CONSTRAINT")) {
    return res.status(400).json({ error: err.message });
  }
  return res.status(500).json({ error: err.message });
}

function requireFields(body, fields) {
  const missing = fields.filter((field) => body[field] === undefined || body[field] === null || body[field] === "");
  if (missing.length) {
    const err = new Error(`Missing required fields: ${missing.join(", ")}`);
    err.status = 400;
    throw err;
  }
}

function insert(table, data) {
  const keys = Object.keys(data);
  const placeholders = keys.map(() => "?").join(", ");
  const result = db.prepare(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${placeholders})`).run(...keys.map((key) => data[key]));
  return row(table, result.lastInsertRowid);
}

function update(table, id, data) {
  const keys = Object.keys(data);
  if (!keys.length) return row(table, id);
  db.prepare(`UPDATE ${table} SET ${keys.map((key) => `${key} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((key) => data[key]), id);
  return row(table, id);
}

function listWithRelations(table, relations = []) {
  const items = db.prepare(`SELECT * FROM ${table}`).all();
  return items.map((item) => {
    const enriched = { ...item };
    relations.forEach(({ key, sql, params }) => {
      enriched[key] = db.prepare(sql).all(...params(item));
    });
    return enriched;
  });
}

app.get("/", (req, res) => {
  res.json({
    name: "My Social Networks API",
    version: "1.0.0",
    documentation: "/api-docs",
    health: "/health"
  });
});

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.get("/api-docs", (req, res) => {
  res.json({
    title: "My Social Networks API",
    description: "Postman collection available in postman/My-Social-Networks.postman_collection.json",
    openapi: "Use the Postman collection for endpoint examples."
  });
});

// Users
app.get("/users", (req, res) => res.json(db.prepare("SELECT * FROM users").all()));
app.post("/users", (req, res, next) => {
  try {
    requireFields(req.body, ["first_name", "last_name", "email"]);
    const user = insert("users", {
      first_name: req.body.first_name,
      last_name: req.body.last_name,
      email: req.body.email,
      password_hash: req.body.password_hash || null,
      avatar: req.body.avatar || null
    });
    res.status(201).json(user);
  } catch (err) { next(err); }
});
app.get("/users/:id", (req, res) => {
  const user = row("users", req.params.id);
  if (!user) return notFound(res, "User");
  res.json(user);
});
app.put("/users/:id", (req, res, next) => {
  try {
    const current = row("users", req.params.id);
    if (!current) return notFound(res, "User");
    const data = {};
    ["first_name", "last_name", "email", "password_hash", "avatar"].forEach((key) => {
      if (req.body[key] !== undefined) data[key] = req.body[key];
    });
    data.updated_at = new Date().toISOString();
    res.json(update("users", req.params.id, data));
  } catch (err) { next(err); }
});
app.patch("/users/:id", (req, res, next) => {
  try {
    if (!row("users", req.params.id)) return notFound(res, "User");
    const data = {};
    ["first_name", "last_name", "email", "password_hash", "avatar"].forEach((key) => {
      if (req.body[key] !== undefined) data[key] = req.body[key];
    });
    data.updated_at = new Date().toISOString();
    res.json(update("users", req.params.id, data));
  } catch (err) { next(err); }
});
app.delete("/users/:id", (req, res) => {
  const result = db.prepare("DELETE FROM users WHERE id = ?").run(req.params.id);
  if (!result.changes) return notFound(res, "User");
  res.status(204).send();
});

// Events
app.get("/events", (req, res) => res.json(db.prepare("SELECT * FROM events").all()));
app.post("/events", (req, res, next) => {
  try {
    requireFields(req.body, ["name", "start_at", "end_at"]);
    const event = insert("events", {
      name: req.body.name,
      description: req.body.description || null,
      start_at: req.body.start_at,
      end_at: req.body.end_at,
      location: req.body.location || null,
      cover_image: req.body.cover_image || null,
      visibility: req.body.visibility || "public",
      shopping_list_enabled: req.body.shopping_list_enabled ? 1 : 0,
      carpool_enabled: req.body.carpool_enabled ? 1 : 0
    });
    res.status(201).json(event);
  } catch (err) { next(err); }
});
app.get("/events/:id", (req, res) => {
  const event = row("events", req.params.id);
  if (!event) return notFound(res, "Event");
  const organizers = db.prepare("SELECT u.* FROM users u JOIN event_organizers eo ON eo.user_id=u.id WHERE eo.event_id=?").all(req.params.id);
  const participants = db.prepare("SELECT u.* FROM users u JOIN event_participants ep ON ep.user_id=u.id WHERE ep.event_id=?").all(req.params.id);
  res.json({ ...event, organizers, participants });
});
app.put("/events/:id", (req, res, next) => {
  try {
    if (!row("events", req.params.id)) return notFound(res, "Event");
    requireFields(req.body, ["name", "start_at", "end_at"]);
    const data = {};
    ["name","description","start_at","end_at","location","cover_image","visibility","shopping_list_enabled","carpool_enabled"].forEach((key) => {
      if (req.body[key] !== undefined) data[key] = typeof req.body[key] === "boolean" ? (req.body[key] ? 1 : 0) : req.body[key];
    });
    data.updated_at = new Date().toISOString();
    res.json(update("events", req.params.id, data));
  } catch (err) { next(err); }
});
app.patch("/events/:id", (req, res, next) => {
  try {
    if (!row("events", req.params.id)) return notFound(res, "Event");
    const data = {};
    ["name","description","start_at","end_at","location","cover_image","visibility","shopping_list_enabled","carpool_enabled"].forEach((key) => {
      if (req.body[key] !== undefined) data[key] = typeof req.body[key] === "boolean" ? (req.body[key] ? 1 : 0) : req.body[key];
    });
    data.updated_at = new Date().toISOString();
    res.json(update("events", req.params.id, data));
  } catch (err) { next(err); }
});
app.delete("/events/:id", (req, res) => {
  const result = db.prepare("DELETE FROM events WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Event");
  res.status(204).send();
});
app.post("/events/:id/organizers/:userId", (req, res, next) => {
  try {
    if (!row("events", req.params.id) || !row("users", req.params.userId)) return notFound(res, "Event or user");
    db.prepare("INSERT INTO event_organizers(event_id,user_id) VALUES (?,?)").run(req.params.id, req.params.userId);
    res.status(201).json({ event_id: Number(req.params.id), user_id: Number(req.params.userId), role: "organizer" });
  } catch (err) { next(err); }
});
app.delete("/events/:id/organizers/:userId", (req, res) => {
  const result = db.prepare("DELETE FROM event_organizers WHERE event_id=? AND user_id=?").run(req.params.id, req.params.userId);
  if (!result.changes) return notFound(res, "Organizer");
  res.status(204).send();
});
app.post("/events/:id/participants/:userId", (req, res, next) => {
  try {
    if (!row("events", req.params.id) || !row("users", req.params.userId)) return notFound(res, "Event or user");
    db.prepare("INSERT INTO event_participants(event_id,user_id) VALUES (?,?)").run(req.params.id, req.params.userId);
    res.status(201).json({ event_id: Number(req.params.id), user_id: Number(req.params.userId), role: "participant" });
  } catch (err) { next(err); }
});
app.delete("/events/:id/participants/:userId", (req, res) => {
  const result = db.prepare("DELETE FROM event_participants WHERE event_id=? AND user_id=?").run(req.params.id, req.params.userId);
  if (!result.changes) return notFound(res, "Participant");
  res.status(204).send();
});

// Groups
app.get("/groups", (req, res) => res.json(db.prepare("SELECT * FROM groups").all()));
app.post("/groups", (req, res, next) => {
  try {
    requireFields(req.body, ["name"]);
    const group = insert("groups", {
      name: req.body.name,
      description: req.body.description || null,
      icon: req.body.icon || null,
      cover_image: req.body.cover_image || null,
      type: req.body.type || "public",
      members_can_publish: req.body.members_can_publish ? 1 : 0,
      members_can_create_events: req.body.members_can_create_events ? 1 : 0
    });
    res.status(201).json(group);
  } catch (err) { next(err); }
});
app.get("/groups/:id", (req, res) => {
  const group = row("groups", req.params.id);
  if (!group) return notFound(res, "Group");
  const members = db.prepare("SELECT u.* FROM users u JOIN group_members gm ON gm.user_id=u.id WHERE gm.group_id=?").all(req.params.id);
  const admins = db.prepare("SELECT u.* FROM users u JOIN group_admins ga ON ga.user_id=u.id WHERE ga.group_id=?").all(req.params.id);
  res.json({ ...group, members, admins });
});
app.put("/groups/:id", (req, res, next) => {
  try {
    if (!row("groups", req.params.id)) return notFound(res, "Group");
    requireFields(req.body, ["name"]);
    const data = {};
    ["name","description","icon","cover_image","type","members_can_publish","members_can_create_events"].forEach((key) => {
      if (req.body[key] !== undefined) data[key] = typeof req.body[key] === "boolean" ? (req.body[key] ? 1 : 0) : req.body[key];
    });
    data.updated_at = new Date().toISOString();
    res.json(update("groups", req.params.id, data));
  } catch (err) { next(err); }
});
app.patch("/groups/:id", (req, res, next) => {
  try {
    if (!row("groups", req.params.id)) return notFound(res, "Group");
    const data = {};
    ["name","description","icon","cover_image","type","members_can_publish","members_can_create_events"].forEach((key) => {
      if (req.body[key] !== undefined) data[key] = typeof req.body[key] === "boolean" ? (req.body[key] ? 1 : 0) : req.body[key];
    });
    data.updated_at = new Date().toISOString();
    res.json(update("groups", req.params.id, data));
  } catch (err) { next(err); }
});
app.delete("/groups/:id", (req, res) => {
  const result = db.prepare("DELETE FROM groups WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Group");
  res.status(204).send();
});
app.post("/groups/:id/members/:userId", (req, res, next) => {
  try {
    if (!row("groups", req.params.id) || !row("users", req.params.userId)) return notFound(res, "Group or user");
    db.prepare("INSERT INTO group_members(group_id,user_id) VALUES (?,?)").run(req.params.id, req.params.userId);
    res.status(201).json({ group_id: Number(req.params.id), user_id: Number(req.params.userId), role: "member" });
  } catch (err) { next(err); }
});
app.delete("/groups/:id/members/:userId", (req, res) => {
  const result = db.prepare("DELETE FROM group_members WHERE group_id=? AND user_id=?").run(req.params.id, req.params.userId);
  if (!result.changes) return notFound(res, "Member");
  res.status(204).send();
});
app.post("/groups/:id/admins/:userId", (req, res, next) => {
  try {
    if (!row("groups", req.params.id) || !row("users", req.params.userId)) return notFound(res, "Group or user");
    db.prepare("INSERT INTO group_admins(group_id,user_id) VALUES (?,?)").run(req.params.id, req.params.userId);
    res.status(201).json({ group_id: Number(req.params.id), user_id: Number(req.params.userId), role: "admin" });
  } catch (err) { next(err); }
});
app.delete("/groups/:id/admins/:userId", (req, res) => {
  const result = db.prepare("DELETE FROM group_admins WHERE group_id=? AND user_id=?").run(req.params.id, req.params.userId);
  if (!result.changes) return notFound(res, "Admin");
  res.status(204).send();
});

// Discussion threads and messages
app.get("/threads", (req, res) => res.json(db.prepare("SELECT * FROM threads").all()));
app.post("/threads", (req, res, next) => {
  try {
    requireFields(req.body, ["title"]);
    if ((req.body.group_id === undefined) === (req.body.event_id === undefined)) {
      return res.status(400).json({ error: "A thread must belong to exactly one group or one event" });
    }
    if (req.body.group_id && !row("groups", req.body.group_id)) return notFound(res, "Group");
    if (req.body.event_id && !row("events", req.body.event_id)) return notFound(res, "Event");
    const thread = insert("threads", { title: req.body.title, group_id: req.body.group_id || null, event_id: req.body.event_id || null });
    res.status(201).json(thread);
  } catch (err) { next(err); }
});
app.get("/threads/:id", (req, res) => {
  const thread = row("threads", req.params.id);
  if (!thread) return notFound(res, "Thread");
  const messages = db.prepare("SELECT * FROM messages WHERE thread_id=?").all(req.params.id);
  res.json({ ...thread, messages });
});
app.put("/threads/:id", (req, res, next) => {
  try {
    if (!row("threads", req.params.id)) return notFound(res, "Thread");
    requireFields(req.body, ["title"]);
    res.json(update("threads", req.params.id, { title: req.body.title }));
  } catch (err) { next(err); }
});
app.patch("/threads/:id", (req, res, next) => {
  try {
    if (!row("threads", req.params.id)) return notFound(res, "Thread");
    res.json(update("threads", req.params.id, req.body.title ? { title: req.body.title } : {}));
  } catch (err) { next(err); }
});
app.delete("/threads/:id", (req, res) => {
  const result = db.prepare("DELETE FROM threads WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Thread");
  res.status(204).send();
});
app.post("/threads/:id/messages", (req, res, next) => {
  try {
    if (!row("threads", req.params.id)) return notFound(res, "Thread");
    requireFields(req.body, ["author_id", "content"]);
    if (!row("users", req.body.author_id)) return notFound(res, "Author");
    const message = insert("messages", { thread_id: Number(req.params.id), author_id: req.body.author_id, content: req.body.content });
    res.status(201).json(message);
  } catch (err) { next(err); }
});
app.get("/messages/:id", (req, res) => {
  const message = row("messages", req.params.id);
  if (!message) return notFound(res, "Message");
  const comments = db.prepare("SELECT * FROM message_comments WHERE message_id=?").all(req.params.id);
  res.json({ ...message, comments });
});
app.patch("/messages/:id", (req, res, next) => {
  try {
    if (!row("messages", req.params.id)) return notFound(res, "Message");
    res.json(update("messages", req.params.id, req.body.content ? { content: req.body.content } : {}));
  } catch (err) { next(err); }
});
app.delete("/messages/:id", (req, res) => {
  const result = db.prepare("DELETE FROM messages WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Message");
  res.status(204).send();
});
app.post("/messages/:id/comments", (req, res, next) => {
  try {
    if (!row("messages", req.params.id)) return notFound(res, "Message");
    requireFields(req.body, ["author_id", "content"]);
    if (!row("users", req.body.author_id)) return notFound(res, "Author");
    const comment = insert("message_comments", { message_id: Number(req.params.id), author_id: req.body.author_id, content: req.body.content });
    res.status(201).json(comment);
  } catch (err) { next(err); }
});
app.delete("/message-comments/:id", (req, res) => {
  const result = db.prepare("DELETE FROM message_comments WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Comment");
  res.status(204).send();
});

// Photo albums
app.get("/albums", (req, res) => res.json(db.prepare("SELECT * FROM albums").all()));
app.post("/albums", (req, res, next) => {
  try {
    requireFields(req.body, ["event_id", "name"]);
    if (!row("events", req.body.event_id)) return notFound(res, "Event");
    const album = insert("albums", { event_id: req.body.event_id, name: req.body.name });
    res.status(201).json(album);
  } catch (err) { next(err); }
});
app.get("/albums/:id", (req, res) => {
  const album = row("albums", req.params.id);
  if (!album) return notFound(res, "Album");
  const photos = db.prepare("SELECT * FROM photos WHERE album_id=?").all(req.params.id);
  res.json({ ...album, photos });
});
app.patch("/albums/:id", (req, res, next) => {
  try {
    if (!row("albums", req.params.id)) return notFound(res, "Album");
    res.json(update("albums", req.params.id, req.body.name ? { name: req.body.name } : {}));
  } catch (err) { next(err); }
});
app.delete("/albums/:id", (req, res) => {
  const result = db.prepare("DELETE FROM albums WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Album");
  res.status(204).send();
});
app.post("/albums/:id/photos", (req, res, next) => {
  try {
    if (!row("albums", req.params.id)) return notFound(res, "Album");
    requireFields(req.body, ["publisher_id", "url"]);
    const album = row("albums", req.params.id);
    const participant = db.prepare("SELECT 1 FROM event_participants WHERE event_id=? AND user_id=?").get(album.event_id, req.body.publisher_id);
    if (!participant) return res.status(403).json({ error: "The photo publisher must be a participant of the event" });
    const photo = insert("photos", { album_id: Number(req.params.id), publisher_id: req.body.publisher_id, url: req.body.url, caption: req.body.caption || null });
    res.status(201).json(photo);
  } catch (err) { next(err); }
});
app.get("/photos/:id", (req, res) => {
  const photo = row("photos", req.params.id);
  if (!photo) return notFound(res, "Photo");
  const comments = db.prepare("SELECT * FROM photo_comments WHERE photo_id=?").all(req.params.id);
  res.json({ ...photo, comments });
});
app.delete("/photos/:id", (req, res) => {
  const result = db.prepare("DELETE FROM photos WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Photo");
  res.status(204).send();
});
app.post("/photos/:id/comments", (req, res, next) => {
  try {
    const photo = row("photos", req.params.id);
    if (!photo) return notFound(res, "Photo");
    requireFields(req.body, ["author_id", "content"]);
    const album = row("albums", photo.album_id);
    const participant = db.prepare("SELECT 1 FROM event_participants WHERE event_id=? AND user_id=?").get(album.event_id, req.body.author_id);
    if (!participant) return res.status(403).json({ error: "The comment author must be a participant of the event" });
    const comment = insert("photo_comments", { photo_id: Number(req.params.id), author_id: req.body.author_id, content: req.body.content });
    res.status(201).json(comment);
  } catch (err) { next(err); }
});

// Polls
app.get("/events/:eventId/polls", (req, res) => {
  if (!row("events", req.params.eventId)) return notFound(res, "Event");
  res.json(db.prepare("SELECT * FROM polls WHERE event_id=?").all(req.params.eventId));
});
app.post("/events/:eventId/polls", (req, res, next) => {
  try {
    if (!row("events", req.params.eventId)) return notFound(res, "Event");
    requireFields(req.body, ["creator_id", "title"]);
    const organizer = db.prepare("SELECT 1 FROM event_organizers WHERE event_id=? AND user_id=?").get(req.params.eventId, req.body.creator_id);
    if (!organizer) return res.status(403).json({ error: "Only an event organizer can create a poll" });
    const poll = insert("polls", { event_id: Number(req.params.eventId), creator_id: req.body.creator_id, title: req.body.title });
    res.status(201).json(poll);
  } catch (err) { next(err); }
});
app.get("/polls/:id", (req, res) => {
  const poll = row("polls", req.params.id);
  if (!poll) return notFound(res, "Poll");
  const questions = db.prepare("SELECT * FROM poll_questions WHERE poll_id=?").all(req.params.id).map((question) => ({
    ...question,
    answers: db.prepare("SELECT * FROM poll_answers WHERE question_id=?").all(question.id)
  }));
  res.json({ ...poll, questions });
});
app.delete("/polls/:id", (req, res) => {
  const result = db.prepare("DELETE FROM polls WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Poll");
  res.status(204).send();
});
app.post("/polls/:id/questions", (req, res, next) => {
  try {
    if (!row("polls", req.params.id)) return notFound(res, "Poll");
    requireFields(req.body, ["text"]);
    const question = insert("poll_questions", { poll_id: Number(req.params.id), text: req.body.text });
    res.status(201).json(question);
  } catch (err) { next(err); }
});
app.post("/questions/:id/answers", (req, res, next) => {
  try {
    if (!row("poll_questions", req.params.id)) return notFound(res, "Question");
    requireFields(req.body, ["text"]);
    const answer = insert("poll_answers", { question_id: Number(req.params.id), text: req.body.text });
    res.status(201).json(answer);
  } catch (err) { next(err); }
});
app.post("/questions/:id/responses", (req, res, next) => {
  try {
    if (!row("poll_questions", req.params.id)) return notFound(res, "Question");
    requireFields(req.body, ["participant_id", "answer_id"]);
    const question = row("poll_questions", req.params.id);
    const poll = row("polls", question.poll_id);
    const participant = db.prepare("SELECT 1 FROM event_participants WHERE event_id=? AND user_id=?").get(poll.event_id, req.body.participant_id);
    if (!participant) return res.status(403).json({ error: "Only an event participant can answer" });
    const answer = db.prepare("SELECT 1 FROM poll_answers WHERE id=? AND question_id=?").get(req.body.answer_id, req.params.id);
    if (!answer) return res.status(400).json({ error: "The answer does not belong to this question" });
    const response = insert("poll_responses", { question_id: Number(req.params.id), answer_id: req.body.answer_id, participant_id: req.body.participant_id });
    res.status(201).json(response);
  } catch (err) { next(err); }
});

// Ticketing
app.get("/events/:eventId/ticket-types", (req, res) => {
  if (!row("events", req.params.eventId)) return notFound(res, "Event");
  res.json(db.prepare("SELECT * FROM ticket_types WHERE event_id=?").all(req.params.eventId));
});
app.post("/events/:eventId/ticket-types", (req, res, next) => {
  try {
    const event = row("events", req.params.eventId);
    if (!event) return notFound(res, "Event");
    requireFields(req.body, ["name", "amount", "quantity", "organizer_id"]);
    if (event.visibility !== "public") return res.status(400).json({ error: "Ticketing is only available for public events" });
    const organizer = db.prepare("SELECT 1 FROM event_organizers WHERE event_id=? AND user_id=?").get(req.params.eventId, req.body.organizer_id);
    if (!organizer) return res.status(403).json({ error: "Only an event organizer can create ticket types" });
    const ticketType = insert("ticket_types", {
      event_id: Number(req.params.eventId),
      name: req.body.name,
      amount: req.body.amount,
      quantity: req.body.quantity,
      one_per_person: req.body.one_per_person === false ? 0 : 1
    });
    res.status(201).json(ticketType);
  } catch (err) { next(err); }
});
app.get("/ticket-types/:id", (req, res) => {
  const ticketType = row("ticket_types", req.params.id);
  if (!ticketType) return notFound(res, "Ticket type");
  const tickets = db.prepare("SELECT * FROM tickets WHERE ticket_type_id=?").all(req.params.id);
  res.json({ ...ticketType, tickets });
});
app.delete("/ticket-types/:id", (req, res) => {
  const result = db.prepare("DELETE FROM ticket_types WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Ticket type");
  res.status(204).send();
});
app.post("/ticket-types/:id/tickets", (req, res, next) => {
  try {
    const ticketType = row("ticket_types", req.params.id);
    if (!ticketType) return notFound(res, "Ticket type");
    requireFields(req.body, ["first_name", "last_name", "address", "email"]);
    const sold = db.prepare("SELECT COUNT(*) AS count FROM tickets WHERE ticket_type_id=?").get(req.params.id).count;
    if (sold >= ticketType.quantity) return res.status(409).json({ error: "No tickets remain for this ticket type" });
    if (ticketType.one_per_person) {
      const existing = db.prepare("SELECT 1 FROM tickets WHERE ticket_type_id=? AND email=?").get(req.params.id, req.body.email);
      if (existing) return res.status(409).json({ error: "Only one ticket per person is allowed" });
    }
    const ticket = insert("tickets", {
      ticket_type_id: Number(req.params.id),
      first_name: req.body.first_name,
      last_name: req.body.last_name,
      address: req.body.address,
      email: req.body.email
    });
    res.status(201).json(ticket);
  } catch (err) { next(err); }
});
app.delete("/tickets/:id", (req, res) => {
  const result = db.prepare("DELETE FROM tickets WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Ticket");
  res.status(204).send();
});

// Shopping list
app.get("/events/:eventId/shopping-items", (req, res) => {
  if (!row("events", req.params.eventId)) return notFound(res, "Event");
  res.json(db.prepare("SELECT * FROM shopping_items WHERE event_id=?").all(req.params.eventId));
});
app.post("/events/:eventId/shopping-items", (req, res, next) => {
  try {
    const event = row("events", req.params.eventId);
    if (!event) return notFound(res, "Event");
    if (!event.shopping_list_enabled) return res.status(400).json({ error: "The shopping list is not enabled for this event" });
    requireFields(req.body, ["contributor_id", "name", "quantity", "arrival_at"]);
    const participant = db.prepare("SELECT 1 FROM event_participants WHERE event_id=? AND user_id=?").get(req.params.eventId, req.body.contributor_id);
    if (!participant) return res.status(403).json({ error: "Only an event participant can add a shopping item" });
    const item = insert("shopping_items", {
      event_id: Number(req.params.eventId),
      contributor_id: req.body.contributor_id,
      name: req.body.name,
      quantity: req.body.quantity,
      arrival_at: req.body.arrival_at
    });
    res.status(201).json(item);
  } catch (err) { next(err); }
});
app.patch("/shopping-items/:id", (req, res, next) => {
  try {
    if (!row("shopping_items", req.params.id)) return notFound(res, "Shopping item");
    const data = {};
    ["name","quantity","arrival_at"].forEach((key) => { if (req.body[key] !== undefined) data[key] = req.body[key]; });
    res.json(update("shopping_items", req.params.id, data));
  } catch (err) { next(err); }
});
app.delete("/shopping-items/:id", (req, res) => {
  const result = db.prepare("DELETE FROM shopping_items WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Shopping item");
  res.status(204).send();
});

// Carpools
app.get("/events/:eventId/carpools", (req, res) => {
  if (!row("events", req.params.eventId)) return notFound(res, "Event");
  res.json(db.prepare("SELECT * FROM carpools WHERE event_id=?").all(req.params.eventId));
});
app.post("/events/:eventId/carpools", (req, res, next) => {
  try {
    const event = row("events", req.params.eventId);
    if (!event) return notFound(res, "Event");
    if (!event.carpool_enabled) return res.status(400).json({ error: "Carpooling is not enabled for this event" });
    requireFields(req.body, ["driver_id", "departure_location", "departure_at", "price", "available_seats", "max_detour_minutes"]);
    const participant = db.prepare("SELECT 1 FROM event_participants WHERE event_id=? AND user_id=?").get(req.params.eventId, req.body.driver_id);
    if (!participant) return res.status(403).json({ error: "Only an event participant can create a carpool" });
    const carpool = insert("carpools", {
      event_id: Number(req.params.eventId),
      driver_id: req.body.driver_id,
      departure_location: req.body.departure_location,
      departure_at: req.body.departure_at,
      price: req.body.price,
      available_seats: req.body.available_seats,
      max_detour_minutes: req.body.max_detour_minutes
    });
    res.status(201).json(carpool);
  } catch (err) { next(err); }
});
app.delete("/carpools/:id", (req, res) => {
  const result = db.prepare("DELETE FROM carpools WHERE id=?").run(req.params.id);
  if (!result.changes) return notFound(res, "Carpool");
  res.status(204).send();
});

app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  return errorResponse(res, err);
});

module.exports = app;

