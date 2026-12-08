const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('sanyeDesktop', {
  dlna: {
    discover: () => ipcRenderer.invoke('sanye:dlna:discover'),
    cast: options => ipcRenderer.invoke('sanye:dlna:cast', options),
    stop: id => ipcRenderer.invoke('sanye:dlna:stop', id),
  },
  openExternal: url => ipcRenderer.invoke('sanye:open-external', url),
  reminders: {
    capabilities: () => ipcRenderer.invoke('sanye:reminder:capabilities'),
    schedule: item => ipcRenderer.invoke('sanye:reminder:schedule', item),
    cancel: id => ipcRenderer.invoke('sanye:reminder:cancel', id),
  },
  mediaHeaders: {
    set: (url, headers) => ipcRenderer.invoke('sanye:media-headers:set', url, headers),
    clear: origin => ipcRenderer.invoke('sanye:media-headers:clear', origin),
  },
})
