// DayFit for Windows: the same app page as the phone, in its own window.
// The page is served from app://store/ so its saved data stays in one place between updates.
const { app, BrowserWindow, protocol, net, shell, Menu, ipcMain } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const HOST = 'store', ROOT = path.join(__dirname, 'app');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();

// The computer's own id for the one-device activation. It comes from the motherboard (SMBIOS UUID), so formatting or
// reinstalling Windows keeps it; it changes only with the motherboard. Machines with an empty or factory-default UUID
// fall back to Windows' MachineGuid. Linux uses machine-id (testing only).
let devId = null;
const BAD = /^(0{8}-0{4}-0{4}-0{4}-0{12}|f{8}-f{4}-f{4}-f{4}-f{12}|03000200-0400-0500-0006-000700080009|12345678-1234-5678-90ab-cddeefaabbcc)$/i;
function machineId() {
  if (devId !== null) return devId;
  devId = '';
  const cp = require('child_process');
  try {
    if (process.platform === 'win32') {
      try {
        const u = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(Get-CimInstance -ClassName Win32_ComputerSystemProduct).UUID'], { encoding: 'utf8', windowsHide: true, timeout: 15000 }).trim();
        if (/^[0-9a-f-]{36}$/i.test(u) && !BAD.test(u)) devId = 'hw:' + u.toLowerCase();
      } catch (e) {}
      if (!devId) {
        const out = cp.execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'], { encoding: 'utf8', windowsHide: true });
        const m = out.match(/MachineGuid\s+REG_SZ\s+(\S+)/i); if (m) devId = m[1].toLowerCase();
      }
    } else devId = require('fs').readFileSync('/etc/machine-id', 'utf8').trim();
  } catch (e) {}
  return devId;
}
ipcMain.on('device-id', e => { e.returnValue = machineId(); });
let win = null;

function open() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 560,
    title: 'DayFit', icon: path.join(ROOT, 'icon-512.png'),
    backgroundColor: '#f1f4f9', autoHideMenuBar: true, show: false,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  // WhatsApp, maps and other links open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`app://${HOST}/`)) { e.preventDefault(); if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url); } });
  // Ctrl + / Ctrl - / Ctrl 0 zoom, F5 reload, F11 full screen
  win.webContents.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    const wc = win.webContents, z = wc.getZoomLevel();
    if (k.control && (k.key === '=' || k.key === '+')) { wc.setZoomLevel(z + 0.5); e.preventDefault(); }
    else if (k.control && k.key === '-') { wc.setZoomLevel(z - 0.5); e.preventDefault(); }
    else if (k.control && k.key === '0') { wc.setZoomLevel(0); e.preventDefault(); }
    else if (k.key === 'F5') { wc.reload(); e.preventDefault(); }
    else if (k.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.loadURL(`app://${HOST}/index.html`);
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  protocol.handle('app', req => {
    let p = decodeURIComponent(new URL(req.url).pathname); if (p === '/' || !p) p = '/index.html';
    const f = path.normalize(path.join(ROOT, p));
    if (!f.startsWith(ROOT + path.sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(f).toString());
  });
  machineId(); // read once before the page asks for it
  open();
});
app.on('window-all-closed', () => app.quit());
