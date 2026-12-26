const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bluetoothList', {
  onDevices: (show) => ipcRenderer.on('devices', (_event, devices) => show(devices)),
  choose: (deviceId) => ipcRenderer.send('choose-device', deviceId),
});
