# steam-radar
Static Web Application for Video Game Discovery &amp; Deal Tracking — Assignment 2 for MDM, University of Coimbra.

## External game data

The Electron client sends game searches to `GET /api/games/search?title=...` on
the local Node.js server. The server queries the CheapShark games catalog and
looks up ProtonDB summaries for returned Steam app IDs; the client does not
call either external service directly and no public CORS proxy is required.

Search results use the existing watchlist fields: `steamAppID`,
`cheapSharkGameID`, `steamPrice` (the CheapShark catalog's lowest price in
USD, with `currency` and `checkedAt`) and `protonDB` (`tier`, `total`,
`checkedAt`). A missing price or ProtonDB summary is represented as `null` in
the data and shown as “No data” in the UI.
Temporary external-service failures return an empty result or missing
compatibility values along with a warning; they do not stop the local API.

## Run and test locally

1. Start MongoDB, set `MONGODB_URI` if it is not using the default local URL,
   then run `pnpm start`.
2. In another terminal, run `pnpm electron`.
3. Search a title such as `Hades`. Check a result with an available price and
   ProtonDB tier, one without ProtonDB data, and the “Add to watchlist” action.
4. Select “Watchlist only” and search the same title to confirm persisted data
   is read from the existing `/api/watchlist` route.

The search route can also be checked directly:
`http://127.0.0.1:6000/api/games/search?title=Hades`.

The HTTP API defaults to port `6000`; MongoDB uses its separate URI and
defaults to port `27017`. Set `PORT` for a different API port. The client
defaults to `http://127.0.0.1:6000/api`; configure
`globalThis.STEAM_RADAR_API_BASE_URL` or `globalThis.STEAM_RADAR_API_PORT` before
loading the client module, or pass `?apiPort=<PORT>` to the client page.
