// The only bridge between Bureau's pages and the desktop: connecting to a hosted server.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("bureauDesktop", {
  connect: (url) => ipcRenderer.invoke("bureau:connect", url),
  isDesktop: true,
});
