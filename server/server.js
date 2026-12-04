const http = require('http')
const { MongoClient, ObjectId, Decimal128 } = require('mongodb')

const PORT = Number(process.env.PORT) || 6000
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017'
const DB_NAME = process.env.MONGODB_DB || 'steam-radar'
const COLLECTION_NAME = process.env.WATCHLIST_COLLECTION || 'watchlist'
const MAX_BODY_BYTES = 1024 * 1024

const mongoClient = new MongoClient(MONGO_URI)
let watchlist

function sendJson(res, status, payload) {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(payload))
}

function serialize(value) {
    if (value == null) return value
    if (value._bsontype === 'Decimal128') return value.toString()
    if (value instanceof ObjectId) return value.toHexString()
    if (Array.isArray(value)) return value.map(serialize)
    if (typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serialize(item)]))
    }
    return value
}

function readJson(req) {
    return new Promise((resolve, reject) => {
        let body = ''
        let settled = false

        req.on('data', (chunk) => {
            if (settled) return

            body += chunk
            if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
                settled = true
                const error = new Error('Request body is too large')
                error.statusCode = 413
                reject(error)
                req.resume()
            }
        })

        req.on('end', () => {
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

        req.on('error', reject)
    })
}

function getPrice(game) {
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
    const proton = game.protonDB ?? game.protondb
    if (typeof proton === 'string') return proton.toLowerCase()
    return String(proton?.tier ?? proton?.rating ?? '').toLowerCase()
}

function matchesTier(game, requestedTier) {
    if (!requestedTier) return true

    const tier = getTier(game)
    const requested = requestedTier.toLowerCase()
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

    const watchlistOnly = params.get('watchlistOnly')
    if (watchlistOnly !== null && !['true', 'false'].includes(watchlistOnly.toLowerCase())) {
        const error = new Error('watchlistOnly must be true or false')
        error.statusCode = 400
        throw error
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

function flattenFields(value, prefix = '', fields = {}) {
    for (const [key, item] of Object.entries(value)) {
        if (key.startsWith('$') || key.includes('.')) {
            const error = new Error(`Invalid field name: ${key}`)
            error.statusCode = 400
            throw error
        }

        const path = prefix ? `${prefix}.${key}` : key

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

async function handleRequest(req, res) {
    res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')

    if (req.method === 'OPTIONS') {
        res.writeHead(204)
        return res.end()
    }

    let url
    try {
        url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    } catch {
        return sendJson(res, 400, { error: 'Invalid request URL' })
    }

    const path = url.pathname.replace(/\/$/, '') || '/'

    try {
        if (path === '/api/watchlist' && req.method === 'GET') {
            validateFilters(url.searchParams)

            const games = await watchlist.find({}).toArray()
            const filtered = games.filter((game) => matchesFilters(game, url.searchParams))
            return sendJson(res, 200, filtered.map(serialize))
        }

        if (path === '/api/watchlist' && ['POST', 'PUT'].includes(req.method)) {
            const body = await readJson(req)
            const appId = body.steamAppID ?? body.steamAppId

            if (appId === undefined || appId === null || String(appId).trim() === '') {
                return sendJson(res, 400, { error: 'steamAppID is required' })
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
            return sendJson(res, 200, serialize(saved))
        }

        const deleteMatch = path.match(/^\/api\/watchlist\/([^/]+)$/)
        if (deleteMatch && req.method === 'DELETE') {
            let identifier
            try {
                identifier = decodeURIComponent(deleteMatch[1])
            } catch {
                return sendJson(res, 400, { error: 'Invalid identifier' })
            }

            let result = await watchlist.deleteOne({ steamAppID: identifier })

            if (!result.deletedCount && ObjectId.isValid(identifier)) {
                result = await watchlist.deleteOne({ _id: new ObjectId(identifier) })
            }

            if (!result.deletedCount) {
                return sendJson(res, 404, { error: 'Game not found in watchlist' })
            }

            return sendJson(res, 200, { success: true })
        }

        return sendJson(res, 404, { error: 'Route not found' })
    } catch (error) {
        if (res.headersSent || res.destroyed) return

        const status = error.statusCode || (error instanceof SyntaxError ? 400 : 500)
        if (status >= 500) console.error('Request failed:', error)

        return sendJson(res, status, {
            error: status >= 500 ? 'Internal server error' : error.message
        })
    }
}

async function start() {
    await mongoClient.connect()
    watchlist = mongoClient.db(DB_NAME).collection(COLLECTION_NAME)
    await watchlist.createIndex({ steamAppID: 1 }, { unique: true })

    const server = http.createServer((req, res) => {
        handleRequest(req, res).catch((error) => {
            console.error('Unexpected request error:', error)
            if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error' })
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
