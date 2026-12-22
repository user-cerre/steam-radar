const { app, BrowserWindow, ipcMain, shell } = require('electron')
const http = require('http')
const path = require('path')

const API_REQUEST_TIMEOUT_MS = 60000
const MAX_API_RESPONSE_BYTES = 10 * 1024 * 1024

function getApiPort() {
    // Priority: command-line option, environment variable, then the local default.
    const portArgument = process.argv.find(argument => argument.startsWith('--apiPort='))
    let value = process.env.STEAM_RADAR_API_PORT ?? process.env.API_PORT ?? '6000'
    if (portArgument) value = portArgument.slice('--apiPort='.length)

    if (value.length === 0) {
        throw new Error('The local API port must be an integer between 1 and 65535.')
    }
    for (const character of value) {
        if (character < '0' || character > '9') {
            throw new Error('The local API port must be an integer between 1 and 65535.')
        }
    }

    const port = Number(value)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('The local API port must be an integer between 1 and 65535.')
    }
    return port
}

function getApiHost() {
    const hostArgument = process.argv.find(argument => argument.startsWith('--apiHost='))
    // The command-line host overrides API_HOST; otherwise use localhost for development.
    const value = hostArgument
        ? hostArgument.slice('--apiHost='.length)
        : process.env.API_HOST ?? '127.0.0.1'

    let url
    try {
        url = new URL(`http://${value}`)
    } catch {
        throw new Error('The API host must be a valid hostname or IP address.')
    }

    // Reject URL components here: this setting should contain only a hostname or IP.
    if (
        url.host.toLowerCase() !== value.toLowerCase() ||
        url.username ||
        url.password ||
        url.port ||
        url.pathname !== '/' ||
        url.search ||
        url.hash
    ) {
        throw new Error('The API host must be a hostname or IP address without a port or path.')
    }

    return url.hostname
}

const apiPort = getApiPort()
const apiHost = getApiHost()
let mainWindow

function isDigitsOnly(value) {
    if (!value) return false
    for (const character of value) {
        if (character < '0' || character > '9') return false
    }
    return true
}

function isAllowedRoute(method, route) {
    // The renderer may call only these API routes through the privileged main process.
    if (typeof route !== 'string') return false
    if (route.includes('#') || route.includes('\r') || route.includes('\n')) return false

    if (method === 'GET') {
        const queryStart = route.indexOf('?')
        const pathname = queryStart === -1 ? route : route.substring(0, queryStart)
        return pathname === '/games/search' || pathname === '/watchlist'
    }
    if (method === 'POST') return route === '/watchlist'
    if (method !== 'DELETE') return false

    const watchlistPath = '/watchlist/'
    if (!route.startsWith(watchlistPath)) return false
    return isDigitsOnly(route.substring(watchlistPath.length))
}

// The main process makes the HTTP request so the renderer does not need Node.js access.
function requestApi(route, method, body) {
    return new Promise((resolve, reject) => {
        let responseBytes = 0
        let responseTooLarge = false
        const request = http.request({
            hostname: apiHost,
            port: apiPort,
            path: `/api${route}`,
            method,
            headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
            signal: AbortSignal.timeout(API_REQUEST_TIMEOUT_MS)
        }, response => {
            response.setEncoding('utf8')
            let text = ''
            response.on('data', chunk => {
                // Stop reading an unexpectedly large response to limit memory use.
                responseBytes += Buffer.byteLength(chunk)
                if (responseBytes > MAX_API_RESPONSE_BYTES) {
                    responseTooLarge = true
                    reject(new Error('The Steam Radar response is too large.'))
                    request.destroy()
                    return
                }
                text += chunk
            })
            response.on('error', () => {
                if (!responseTooLarge) {
                    reject(new Error(`The Steam Radar response from ${apiHost}:${apiPort} was interrupted.`))
                }
            })
            response.on('end', () => resolve({ status: response.statusCode, text }))
        })
        request.on('error', error => {
            if (responseTooLarge) return
            if (error.cause?.name === 'TimeoutError') {
                reject(new Error(`The Steam Radar server at ${apiHost}:${apiPort} took too long to respond.`))
            } else {
                reject(new Error(`Unable to reach the Steam Radar server at ${apiHost}:${apiPort}.`))
            }
        })
        request.end(body)
    })
}

// IPC carries the renderer's API request across Electron's process boundary.
ipcMain.handle('steam-radar:api', (event, route, method, body) => {
    if (!mainWindow || event.senderFrame !== mainWindow.webContents.mainFrame) {
        throw new Error('Invalid API caller.')
    }
    if (!isAllowedRoute(method, route)) {
        throw new Error('Unsupported Steam Radar API request.')
    }
    if (method !== 'POST') return requestApi(route, method)

    if (typeof body !== 'string' || Buffer.byteLength(body) > 1024 * 1024) {
        throw new Error('Invalid watchlist game.')
    }
    return requestApi(route, method, body)
})

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1100,
        height: 750,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
        }
    })
    mainWindow.removeMenu()
    mainWindow.webContents.on('will-navigate', event => event.preventDefault())
    // Open only allowlisted Steam game pages externally and block other popups.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        const steamStoreMatch = url.match(/^https:\/\/store\.steampowered\.com\/app\/(\d+)\/$/)
        if (steamStoreMatch) {
            const steamUrl = `steam://store/${steamStoreMatch[1]}`
            shell.openExternal(steamUrl).catch((error) => {
                console.error('Unable to open the Steam client:', error)
                shell.openExternal(url).catch(console.error)
            })
        }
        return { action: 'deny' }
    })
    mainWindow.on('closed', () => {
        mainWindow = null
    })
    mainWindow.loadFile(path.join(__dirname, 'index.html'))
}

app.whenReady().then(() => {
    createWindow()
    app.on('activate', () => {
        if (!mainWindow) createWindow()
    })
})

app.on('window-all-closed', () => {
    // macOS (Darwin) conventionally keeps the app open after its last window closes.
    if (process.platform !== 'darwin') app.quit()
})
