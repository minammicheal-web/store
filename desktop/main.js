// Store for Windows: the same app page as the phone, in its own window.
// The page is served from app://store/ so its saved data stays in one place between updates.
const { app, BrowserWindow, protocol, net, shell, Menu, ipcMain, clipboard, nativeImage, powerMonitor, dialog } = require('electron');
const fs = require('fs'), os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const HOST = 'store', ROOT = path.join(__dirname, 'app');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

// the program used to be called DayFit: keep the saved data of an older install under the new name
try { const pk = require('./package.json'); if (pk.name === 'store') { const ad = app.getPath('appData'), o = path.join(ad, 'DayFit'), n = path.join(ad, 'Store'); if (fs.existsSync(o) && !fs.existsSync(n)) fs.cpSync(o, n, { recursive: true }); } } catch (e) {}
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

// ---- interface size: the page is zoomed to the window, so text and icons grow with the screen (1920x1080 gets about 1.5x).
// On top of that the owner picks Small / Normal / Large / Extra large in Settings (or Ctrl + / Ctrl -).
const PREF = () => path.join(app.getPath('userData'), 'ui-size.json');
let uiStep = 0;
try { uiStep = Math.max(-2, Math.min(4, +JSON.parse(fs.readFileSync(PREF(), 'utf8')).step || 0)); } catch (e) {}
function autoFactor() {
  if (!win) return 1; const [w, h] = win.getContentSize();
  return Math.round(Math.min(2.4, Math.max(1, Math.min(w / 1280, h / 700))) * 20) / 20;
}
function applyZoom() { if (win && !win.isDestroyed()) win.webContents.setZoomFactor(Math.max(0.6, Math.min(4, autoFactor() * Math.pow(1.15, uiStep)))); }
function setStep(n) { uiStep = Math.max(-2, Math.min(4, Math.round(n))); try { fs.writeFileSync(PREF(), JSON.stringify({ step: uiStep })); } catch (e) {} applyZoom(); }
ipcMain.on('ui-size-get', e => { e.returnValue = uiStep; });
ipcMain.on('ui-size-set', (e, n) => { setStep(+n || 0); });

// ---- files the page makes (receipt PDF / image): saved in Downloads, image can go to the clipboard
ipcMain.handle('save-file', async (e, name, b64, reveal) => {
  try {
    const dir = app.getPath('downloads'); const safe = String(name || 'file').replace(/[\\/:*?"<>|]+/g, '_');
    let f = path.join(dir, safe), n = 1; const ext = path.extname(safe), base = path.basename(safe, ext);
    while (fs.existsSync(f)) f = path.join(dir, `${base} (${n++})${ext}`);
    fs.writeFileSync(f, Buffer.from(String(b64), 'base64'));
    if (reveal) shell.showItemInFolder(f);
    return f;
  } catch (err) { return ''; }
});
ipcMain.handle('copy-image', async (e, b64) => { try { clipboard.writeImage(nativeImage.createFromBuffer(Buffer.from(String(b64), 'base64'))); return true; } catch (err) { return false; } });

// ---- in-app updates from GitHub Releases (same banner as the phone app): checks the latest release, downloads the installer and runs it silently
const REPO = 'minammicheal-web/store';
const IS_DEMO = (() => { try { return require('./package.json').name === 'store-demo'; } catch (e) { return false; } })();
const ASSET = IS_DEMO ? 'Store-Demo-Setup.exe' : 'Store-Setup.exe';
const curBuild = () => { const m = String(app.getVersion()).match(/(\d+)$/); return m ? +m[1] : 0; };
let upd = null;
const toPage = m => { try { if (win && !win.isDestroyed()) win.webContents.executeJavaScript('window.onM3U&&window.onM3U(' + JSON.stringify(m) + ')').catch(() => {}); } catch (e) {} };

// ---- the shop name and logo (Settings) become the window title, the taskbar icon and the desktop / Start menu shortcuts
ipcMain.on('shop-name', (e, name, png) => {
  try {
    name = String(name || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); if (!name) return;
    let img = null; if (png && String(png).startsWith('data:image/png')) { try { img = nativeImage.createFromDataURL(png); if (img.isEmpty()) img = null; } catch (err) { img = null; } }
    if (win && !win.isDestroyed()) { try { win.setIcon(img || nativeImage.createFromPath(path.join(__dirname, 'icon.png'))); } catch (err) {} }
    if (process.platform !== 'win32' || IS_DEMO) return;
    // an .ico holding the logo (a PNG inside an ICO works on Windows 7 and later)
    let ico = process.execPath; const dir = app.getPath('userData');
    try { for (const f of fs.readdirSync(dir)) if (/^shop-.*\.ico$/.test(f)) fs.unlinkSync(path.join(dir, f)); } catch (err) {}
    if (img) { try { const buf = img.resize({ width: 256, height: 256 }).toPNG(), h = Buffer.alloc(22);
      h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(buf.length, 14); h.writeUInt32LE(22, 18);
      ico = path.join(dir, 'shop-' + Date.now().toString(36) + '.ico'); fs.writeFileSync(ico, Buffer.concat([h, buf])); } catch (err) { ico = process.execPath; } }
    const dirs = [app.getPath('desktop'), path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')];
    for (const d of dirs) {
      const nw = path.join(d, name + '.lnk');
      try { shell.writeShortcutLink(nw, 'create', { target: process.execPath, cwd: path.dirname(process.execPath), description: name, icon: ico, iconIndex: 0, appUserModelId: 'com.mina.store' }); } catch (err) { continue; }
      for (const o of ['DayFit', 'Store']) { const old = path.join(d, o + '.lnk'); try { if (old.toLowerCase() !== nw.toLowerCase() && fs.existsSync(old)) fs.unlinkSync(old); } catch (err) {} }
    }
  } catch (err) {}
});
ipcMain.on('app-ver', e => { e.returnValue = curBuild(); });
ipcMain.on('upd-check', async () => {
  try {
    const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'Store-desktop', Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json(), latest = +String(j.tag_name || '').replace(/\D/g, '') || 0, a = (j.assets || []).find(x => x.name === ASSET);
    upd = a ? { url: a.browser_download_url, size: a.size, latest } : null;
    toPage({ type: 'check', latest, current: curBuild(), hasApk: !!a, size: a ? a.size : 0 });
  } catch (e) { toPage({ type: 'error' }); }
});
ipcMain.on('upd-install', async () => {
  if (!upd) return toPage({ type: 'error' });
  try {
    const r = await net.fetch(upd.url, { headers: { 'User-Agent': 'Store-desktop' } });
    if (!r.ok || !r.body) throw new Error('http ' + r.status);
    const total = +r.headers.get('content-length') || upd.size || 0, file = path.join(os.tmpdir(), `Store-update-${upd.latest}.exe`);
    const out = fs.createWriteStream(file), rd = r.body.getReader(); let got = 0, last = -1;
    for (;;) { const { done, value } = await rd.read(); if (done) break; out.write(Buffer.from(value)); got += value.length;
      const pct = total ? Math.floor(got * 100 / total) : -1; if (pct !== last) { last = pct; toPage({ type: 'progress', pct }); } }
    await new Promise(ok => out.end(ok));
    if (total && got < total) throw new Error('short');
    toPage({ type: 'installing' });
    setTimeout(() => {
      try { require('child_process').spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref(); } catch (e) { return toPage({ type: 'error' }); }
      setTimeout(() => app.exit(0), 600);
    }, 900);
  } catch (e) { toPage({ type: 'error' }); }
});

function open() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 560,
    title: 'Store', icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#f1f4f9', autoHideMenuBar: true, show: false,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  // WhatsApp, maps and other links open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`app://${HOST}/`)) { e.preventDefault(); if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url); } });
  // Ctrl + / Ctrl - / Ctrl 0 change the interface size, F5 reload, F11 full screen
  win.webContents.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    if (k.control && (k.key === '=' || k.key === '+')) { setStep(uiStep + 1); e.preventDefault(); }
    else if (k.control && k.key === '-') { setStep(uiStep - 1); e.preventDefault(); }
    else if (k.control && k.key === '0') { setStep(0); e.preventDefault(); }
    else if (k.key === 'F5') { win.webContents.reload(); e.preventDefault(); }
    else if (k.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  // a crash or a hang: the program restarts the page by itself; the sale / purchase / return that was open comes back as a held invoice
  win.webContents.on('render-process-gone', (e, d) => { if (d && d.reason !== 'clean-exit') setTimeout(() => { try { if (!win.isDestroyed()) win.webContents.reload(); } catch (err) {} }, 600); });
  win.on('unresponsive', () => {
    dialog.showMessageBox(win, { type: 'warning', buttons: ['انتظار / Wait', 'إعادة تشغيل / Restart'], defaultId: 0, cancelId: 0, title: 'Store',
      message: 'البرنامج مش بيرد / The program is not responding', detail: 'العمليات المفتوحة محفوظة تلقائيًا وهترجع معلّقة. / Open operations are saved automatically and come back held.' })
      .then(r => { if (r.response === 1) { try { win.webContents.forcefullyCrashRenderer(); win.webContents.reload(); } catch (err) {} } }).catch(() => {});
  });
  win.webContents.setVisualZoomLevelLimits(1, 1);
  win.webContents.on('did-finish-load', applyZoom);
  win.on('resize', applyZoom); win.on('maximize', applyZoom); win.on('unmaximize', applyZoom); win.on('enter-full-screen', applyZoom); win.on('leave-full-screen', applyZoom);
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
  // the computer goes to sleep or the Windows session is locked: the page locks the program too
  ['lock-screen', 'suspend'].forEach(ev => { try { powerMonitor.on(ev, () => { if (win && !win.isDestroyed()) win.webContents.send('os-lock'); }); } catch (e) {} });
});
app.on('window-all-closed', () => app.quit());
