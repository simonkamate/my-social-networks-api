const fs = require("fs");
const path = require("path");

const testDb = path.join(__dirname, "test.sqlite");
fs.rmSync(testDb, { force: true });
process.env.DB_PATH = testDb;

const request = require("supertest");
const app = require("../src/app");

afterAll(() => {
  require("../src/db").close();
  fs.rmSync(testDb, { force: true });
  fs.rmSync(`${testDb}-shm`, { force: true });
  fs.rmSync(`${testDb}-wal`, { force: true });
});

describe("My Social Networks API", () => {
  test("health and root endpoints", async () => {
    expect((await request(app).get("/health")).status).toBe(200);
    expect((await request(app).get("/")).status).toBe(200);
  });

  test("creates users and rejects duplicate emails", async () => {
    const created = await request(app).post("/users").send({
      first_name: "Alice",
      last_name: "Martin",
      email: "alice@example.com"
    });
    expect(created.status).toBe(201);
    expect(created.body.email).toBe("alice@example.com");

    const duplicate = await request(app).post("/users").send({
      first_name: "Alice",
      last_name: "Other",
      email: "alice@example.com"
    });
    expect(duplicate.status).toBe(409);
  });

  test("supports event participants and organizer-only polls", async () => {
    const user = await request(app).post("/users").send({
      first_name: "Bob",
      last_name: "Durand",
      email: "bob@example.com"
    });
    const event = await request(app).post("/events").send({
      name: "Tech meetup",
      description: "API workshop",
      start_at: "2026-12-10T18:00:00Z",
      end_at: "2026-12-10T20:00:00Z",
      visibility: "public"
    });
    expect(event.status).toBe(201);

    expect((await request(app).post(`/events/${event.body.id}/participants/${user.body.id}`)).status).toBe(201);
    expect((await request(app).post(`/events/${event.body.id}/organizers/${user.body.id}`)).status).toBe(201);

    const poll = await request(app).post(`/events/${event.body.id}/polls`).send({
      creator_id: user.body.id,
      title: "Choose the topic"
    });
    expect(poll.status).toBe(201);
  });

  test("enforces a thread belongs to exactly one context", async () => {
    const user = await request(app).post("/users").send({
      first_name: "Chloe",
      last_name: "Petit",
      email: "chloe@example.com"
    });
    const event = await request(app).post("/events").send({
      name: "Party",
      start_at: "2026-12-11T18:00:00Z",
      end_at: "2026-12-11T23:00:00Z"
    });
    const thread = await request(app).post("/threads").send({
      title: "Planning",
      event_id: event.body.id
    });
    expect(thread.status).toBe(201);

    const invalid = await request(app).post("/threads").send({ title: "Both", event_id: event.body.id, group_id: 1 });
    expect(invalid.status).toBe(400);

    const message = await request(app).post(`/threads/${thread.body.id}/messages`).send({
      author_id: user.body.id,
      content: "I am bringing drinks"
    });
    expect(message.status).toBe(201);
  });

  test("enforces shopping item uniqueness and ticket limits", async () => {
    const user = await request(app).post("/users").send({
      first_name: "Dora",
      last_name: "Silva",
      email: "dora@example.com"
    });
    const event = await request(app).post("/events").send({
      name: "Picnic",
      start_at: "2026-12-12T12:00:00Z",
      end_at: "2026-12-12T18:00:00Z",
      shopping_list_enabled: true
    });
    await request(app).post(`/events/${event.body.id}/participants/${user.body.id}`);

    const first = await request(app).post(`/events/${event.body.id}/shopping-items`).send({
      contributor_id: user.body.id,
      name: "Water",
      quantity: "6 bottles",
      arrival_at: "2026-12-12T12:30:00Z"
    });
    expect(first.status).toBe(201);
    const duplicate = await request(app).post(`/events/${event.body.id}/shopping-items`).send({
      contributor_id: user.body.id,
      name: "water",
      quantity: "1 bottle",
      arrival_at: "2026-12-12T12:45:00Z"
    });
    expect(duplicate.status).toBe(409);

    const organizer = await request(app).post("/users").send({
      first_name: "Eli",
      last_name: "Boss",
      email: "eli@example.com"
    });
    await request(app).post(`/events/${event.body.id}/organizers/${organizer.body.id}`);
    const ticketType = await request(app).post(`/events/${event.body.id}/ticket-types`).send({
      organizer_id: organizer.body.id,
      name: "Entry",
      amount: 10,
      quantity: 1,
      one_per_person: true
    });
    expect(ticketType.status).toBe(201);
    const ticket = await request(app).post(`/ticket-types/${ticketType.body.id}/tickets`).send({
      first_name: "Dora",
      last_name: "Silva",
      address: "10 Rue Exemple, Paris",
      email: "dora@example.com"
    });
    expect(ticket.status).toBe(201);
    const soldOut = await request(app).post(`/ticket-types/${ticketType.body.id}/tickets`).send({
      first_name: "Léo",
      last_name: "Noel",
      address: "20 Rue Exemple, Paris",
      email: "leo@example.com"
    });
    expect(soldOut.status).toBe(409);
  });
});
