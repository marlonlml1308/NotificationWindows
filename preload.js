const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Escuchar nuevas notificaciones desde el main process
  onNotification: (callback) => {
    ipcRenderer.on('new-notification', (_event, data) => callback(data));
  },
  // Informar al main que se cerró una notificación
  closeNotification: (id) => {
    ipcRenderer.send('close-notification', id);
  },
  // Alternar el bloqueo de clicks
  setIgnoreMouseEvents: (ignore, options) => {
    ipcRenderer.send('set-ignore-mouse-events', ignore, options);
  }
});
