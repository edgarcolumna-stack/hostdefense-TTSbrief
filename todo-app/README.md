# Daily list

Personal TikTok Shop to-do list for Eddy Columna (Pattern, Mountain Time). Checking an item saves on the server so it survives reloads and other devices.

The app is private. Cursor sign-in is provided by hosting; there is no login page in this repo.

## Local

```bash
cd todo-app
npm install
npm run dev
```

Open http://127.0.0.1:3000. Locally the signed-in viewer is simulated (`Dev Viewer`). A published app never uses that file; it trusts Cursor's identity header.

Without `DATABASE_URL`, items persist in `data/todos.json` (or `/tmp/eddy-todos.json` if the data folder is not writable). With managed Postgres, the same seed and API use the database.

## API

All routes require a caller:

1. A signed-in Cursor user (the private app gate), or
2. A Cursor app API key in `x-cursor-app-token` (handled by the host before the app runs), or
3. `Authorization: Bearer $TODOS_API_TOKEN` when that secret is set on the published app.

Responses that depend on the viewer send `Cache-Control: private, no-store`.

### GET /api/todos

Returns every item, including done vs open:

```json
{
  "meta": {
    "currentDay": "2026-12-07",
    "currentDayLabel": "Mon Dec 7, 2026",
    "weekLabel": "Week of Dec 7, 2026",
    "timezone": "America/Denver"
  },
  "items": [
    {
      "id": "must-1",
      "title": "...",
      "detail": null,
      "tier": "must",
      "brands": ["optimum-nutrition"],
      "done": false,
      "carriedOver": false,
      "carriedDays": null,
      "isNew": true,
      "day": "2026-12-07",
      "sortOrder": 100,
      "createdAt": "...",
      "updatedAt": "...",
      "doneAt": null
    }
  ]
}
```

`tier` is one of `must`, `should`, `if_time`, `backlog`, `week`.

`brands` uses: `optimum-nutrition`, `gat-sport`, `host-defense`, `live-durable`, `nutrex`, `ballboyz`, `misc`.

### POST /api/todos/bulk

Add several items at once. Body:

```json
{
  "items": [
    {
      "title": "ON: send the weekly update",
      "tier": "must",
      "brands": ["optimum-nutrition"],
      "detail": "optional"
    }
  ]
}
```

You can also send a raw array. At most 100 items per call.

### Other write routes

- `POST /api/todos` create one item
- `PATCH /api/todos/:id` update fields, including `{ "done": true }`
- `DELETE /api/todos/:id` delete
- `POST /api/carry-over` move unchecked day items onto today (Mountain Time) and flag them as carried over

### Machine access

For a morning brief script, prefer a Cursor app API key:

```bash
curl -sS -H "x-cursor-app-token: $CURSOR_API_KEY" https://<app-url>/api/todos
```

If you want a dedicated list token instead, set the `TODOS_API_TOKEN` app secret, then:

```bash
curl -sS -H "Authorization: Bearer $TODOS_API_TOKEN" https://<app-url>/api/todos
```

Do not put the token in a query string. Open items are those with `"done": false`.
