const { app, BrowserWindow, ipcMain } = require('electron')
const http = require('node:http')
const path = require('node:path')

function getApiPort() {
    const portArgument = process.argv.find(argument => argument.startsWith('--apiPort='))
    let value = process.env.STEAM_RADAR_API_PORT ?? process.env.API_PORT ?? '6000'
    if (portArgument) value = portArgument.slice('--apiPort='.length)

    const port = Number(value)
    if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
        throw new Error('The local API port must be an integer between 1 and 65535.')
    }
    return port
}

const apiPort = getApiPort()
let mainWindow

function isAllowedRoute(method, route) {
    if (typeof route !== 'string' || /[#\r\n]/.test(route)) return false

    if (method === 'GET') {
        const [pathname] = route.split('?')
        return pathname === '/games/search' || pathname === '/watchlist'
    }
    if (method === 'POST') return route === '/watchlist'
    if (method !== 'DELETE') return false

    const match = route.match(/^\/watchlist\/([a-zA-Z0-9_%.-]+)$/)
    if (!match) return false

    try {
        const id = decodeURIComponent(match[1])
        return id !== '.' && id !== '..'
    } catch {
        return false
    }
}

// Fetch blocks port 6000, so we use Node's HTTP client for the local server.
function requestApi(route, method, body) {
    return new Promise((resolve, reject) => {
        const request = http.request({
            hostname: '127.0.0.1',
            port: apiPort,
            path: `/api${route}`,
            method,
            headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
            signal: AbortSignal.timeout(30000)
        }, response => {
            response.setEncoding('utf8')
            let text = ''
            response.on('data', chunk => {
                text += chunk
            })
            response.on('error', () => reject(new Error('The Steam Radar response was interrupted.')))
            response.on('end', () => resolve({ status: response.statusCode, text }))
        })
        request.on('error', error => {
            if (error.cause?.name === 'TimeoutError') {
                reject(new Error('The Steam Radar server took too long to respond.'))
            } else {
                reject(new Error(`Unable to reach the Steam Radar server on port ${apiPort}.`))
            }
        })
        request.end(body)
    })
}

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
    mainWindow.webContents.on('will-navigate', event => event.preventDefault())
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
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
    if (process.platform !== 'darwin') app.quit()
})
