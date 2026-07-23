const { app, Tray, Menu, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');

// Mantener referencias globales para evitar garbage collection
let tray = null;
let notifWindow = null;

// ─────────────────────────────────────────
//  Crear ventana de notificaciones
// ─────────────────────────────────────────
function createNotificationWindow() {
  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize;

  notifWindow = new BrowserWindow({
    width: 380,
    height: screenHeight,
    x: screenWidth - 395,
    y: 0,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Nivel máximo: encima de apps fullscreen / presentaciones
  notifWindow.setAlwaysOnTop(true, 'screen-saver');
  notifWindow.setVisibleOnAllWorkspaces(true);
  notifWindow.setIgnoreMouseEvents(true, { forward: true }); // Click-through por defecto
  notifWindow.loadFile(path.join(__dirname, 'notifications.html'));
}

// ─────────────────────────────────────────
//  Crear icono de bandeja
// ─────────────────────────────────────────
function createTray() {
  tray = new Tray(path.join(__dirname, 'assets', 'tray-icon.png'));
  tray.setToolTip('Servicio de Notificaciones');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Servicio de Notificaciones',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: `API activa en puerto 4001`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Salir',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

// ─────────────────────────────────────────
//  Servidor HTTP Express (Puerto Configurable)
// ─────────────────────────────────────────
function startApiServer() {
  // Leer puerto.txt
  const baseDir = app.isPackaged ? path.dirname(app.getPath('exe')) : process.cwd();
  const configPath = path.join(baseDir, 'puerto.txt');
  let PORT = 4001;

  try {
    if (fs.existsSync(configPath)) {
      const content = fs.readFileSync(configPath, 'utf-8').trim();
      const parsedPort = parseInt(content, 10);
      if (!isNaN(parsedPort) && parsedPort > 0) {
        PORT = parsedPort;
      }
    } else {
      fs.writeFileSync(configPath, '4001', 'utf-8');
    }
  } catch (err) {
    console.error('Error con puerto.txt, usando 4001 por defecto', err);
  }

  const server = express();
  server.use(express.json());
  server.use(cors());

  server.post('/notify', (req, res) => {
    const { titulo, mensaje } = req.body || {};

    if (!titulo || !mensaje) {
      return res.status(400).json({
        success: false,
        error: '"titulo" y "mensaje" son requeridos',
      });
    }

    // Enviar notificación a la ventana del renderer via IPC
    if (notifWindow && !notifWindow.isDestroyed()) {
      notifWindow.webContents.send('new-notification', {
        id: Date.now() + Math.random().toString(36).slice(2),
        titulo,
        mensaje,
      });
    }

    res.json({ success: true, message: 'Notificación enviada' });
  });

  // Ruta de salud
  server.get('/health', (_req, res) => {
    res.json({ status: 'ok', port: PORT });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[API] Servidor escuchando en http://localhost:${PORT}`);
    
    // Actualizar el menú con el puerto real
    if (tray) {
      const contextMenu = Menu.buildFromTemplate([
        { label: 'Servicio de Notificaciones', enabled: false },
        { type: 'separator' },
        { label: `API activa en puerto ${PORT}`, enabled: false },
        { type: 'separator' },
        { label: 'Salir', click: () => { app.isQuitting = true; app.quit(); } }
      ]);
      tray.setContextMenu(contextMenu);
    }
  });
}

// ─────────────────────────────────────────
//  IPC: Manejo de eventos del renderer
// ─────────────────────────────────────────
ipcMain.on('close-notification', (_event, id) => {
  console.log(`[IPC] Notificación cerrada: ${id}`);
});

ipcMain.on('set-ignore-mouse-events', (_event, ignore, options) => {
  if (notifWindow && !notifWindow.isDestroyed()) {
    notifWindow.setIgnoreMouseEvents(ignore, options);
  }
});

// ─────────────────────────────────────────
//  Ciclo de vida de la app
// ─────────────────────────────────────────
app.whenReady().then(() => {
  createNotificationWindow();
  createTray();
  startApiServer();
});

// Evitar que la app se cierre cuando no hay ventanas visibles
app.on('window-all-closed', (e) => {
  e.preventDefault();
});

// Manejar cierre explícito solo si app.isQuitting está activo
app.on('before-quit', () => {
  app.isQuitting = true;
});
