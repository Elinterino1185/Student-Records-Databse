const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tnhsDesktop', {
  isDesktop: true,
  getBuildInfo: () => ipcRenderer.invoke('desktop:get-info'),
  checkForUpdate: (repo) => ipcRenderer.invoke('desktop:check-update', repo),
  installUpdate: (downloadUrl) => ipcRenderer.invoke('desktop:install-update', downloadUrl),
  installUpdateFromZip: () => ipcRenderer.invoke('desktop:install-update-zip'),
  reloadApp: () => ipcRenderer.invoke('desktop:reload-app'),
});
