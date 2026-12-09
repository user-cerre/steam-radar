const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('steamRadar', {
    request: (route, method, body) => ipcRenderer.invoke('steam-radar:api', route, method, body)
})
