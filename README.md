# My Social Networks API

API REST realisee avec Node.js, Express et SQLite pour le TP « My Social Networks API v2.0.0 ».

## Documentation Postman publiee

Documentation interactive de l'API : [My Social Networks API](https://galactic-meadow-636854.docs.buildwithfern.com/my-social-networks-api/introduction).

La collection Postman importable est disponible dans [`postman/My-Social-Networks.postman_collection.json`](./postman/My-Social-Networks.postman_collection.json).

## Installation

```powershell
npm install
npm start
```

L'API ecoute sur `http://localhost:3000`. La base SQLite est creee automatiquement dans `data/social-network.sqlite`.

Pour utiliser un autre port ou emplacement :

```powershell
$env:PORT="3000"
$env:DB_PATH="C:\chemin\social-network.sqlite"
npm start
```

## Tests

```powershell
npm test
```

Les tests utilisent une base temporaire et verifient les doublons d'e-mails, les participants et organisateurs, les fils exclusifs, les shopping lists uniques et la billetterie.

## Architecture

- `src/app.js` : routes Express, validations HTTP et gestion des erreurs.
- `src/db.js` : schema SQLite et relations.
- `src/server.js` : demarrage du serveur.
- `test/api.test.js` : tests d'integration avec Jest et Supertest.
- `postman/My-Social-Networks.postman_collection.json` : collection Postman de demonstration.

SQLite garantit les contraintes relationnelles. Les validations supplementaires appliquent les regles propres au TP, notamment la limite d'un billet par personne, l'unicite des elements d'une shopping list et l'exclusivite des fils de discussion.

## Endpoints principaux

| Ressource | Methodes |
|---|---|
| Utilisateurs | `GET/POST /users`, `GET/PUT/PATCH/DELETE /users/:id` |
| Evenements | `GET/POST /events`, `GET/PUT/PATCH/DELETE /events/:id` |
| Organisateurs | `POST/DELETE /events/:id/organizers/:userId` |
| Participants | `POST/DELETE /events/:id/participants/:userId` |
| Groupes | `GET/POST /groups`, `GET/PUT/PATCH/DELETE /groups/:id` |
| Membres/admins | `POST/DELETE /groups/:id/members/:userId`, `POST/DELETE /groups/:id/admins/:userId` |
| Fils | `GET/POST /threads`, `GET/PUT/PATCH/DELETE /threads/:id` |
| Messages | `POST /threads/:id/messages`, `GET/PATCH/DELETE /messages/:id` |
| Commentaires | `POST /messages/:id/comments`, `DELETE /message-comments/:id` |
| Albums/photos | `GET/POST /albums`, `GET/PATCH/DELETE /albums/:id`, `POST /albums/:id/photos` |
| Commentaires photo | `GET/DELETE /photos/:id`, `POST /photos/:id/comments` |
| Sondages | `GET/POST /events/:eventId/polls`, `GET/DELETE /polls/:id` |
| Questions/reponses | `POST /polls/:id/questions`, `POST /questions/:id/answers`, `POST /questions/:id/responses` |
| Billetterie | `GET/POST /events/:eventId/ticket-types`, `GET/DELETE /ticket-types/:id`, `POST /ticket-types/:id/tickets` |
| Shopping list | `GET/POST /events/:eventId/shopping-items`, `PATCH/DELETE /shopping-items/:id` |
| Covoiturage | `GET/POST /events/:eventId/carpools`, `DELETE /carpools/:id` |

## Reponses et erreurs

- `200` : lecture ou modification reussie.
- `201` : ressource creee.
- `204` : suppression reussie, sans corps.
- `400` : champ requis absent, valeur metier invalide ou contrainte SQLite.
- `403` : utilisateur sans droit pour l'action demandee.
- `404` : ressource inexistante.
- `409` : e-mail, valeur unique ou billet deja utilise.
- `500` : erreur interne inattendue.
