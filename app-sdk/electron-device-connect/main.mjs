import { app, BrowserWindow, dialog, ipcMain, net, protocol, session } from 'electron';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// The page and the SDK are served from app://bota, because file:// pages cannot load modules.
const folders = {
  page: join(import.meta.dirname, 'page'),
  sdk: join(import.meta.dirname, 'node_modules', '@bota.dev', 'web-app-sdk', 'dist'),
};
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// On Linux, Chromium turns Web Bluetooth off by default.
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-blink-features', 'WebBluetooth');

app.whenReady().then(() => {
  protocol.handle('app', (request) => {
    const [, folder, ...rest] = decodeURIComponent(new URL(request.url).pathname).split('/');
    const root = Object.hasOwn(folders, folder) ? folders[folder] : undefined;
    const file = root && normalize(join(root, ...rest));
    if (!file?.startsWith(root + sep)) return new Response(null, { status: 404 });
    return net.fetch(pathToFileURL(file).href);
  });

  const window = new BrowserWindow({
    width: 720,
    height: 640,
    webPreferences: { preload: join(import.meta.dirname, 'preload.cjs') },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());

  // Electron has no built-in device list. It sends the devices here, again each time it finds one.
  let answer;
  window.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    answer = callback;
    window.webContents.send('devices', devices.map(({ deviceId, deviceName }) => ({ deviceId, deviceName })));
  });
  // An empty ID cancels the search.
  ipcMain.on('choose-device', (_event, deviceId) => {
    answer?.(String(deviceId));
    answer = undefined;
  });

  // Windows and Linux ask the app before they pair with a device. macOS asks the user itself.
  if (process.platform !== 'darwin') {
    session.defaultSession.setBluetoothPairingHandler(async ({ pairingKind, pin }, reply) => {
      if (pairingKind === 'providePin') return reply({ confirmed: false });
      const { response } = await dialog.showMessageBox(window, {
        message: 'Pair with this Bota device?',
        detail: pin ? `Check that the device shows ${pin}.` : undefined,
        buttons: ['Pair', 'Cancel'],
        cancelId: 1,
      });
      reply({ confirmed: response === 0 });
    });
  }

  window.loadURL('app://bota/page/index.html');
});

app.on('window-all-closed', () => app.quit());
