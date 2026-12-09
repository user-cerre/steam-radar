function resolveApiBaseUrl() {
    const configuredBase = globalThis.STEAM_RADAR_API_BASE_URL
    if (configuredBase) {
        let url
        try {
            url = new URL(configuredBase)
        } catch {
            throw new Error('STEAM_RADAR_API_BASE_URL must be a valid local HTTP URL.')
        }

        if (
            url.protocol !== 'http:' ||
            !['127.0.0.1', 'localhost'].includes(url.hostname) ||
            url.username ||
            url.password ||
            url.search ||
            url.hash
        ) {
            throw new Error('STEAM_RADAR_API_BASE_URL must point to a local HTTP server.')
        }

        const path = url.pathname.replace(/\/+$/, '')
        return `${url.origin}${path.endsWith('/api') ? path : `${path}/api`}`
    }

    const queryPort = new URLSearchParams(globalThis.location?.search || '').get('apiPort')
    const configuredPort = globalThis.STEAM_RADAR_API_PORT ?? queryPort ?? 6000
    const port = Number(configuredPort)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('The local API port must be an integer between 1 and 65535.')
    }

    return `http://127.0.0.1:${port}/api`
}

export const API_BASE_URL = resolveApiBaseUrl()

async function requestJson(path, options) {
    let status
    let text
    if (globalThis.steamRadar) {
        ({ status, text } = await globalThis.steamRadar.request(path, options?.method ?? 'GET', options?.body))
    } else {
        const response = await fetch(`${API_BASE_URL}${path}`, options)
        status = response.status
        text = await response.text()
    }
    if (status === 204) return null
    let payload

    try {
        payload = JSON.parse(text)
    } catch {
        throw new Error('The Steam Radar server returned an invalid response.')
    }

    if (status < 200 || status >= 300) {
        throw new Error(payload?.error || `Steam Radar server error (${status}).`)
    }

    return payload
}

export async function searchGames({ title = '', maxPrice } = {}) {
    const params = new URLSearchParams({ title })
    if (maxPrice !== undefined && maxPrice !== '') params.set('maxPrice', maxPrice)
    return requestJson(`/games/search?${params}`)
}

export async function getWatchlist({ title, maxPrice, linuxTier } = {}) {
    const params = new URLSearchParams()
    if (title) params.set('title', title)
    if (maxPrice !== undefined && maxPrice !== '') params.set('maxPrice', maxPrice)
    if (linuxTier) params.set('linuxTier', linuxTier)
    const query = params.toString()
    return requestJson(`/watchlist${query ? `?${query}` : ''}`)
}

export async function saveToWatchlist(game) {
    return requestJson('/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            steamAppID: game.steamAppID,
            cheapSharkGameID: game.cheapSharkGameID,
            title: game.title,
            thumb: game.thumb,
            steamPrice: game.steamPrice,
            protonDB: game.protonDB
        })
    })
}

export async function removeFromWatchlist(steamAppID) {
    if (steamAppID == null || String(steamAppID).trim() === '') {
        throw new Error('A Steam app ID is required to unfollow a game.')
    }

    return requestJson(`/watchlist/${encodeURIComponent(String(steamAppID).trim())}`, {
        method: 'DELETE'
    })
}
