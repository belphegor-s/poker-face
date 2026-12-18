const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, session } = require('electron');
const { bindSmartSpectraIpc } = require('@smartspectra/node-sdk/main');

const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = details?.requestingUrl || wc?.getURL() || '';
    callback(permission === 'media' && url.startsWith('file://'));
  });

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    backgroundColor: '#0d0f0e',
    webPreferences: {
      preload: require.resolve('@smartspectra/node-sdk/preload'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  bindSmartSpectraIpc(win);

  // Quitting while the SDK is measuring tears its native session down mid-run
  // and crashes the process. Let the page stop it cleanly, then close.
  let stopped = false;
  win.on('close', (e) => {
    if (stopped) return;
    e.preventDefault();
    win.webContents.executeJavaScript('window.shutdown?.()')
      .catch(() => {})
      .finally(() => { stopped = true; win.destroy(); });
  });

  const sim = process.argv.includes('--sim'); // development only: fake signals, no camera
  win.loadFile(path.join(__dirname, 'index.html'), { query: sim ? { sim: '1' } : { key: process.env.PRESAGE_API_KEY ?? '' } });
});

app.on('window-all-closed', () => app.quit());
