const { ipcMain } = require('electron');

function registerBidArchiveIpc({ bidArchiveStore }) {
  ipcMain.handle('bid-archives:list', () => bidArchiveStore.list());
  ipcMain.handle('bid-archives:get', (_event, id) => bidArchiveStore.get(id));
}

module.exports = { registerBidArchiveIpc };
