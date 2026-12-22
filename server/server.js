const http = require('http')
const https = require('https')
const { MongoClient, ObjectId, Decimal128 } = require('mongodb')

// PORT is the HTTP API port; MongoDB connects separately through MONGODB_URI.
const DEFAULT_HTTP_PORT = 6000
const PORT = process.env.PORT === undefined ? DEFAULT_HTTP_PORT : Number(process.env.PORT)
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017'
const DB_NAME = process.env.MONGODB_DB || 'steam-radar'
const COLLECTION_NAME = process.env.WATCHLIST_COLLECTION || 'watchlist'
const MAX_BODY_BYTES = 1024 * 1024
const MAX_EXTERNAL_RESPONSE_BYTES = 1024 * 1024
const EXTERNAL_TIMEOUT_MS = 8000
const MAX_SEARCH_RESULTS = 20
const PROTONDB_CONCURRENCY = 4
const PRICE_REFRESH_CONCURRENCY = 4

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535')
}

// Reuse one MongoDB client for the lifetime of the server process.
const mongoClient = new MongoClient(MONGO_URI)
let watchlist

function sendJson(response, status, payload) {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(payload))
}

function getExternalJson(url) {
    return new Promise((resolve, reject) => {
        const request = https.get(url, {
            headers: {
                Accept: 'application/json',
                // Identifies this app to the external APIs.
                'User-Agent': 'Steam-Radar/1.0 (+https://github.com/user-cerre/steam-radar)'
            }
        }, (response) => {
            let body = ''

            response.setEncoding('utf8')
            response.on('data', (chunk) => {
                body += chunk
                if (Buffer.byteLength(body) > MAX_EXTERNAL_RESPONSE_BYTES) {
                    request.destroy(new Error('External response is too large'))
                }
            })
            response.on('end', () => {
                if (response.statusCode < 200 || response.statusCode >= 300) {
                    const error = new Error(`External service returned HTTP ${response.statusCode}`)
                    error.statusCode = response.statusCode
                    return reject(error)
                }

                try {
                    resolve(JSON.parse(body))
                } catch {
                    reject(new Error('External service returned invalid JSON'))
                }
            })
        })

        request.setTimeout(EXTERNAL_TIMEOUT_MS, () => {
            request.destroy(new Error('External service request timed out'))
        })
        request.on('error', reject)
    })
}

function normalizeCatalogGame(game) {
    const rawPrice = game.cheapest
    const numericPrice = rawPrice == null ? NaN : Number(rawPrice)
    const steamPrice = Number.isFinite(numericPrice) && numericPrice >= 0
        ? {
            amount: numericPrice.toFixed(2),
            currency: 'USD',
            checkedAt: new Date().toISOString()
        }
        : null
    const rawAppID = game.steamAppID
    const steamAppID = rawAppID != null && /^\d+$/.test(String(rawAppID))
        ? String(rawAppID)
        : null

    return {
        steamAppID,
        cheapSharkGameID: game.gameID == null ? null : String(game.gameID),
        title: String(game.external || game.title || 'Untitled game'),
        thumb: typeof game.thumb === 'string' ? game.thumb : null,
        steamPrice,
        protonDB: null,
        inWatchlist: false
    }
}

async function getProtonData(steamAppID) {
    if (!steamAppID) return { protonDB: null, unavailable: false }

    try {
        const data = await getExternalJson(
            `https://www.protondb.com/api/v1/reports/summaries/${encodeURIComponent(steamAppID)}.json`
        )
        const tier = typeof data?.tier === 'string' ? data.tier.trim().toLowerCase() : ''
        const rawTotal = data?.total
        let total

        if (rawTotal !== undefined && rawTotal !== null) {
            total = typeof rawTotal === 'string' && rawTotal.trim() !== ''
                ? Number(rawTotal)
                : rawTotal
            if (
                (typeof rawTotal !== 'number' && typeof rawTotal !== 'string') ||
                !Number.isSafeInteger(total) ||
                total < 0
            ) {
                return { protonDB: null, unavailable: true }
            }
        }

        if (!tier) return { protonDB: null, unavailable: false }

        return {
            protonDB: {
                tier,
                // ProtonDB may omit the report count; don't send an undefined field.
                ...(total === undefined ? {} : { total }),
                checkedAt: new Date().toISOString()
            },
            unavailable: false
        }
    } catch (error) {
        // A 404 means this game has no report; other failures indicate temporary unavailability.
        if (error.statusCode === 404) return { protonDB: null, unavailable: false }
        return { protonDB: null, unavailable: true }
    }
}

async function searchCatalog(params) {
    const title = (params.get('title') || '').trim()
    if (!title || title.length > 120) {
        const error = new Error('title must contain between 1 and 120 characters')
        error.statusCode = 400
        throw error
    }

    const maxPrice = params.get('maxPrice')
    if (maxPrice !== null && (!Number.isFinite(Number(maxPrice)) || Number(maxPrice) < 0)) {
        const error = new Error('maxPrice must be a non-negative number')
        error.statusCode = 400
        throw error
    }

    const catalogUrl = new URL('https://www.cheapshark.com/api/1.0/games')
    catalogUrl.searchParams.set('title', title)
    catalogUrl.searchParams.set('limit', String(MAX_SEARCH_RESULTS))

    let catalog
    try {
        catalog = await getExternalJson(catalogUrl)
    } catch (error) {
        console.error('CheapShark request failed:', error.message)
        return {
            games: [],
            warnings: { cheapShark: 'Game catalog is temporarily unavailable.' }
        }
    }

    if (!Array.isArray(catalog)) {
        console.error('CheapShark returned an unexpected catalog response')
        return {
            games: [],
            warnings: { cheapShark: 'Game catalog returned an invalid response.' }
        }
    }

    let games = catalog
        .filter((game) => game && typeof game === 'object')
        .map(normalizeCatalogGame)

    if (maxPrice !== null) {
        const limit = Number(maxPrice)
        games = games.filter((game) => game.steamPrice && Number(game.steamPrice.amount) <= limit)
    }

    const appIDs = games.map((game) => game.steamAppID).filter(Boolean)
    if (appIDs.length) {
        const saved = await watchlist.find(
            { steamAppID: { $in: appIDs } },
            { projection: { steamAppID: 1 } }
        ).toArray()
        const savedIDs = new Set(saved.map((game) => game.steamAppID))
        games.forEach((game) => { game.inWatchlist = savedIDs.has(game.steamAppID) })
    }

    // Query a few ProtonDB entries at a time instead of starting every request together.
    const protonResults = []
    for (let index = 0; index < games.length; index += PROTONDB_CONCURRENCY) {
        const batch = games.slice(index, index + PROTONDB_CONCURRENCY)
        const results = await Promise.all(batch.map((game) => getProtonData(game.steamAppID)))
        protonResults.push(...results)
    }

    let protonDBUnavailable = false
    games = games.map((game, index) => {
        const result = protonResults[index]
        protonDBUnavailable ||= result.unavailable
        // Copy each catalog result and add its ProtonDB response without changing the original.
        return { ...game, protonDB: result.protonDB }
    })

    return {
        games,
        warnings: protonDBUnavailable
            ? { protonDB: 'Some compatibility results are temporarily unavailable.' }
            : {}
    }
}

function serialize(value) {
    if (value == null) return value
    // BSON values are not directly JSON-compatible, so convert them before sending responses.
    if (value._bsontype === 'Decimal128') return value.toString()
    if (value instanceof ObjectId) return value.toHexString()
    if (Array.isArray(value)) return value.map(serialize)
    if (typeof value === 'object') {
        // Nested documents may contain BSON values too, so serialize each property recursively.
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serialize(item)]))
    }
    return value
}

function readJson(request) {
    return new Promise((resolve, reject) => {
        let body = ''
        let settled = false

        request.on('data', (chunk) => {
            if (settled) return

            // HTTP streams can deliver a request body in multiple chunks.
            body += chunk
            if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
                settled = true
                const error = new Error('Request body is too large')
                error.statusCode = 413
                reject(error)
                request.resume()
            }
        })

        request.on('end', () => {
            if (settled) return
            if (!body) return resolve({})

            try {
                const parsed = JSON.parse(body)
                if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
                    const error = new Error('Request body must be a JSON object')
                    error.statusCode = 400
                    return reject(error)
                }
                resolve(parsed)
            } catch {
                const error = new Error('Malformed JSON body')
                error.statusCode = 400
                reject(error)
            }
        })

        request.on('error', reject)
    })
}

function getPrice(game) {
    // ?? tries the next field only for null/missing values, preserving a valid zero price.
    // The alternatives also allow older saved price shapes to keep working.
    const price = game.steamPrice ?? game.price
    const candidate = price && typeof price === 'object'
        ? (price.amount ?? price.final ?? price.value)
        : price

    if (candidate == null) return null

    const number = Number(
        candidate._bsontype === 'Decimal128' ? candidate.toString() : candidate
    )

    return Number.isFinite(number) ? number : null
}

function getTier(game) {
    // Read both the current schema and older stored field names.
    const proton = game.protonDB ?? game.protondb
    if (typeof proton === 'string') return proton.toLowerCase()
    return String(proton?.tier ?? proton?.rating ?? '').toLowerCase()
}

function matchesTier(game, requestedTier) {
    if (!requestedTier) return true

    const tier = getTier(game)
    const requested = requestedTier.toLowerCase()
    // The API's tier order runs from best to worst; lower indexes mean better compatibility.
    const order = ['native', 'platinum', 'gold', 'silver', 'bronze', 'borked', 'unknown']

    if (requested === 'linux' || requested === 'native') {
        return tier === 'native' || game.linux === true
    }

    if (requested === 'proton' || requested === 'any') return Boolean(tier)

    const actualIndex = order.indexOf(tier)
    const requestedIndex = order.indexOf(requested)

    return tier === requested || (
        actualIndex !== -1 &&
        requestedIndex !== -1 &&
        actualIndex <= requestedIndex
    )
}

function validateFilters(params) {
    const maxPrice = params.get('maxPrice')
    if (maxPrice !== null) {
        const limit = Number(maxPrice)
        if (!Number.isFinite(limit) || limit < 0) {
            const error = new Error('maxPrice must be a non-negative number')
            error.statusCode = 400
            throw error
        }
    }
}

function matchesFilters(game, params) {
    const maxPrice = params.get('maxPrice')
    if (maxPrice !== null) {
        const price = getPrice(game)
        if (price === null || price > Number(maxPrice)) return false
    }

    if (!matchesTier(game, params.get('linuxTier'))) return false

    const title = params.get('title') || params.get('search')
    if (title && !String(game.title || '').toLowerCase().includes(title.toLowerCase())) {
        return false
    }

    return true
}

function normalizePrice(body) {
    const steamPrice = body.steamPrice
    if (!steamPrice || typeof steamPrice !== 'object' || Array.isArray(steamPrice)) return

    // Validate optional dates only when the caller supplied them.
    if (Object.prototype.hasOwnProperty.call(steamPrice, 'checkedAt')) {
        const checkedAt = new Date(steamPrice.checkedAt)
        if (steamPrice.checkedAt == null || !Number.isFinite(checkedAt.getTime())) {
            const error = new Error('steamPrice.checkedAt must be a valid date')
            error.statusCode = 400
            throw error
        }
        steamPrice.checkedAt = checkedAt
    }

    // A partial price object may contain metadata without a numeric amount.
    if (!Object.prototype.hasOwnProperty.call(steamPrice, 'amount')) return

    const amount = steamPrice.amount
    const numericAmount = Number(amount)

    if (amount == null || !Number.isFinite(numericAmount) || numericAmount < 0) {
        const error = new Error('steamPrice.amount must be a non-negative number')
        error.statusCode = 400
        throw error
    }

    try {
        steamPrice.amount = Decimal128.fromString(String(amount))
    } catch {
        const error = new Error('steamPrice.amount is invalid')
        error.statusCode = 400
        throw error
    }
}

function normalizeProtonDB(body) {
    const protonDB = body.protonDB
    if (!protonDB || typeof protonDB !== 'object' || Array.isArray(protonDB)) return

    if (Object.prototype.hasOwnProperty.call(protonDB, 'tier')) {
        if (typeof protonDB.tier !== 'string') {
            const error = new Error('protonDB.tier must be a string')
            error.statusCode = 400
            throw error
        }
        protonDB.tier = protonDB.tier.trim().toLowerCase()
    }

    if (Object.prototype.hasOwnProperty.call(protonDB, 'total')) {
        const rawTotal = protonDB.total
        const total = typeof rawTotal === 'string' && rawTotal.trim() !== ''
            ? Number(rawTotal)
            : rawTotal

        if (
            (typeof rawTotal !== 'number' && typeof rawTotal !== 'string') ||
            !Number.isSafeInteger(total) ||
            total < 0
        ) {
            const error = new Error('protonDB.total must be a non-negative integer')
            error.statusCode = 400
            throw error
        }

        protonDB.total = total
    }

    if (Object.prototype.hasOwnProperty.call(protonDB, 'checkedAt')) {
        const checkedAt = new Date(protonDB.checkedAt)
        if (protonDB.checkedAt == null || !Number.isFinite(checkedAt.getTime())) {
            const error = new Error('protonDB.checkedAt must be a valid date')
            error.statusCode = 400
            throw error
        }
        protonDB.checkedAt = checkedAt
    }
}

function flattenFields(value, prefix = '', fields = {}) {
    for (const [key, item] of Object.entries(value)) {
        if (key.startsWith('$') || key.includes('.')) {
            const error = new Error(`Invalid field name: ${key}`)
            error.statusCode = 400
            throw error
        }

        const path = prefix ? `${prefix}.${key}` : key

        // MongoDB dot paths update nested values without replacing their whole parent object.
        if (
            item &&
            typeof item === 'object' &&
            !Array.isArray(item) &&
            item._bsontype !== 'Decimal128' &&
            !(item instanceof Date) &&
            !(item instanceof ObjectId)
        ) {
            flattenFields(item, path, fields)
        } else {
            fields[path] = item
        }
    }

    return fields
}

async function refreshSteamPrice(game) {
    if (!/^\d+$/.test(String(game.cheapSharkGameID || ''))) return

    const checkedAt = new Date(game.steamPrice?.checkedAt ?? 0)
    const elapsed = Date.now() - checkedAt.getTime()
    if (
        game.steamPrice?.source === 'steam' &&
        elapsed >= 0 &&
        elapsed < 15 * 60 * 1000
    ) {
        return
    }

    try {
        const catalogUrl = new URL('https://www.cheapshark.com/api/1.0/games')
        catalogUrl.searchParams.set('id', game.cheapSharkGameID)

        const catalogGame = await getExternalJson(catalogUrl)
        const steamDeal = catalogGame.deals?.find((deal) => String(deal.storeID) === '1')
        if (steamDeal?.price == null) return

        const price = Number(steamDeal.price)
        if (!Number.isFinite(price) || price < 0) return

        game.steamPrice = {
            amount: Decimal128.fromString(price.toFixed(2)),
            currency: 'USD',
            checkedAt: new Date(),
            source: 'steam'
        }

        await watchlist.updateOne(
            { _id: game._id },
            { $set: { steamPrice: game.steamPrice } }
        )
    } catch (error) {
        console.error('Error updating Steam price:', error.message)
    }
}

async function handleRequest(request, response) {
    response.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*')
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')

    if (request.method === 'OPTIONS') {
        response.writeHead(204)
        return response.end()
    }

    let url
    try {
        url = new URL(request.url, `http://${request.headers.host || 'localhost'}`)
    } catch {
        return sendJson(response, 400, { error: 'Invalid request URL' })
    }

    const path = url.pathname.replace(/\/$/, '') || '/'

    try {
        if (path === '/api/games/search' && request.method === 'GET') {
            const result = await searchCatalog(url.searchParams)
            return sendJson(response, 200, result)
        }

        if (path === '/api/watchlist' && request.method === 'GET') {
            validateFilters(url.searchParams)

            const games = await watchlist.find({}).toArray()
            for (let index = 0; index < games.length; index += PRICE_REFRESH_CONCURRENCY) {
                const batch = games.slice(index, index + PRICE_REFRESH_CONCURRENCY)
                await Promise.all(batch.map(refreshSteamPrice))
            }

            const filtered = games.filter((game) => matchesFilters(game, url.searchParams))
            return sendJson(response, 200, filtered.map(serialize))
        }

        if (path === '/api/watchlist' && ['POST', 'PUT'].includes(request.method)) {
            const body = await readJson(request)
            const appId = body.steamAppID ?? body.steamAppId

            if (appId === undefined || appId === null || String(appId).trim() === '') {
                return sendJson(response, 400, { error: 'steamAppID is required' })
            }

            const steamAppID = String(appId).trim()
            const input = { ...body }
            delete input._id
            delete input.steamAppID
            delete input.steamAppId
            delete input.addedAt
            delete input.createdAt
            delete input.updatedAt

            normalizePrice(input)
            normalizeProtonDB(input)

            const fields = flattenFields(input)
            fields.steamAppID = steamAppID
            fields.updatedAt = new Date()

            await watchlist.updateOne(
                { steamAppID },
                {
                    $set: fields,
                    $setOnInsert: { addedAt: new Date() }
                },
                { upsert: true }
            )

            const saved = await watchlist.findOne({ steamAppID })
            return sendJson(response, 200, serialize(saved))
        }

        const deleteMatch = path.match(/^\/api\/watchlist\/([^/]+)$/)
        if (deleteMatch && request.method === 'DELETE') {
            let identifier
            try {
                identifier = decodeURIComponent(deleteMatch[1])
            } catch {
                return sendJson(response, 400, { error: 'Invalid identifier' })
            }

            let result = await watchlist.deleteOne({ steamAppID: identifier })

            // Older records may use MongoDB's generated _id instead of a Steam app ID.
            if (!result.deletedCount && ObjectId.isValid(identifier)) {
                result = await watchlist.deleteOne({ _id: new ObjectId(identifier) })
            }

            if (!result.deletedCount) {
                return sendJson(response, 404, { error: 'Game not found in watchlist' })
            }

            return sendJson(response, 200, { success: true })
        }

        return sendJson(response, 404, { error: 'Route not found' })
    } catch (error) {
        if (response.headersSent || response.destroyed) return

        const status = error.statusCode || (error instanceof SyntaxError ? 400 : 500)
        if (status >= 500) console.error('Request failed:', error)

        return sendJson(response, status, {
            error: status >= 500 ? 'Internal server error' : error.message
        })
    }
}

async function start() {
    await mongoClient.connect()
    watchlist = mongoClient.db(DB_NAME).collection(COLLECTION_NAME)
    await watchlist.createIndex({ steamAppID: 1 }, { unique: true })

    const server = http.createServer((request, response) => {
        handleRequest(request, response).catch((error) => {
            console.error('Unexpected request error:', error)
            if (!response.headersSent) sendJson(response, 500, { error: 'Internal server error' })
        })
    })

    server.listen(PORT, () => {
        console.log(`Steam Radar API listening on port ${PORT}`)
    })

    let shuttingDown = false
    const shutdown = () => {
        if (shuttingDown) return
        shuttingDown = true

        server.close(async () => {
            await mongoClient.close()
        })
    }

    process.once('SIGINT', shutdown)
    process.once('SIGTERM', shutdown)
}

start().catch(async (error) => {
    console.error('Unable to start Steam Radar API:', error)
    await mongoClient.close()
    process.exitCode = 1
})
