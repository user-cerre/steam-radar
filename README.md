# Steam Radar

Steam Radar is a single-page game discovery and watchlist app running in
Electron. Its native Node.js `http` backend stores the watchlist in MongoDB,
gets USD catalog prices from CheapShark, and retrieves Linux compatibility
summaries from ProtonDB. Missing price or ProtonDB data is shown as “No data”;
temporary external-service failures do not stop the local API.

## Application screenshot

Save a screenshot of the running application at
`docs/images/steam-radar-running.png` (create the directories if needed).
There is no screenshot in the repository yet; add the image at that path for
the reference below to display.

![Steam Radar running in Electron](docs/images/steam-radar-running.png)

## Run Electron with the department VM API

> **VM address pending confirmation:** replace `<VM_HOST_DEI>` and
> `<REMOTE_API_PORT>` with the final host and port provided by the department.
> The API base URL will be `http://<VM_HOST_DEI>:<REMOTE_API_PORT>`.

The current Electron main process connects to `127.0.0.1`; it does not accept a
remote hostname. To use the API on the VM without changing application code,
open an SSH tunnel in one terminal:

```sh
ssh -N -L 3000:127.0.0.1:<REMOTE_API_PORT> <SSH_USER>@<VM_HOST_DEI>
```

Keep the tunnel open. In a second terminal, from the project directory, start
Electron with the local end of the tunnel:

```sh
pnpm electron -- --apiPort=3000
```

If the VM API listens on port `6000`, the tunnel command becomes
`ssh -N -L 3000:127.0.0.1:6000 <SSH_USER>@<VM_HOST_DEI>`. Alternatively, set
`API_PORT` or `STEAM_RADAR_API_PORT` to the **local tunnel port** before running
`pnpm electron`. The `--apiPort` argument takes precedence.

The browser fallback currently accepts only a local API URL as well. A direct
remote URL configuration is not supported by the current client; use the SSH
tunnel above unless remote-host support is implemented later.

## Run MongoDB, seed data, and the API locally

The commands below use the default MongoDB port `27017` and API port `6000`.
Run each long-lived process in its own terminal.

### Terminal 1: MongoDB

For a local data directory:

```sh
mkdir -p data
mongod --dbpath ./data --port 27017
```

Alternatively, start the MongoDB service installed on your operating system.
The `data/` directory is ignored by Git.

### Terminal 2: initialize the watchlist and start the API

The seed script accepts `MONGODB_URI` or `MONGO_URI` and writes four example
games to `steam-radar.watchlist`. Set `MONGODB_URI` explicitly so the seed and
server use the same local database:

```sh
MONGODB_URI="mongodb://127.0.0.1:27017" pnpm seed
MONGODB_URI="mongodb://127.0.0.1:27017" PORT=6000 pnpm start
```

The API server defaults to `PORT=6000` and
`MONGODB_URI=mongodb://127.0.0.1:27017`. To use another API port, set `PORT`
when starting the server and pass the same port to Electron. For example:

```sh
MONGODB_URI="mongodb://127.0.0.1:27017" PORT=3000 pnpm start
```

### Terminal 3: Electron

With the default API port:

```sh
pnpm electron
```

With the API running on port `3000`:

```sh
pnpm electron -- --apiPort=3000
```

### Search and watchlist controls

- Enter a game title and submit to search the catalog. Use **Filters** to set
  **Max price (USD)**, **Linux compatibility**, or **Watchlist only**.
- **Follow** adds a result to MongoDB. **Following** can be clicked to stop
  following it; in **Watchlist only**, the action is **Unfollow** and removes
  the card from the current list.
- A result can have a missing price or ProtonDB tier; the UI displays
  “Price: No data” or “ProtonDB: No data”.

## Live API on the department VM

**Pending department network details:** replace the placeholder after the
VM host and port are confirmed.

| Item | Value |
| --- | --- |
| API base URL | `http://<VM_HOST_DEI>:<REMOTE_API_PORT>` (pending confirmation) |
| Example search | `http://<VM_HOST_DEI>:<REMOTE_API_PORT>/api/games/search?title=Hades` |
| Electron connection | SSH tunnel to local port `3000`, then `pnpm electron -- --apiPort=3000` |

The API base path is `/api`. The actual deployment may use a different scheme
or a reverse-proxy path; update these placeholders with the final URL.

## API endpoints

All endpoints are served by the native Node.js server. Successful responses
are JSON except the `OPTIONS` preflight response. Error responses use an
`error` field.

| Method and path | Parameters / body | Function |
| --- | --- | --- |
| `GET /api/games/search` | Query: required `title` (1–120 characters); optional `maxPrice` (non-negative number). | Searches the CheapShark catalog, adds available ProtonDB summaries, and marks games already in the watchlist. Returns `{ games, warnings }`. |
| `GET /api/watchlist` | Optional query: `title`, `maxPrice`, `linuxTier`. | Returns saved games matching the supplied filters. |
| `POST /api/watchlist` | JSON: `steamAppID` (required), plus optional `cheapSharkGameID`, `title`, `thumb`, `steamPrice`, and `protonDB`. | Inserts or updates a watchlist entry (upsert). |
| `PUT /api/watchlist` | Same JSON body as `POST`. | Inserts or updates a watchlist entry (upsert). |
| `DELETE /api/watchlist/:id` | Path `id`: the game's Steam App ID. No body. | Deletes the matching watchlist entry. |
| `OPTIONS /api/*` | CORS preflight headers. | Returns an empty `204` response. |

`steamPrice.amount` must be non-negative; the server stores it as MongoDB
`Decimal128`. `protonDB.tier` is normalized to lowercase, `total` must be a
non-negative integer when present, and supplied `checkedAt` values must be
valid dates. Missing price and ProtonDB data may be `null`.

## Work distribution

The table below is a provisional summary based on the authorship visible in
the repository's commit history. Please confirm it with the group and amend it
if the agreed task split was different.

| Group member | Contributions visible in the repository |
| --- | --- |
| Carlos Paredes Ruiz (`user-cerre`) | Native HTTP API and MongoDB watchlist/seed; CheapShark and ProtonDB integration; SPA search, watchlist behavior, and interface styling. |
| David (`davidrcarballal`) | Earlier interface version; Electron main/preload setup and Task 7 Electron/watchlist integration. |
