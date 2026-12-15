# Steam Radar

Steam Radar is a single-page game discovery and watchlist app running in
Electron. Its native Node.js `http` backend stores the watchlist in MongoDB,
gets USD catalog prices from CheapShark, and retrieves Linux compatibility
summaries from ProtonDB. Missing price or ProtonDB data is shown as “No data”;
temporary external-service failures do not stop the local API.

## Application screenshot

The screenshot below shows the Electron app displaying live search results.

![Steam Radar Electron app showing game search results](docs/images/steam-radar-running.png)

## Install dependencies

From the project directory, install the dependencies before running the app or
server:

```sh
pnpm install
```

## Run Electron with the department VM API

The live API is deployed at `http://10.17.0.187:3000` and is reachable from the
department network or VPN. Start Electron from the project directory:

```sh
pnpm electron:live
```

This script is equivalent to
`pnpm electron -- --apiHost=10.17.0.187 --apiPort=3000`. To use another host or
port, pass `--apiHost` and `--apiPort` explicitly. The host can also be supplied
through `API_HOST`; `--apiHost` takes precedence. If neither is set, Electron
connects to `127.0.0.1`. The port accepts `API_PORT` or `--apiPort`, with the
command-line argument taking precedence and `6000` as its default. For
compatibility, `STEAM_RADAR_API_PORT` is also accepted between `--apiPort` and
`API_PORT` in the port precedence order.

The VM endpoint is available only from the department network/VPN. Electron
uses the native HTTP request in its main process; the browser fallback remains
configured for a local API.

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

For the local server using its default host (`127.0.0.1`) and API port (`6000`):

```sh
pnpm electron
```

For a local API running on port `3000`:

```sh
pnpm electron -- --apiPort=3000
```

To connect directly to the live department VM instead, use the command in
[Run Electron with the department VM API](#run-electron-with-the-department-vm-api).

### Search and watchlist controls

- Enter a game title and submit to search the catalog. Use **Filters** to set
  **Max price (USD)**, **Linux compatibility**, or **Watchlist only**.
- **Follow** adds a result to MongoDB. **Following** can be clicked to stop
  following it; in **Watchlist only**, the action is **Unfollow** and removes
  the card from the current list.
- A result can have a missing price or ProtonDB tier; the UI displays
  “Price: No data” or “ProtonDB: No data”.

## Live API on the department VM

| Item | Value |
| --- | --- |
| API base URL | [http://10.17.0.187:3000](http://10.17.0.187:3000) (department network/VPN) |
| Example search | [Search for Hades](http://10.17.0.187:3000/api/games/search?title=Hades) |
| Electron connection | `pnpm electron:live` |

The API base path is `/api`. The endpoint is plain HTTP and is intended to be
used from the department network/VPN.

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
