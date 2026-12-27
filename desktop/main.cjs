// A window with the game in it. The game itself is the same single page as on the web.
const { app, BrowserWindow, Menu, shell } = require('electron');
const { join } = require('node:path');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
Menu.setApplicationMenu(null);

const openOutside = (url) => {
  if (/^https:\/\//.test(url)) shell.openExternal(url);
};

function open() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 640,
    minHeight: 400,
    title: 'Dyed in the Wool',
    backgroundColor: '#7fa045',
    // Two copies side by side is a fair way to try online play, so do not slow the one behind.
    webPreferences: { backgroundThrottling: false },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith('file:')) return;
    e.preventDefault();
    openOutside(url);
  });
  win.webContents.on('before-input-event', (e, key) => {
    if (key.type === 'keyDown' && key.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }
  });
  win.loadFile(join(__dirname, 'game', 'index.html'));
}

app.whenReady().then(open);
app.on('window-all-closed', () => app.quit());
