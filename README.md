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
- Watchlist prices from Steam are refreshed through CheapShark when they are
  older than 15 minutes. Only games with a numeric CheapShark game ID can be
  refreshed.
- Click a game cover with a Steam App ID to open its Steam store page. Electron
  first tries the installed Steam client and falls back to the web page if the
  Steam protocol cannot be opened.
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

## Deploy or update the API on the department VM

The VM runs MongoDB and the Node.js API; Electron runs on your computer and
connects to the API over the department network or VPN. Keep the long-running
processes in separate `screen` sessions so they continue after disconnecting
from SSH.

### First deployment

Connect to the VM and clone the repository. Replace `<vm-host>` and
`<repository-url>` with the connection details supplied for your group:

```sh
ssh admin@<vm-host>
```

After logging in to the VM, clone the repository. Replace
`<repository-url>` with your repository's clone URL:

```sh
git clone <repository-url> ~/steam-radar
```

Start MongoDB in its own session. If MongoDB is already managed by the VM,
skip this step:

```sh
mkdir -p ~/mongodb-data
screen -S mongo
mongod --port 27017 --dbpath ~/mongodb-data
```

Detach from the MongoDB session with **Ctrl+A**, then **D**. Start the API in a
second session, initialize the demo data once, then leave the server running:

```sh
screen -S api
cd ~/steam-radar
pnpm install --frozen-lockfile
MONGODB_URI="mongodb://127.0.0.1:27017" pnpm seed
MONGODB_URI="mongodb://127.0.0.1:27017" PORT=3000 pnpm start
```

Detach with **Ctrl+A**, then **D**. Check the API from the VM:

```sh
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' \
  http://127.0.0.1:3000/api/watchlist
```

The expected response is `HTTP 200`. On your computer, connect to the
department network or VPN and run `pnpm electron:live`.

### Update an existing deployment

Do not start a second API on port `3000`. Reattach to the running API session
and stop the current server with **Ctrl+C**:

```sh
screen -r api
```

At the shell prompt inside that session, update the checkout and restart the
server:

```sh
cd ~/steam-radar
git fetch origin
git switch main
git pull --ff-only origin main
pnpm install --frozen-lockfile
MONGODB_URI="mongodb://127.0.0.1:27017" PORT=3000 pnpm start
```

Detach again with **Ctrl+A**, then **D**. Do not rerun `pnpm seed` during
updates; it is for initializing the demo records, not restarting the API.

## API endpoints

All endpoints are served by the native Node.js server. Successful responses
are JSON except the `OPTIONS` preflight response. Error responses use an
`error` field.

| Method and path | Parameters / body | Function |
| --- | --- | --- |
| `GET /api/games/search` | Query: required `title` (1–120 characters); optional `maxPrice` (non-negative number). | Searches the CheapShark catalog, adds available ProtonDB summaries, and marks games already in the watchlist. Returns `{ games, warnings }`. |
| `GET /api/watchlist` | Optional query: `title`, `maxPrice`, `linuxTier`. | Refreshes eligible Steam prices through CheapShark when the cached value is older than 15 minutes, then returns saved games matching the supplied filters. |
| `POST /api/watchlist` | JSON: `steamAppID` (required), plus optional `cheapSharkGameID`, `title`, `thumb`, `steamPrice`, and `protonDB`. | Inserts or updates a watchlist entry (upsert). |
| `PUT /api/watchlist` | Same JSON body as `POST`. | Inserts or updates a watchlist entry (upsert). |
| `DELETE /api/watchlist/:id` | Path `id`: the game's Steam App ID. No body. | Deletes the matching watchlist entry. |
| `OPTIONS /api/*` | CORS preflight headers. | Returns an empty `204` response. |

`steamPrice.amount` must be non-negative; the server stores it as MongoDB
`Decimal128`. `protonDB.tier` is normalized to lowercase, `total` must be a
non-negative integer when present, and supplied `checkedAt` values must be
valid dates. Missing price and ProtonDB data may be `null`.

## Work distribution

| Group member | Contributions visible in the repository |
| --- | --- |
| Carlos Paredes Ruiz (`user-cerre`) | Project structure and dependency configuration, native Node.js HTTP server implementation, MongoDB database integration and initialization, Watchlist management, CheapShark and ProtonDB API integration, game search and filtering functionality, responsive interface styling and animations, accessibility improvements, Electron API host configuration, server deployment configuration and technical documentation. |
| David (`davidrcarballal`) |HTML interface restructuring, Electron desktop application setup, main and preload process implementation, IPC communication between renderer and main processes, client-server API integration, Watchlist functionality integration, interactive filter panel behavior, Steam store navigation through game covers, automatic Watchlist price updates using CheapShark, 15-minute price caching and MongoDB price synchronization.  |
