// Bureau for Windows (and macOS/Linux): a desktop window around Bureau.
// "This computer" mode runs the server privately on 127.0.0.1; "Hosted" mode opens your own Bureau server.
import { app, BrowserWindow, Menu, shell, dialog, ipcMain, nativeTheme, session } from "electron";
import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { startLocalServer } from "./server-host.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const icon = path.join(here, "build", process.platform === "win32" ? "icon.ico" : "icon.png");
const CREDIT = "Bureau · created by Ayush Satti";

app.setAppUserModelId("com.bureau.desktop");
if (!app.requestSingleInstanceLock()) app.quit();

const settingsFile = () => path.join(app.getPath("userData"), "desktop.json");
function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), "utf8"));
  } catch {
    return { mode: "local", hostedUrl: "", askedShortcut: false };
  }
}
function writeSettings(s) {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2));
}

let win = null;
let origin = "";

let workDir = null;
async function resolveOrigin() {
  const s = readSettings();
  if (s.mode === "hosted" && /^https?:\/\//.test(s.hostedUrl)) return s.hostedUrl.replace(/\/$/, "");
  // On this computer there are no accounts. A fresh secret each launch proves the window is the owner;
  // other programs on the computer can reach the port but not this cookie.
  const token = crypto.randomBytes(32).toString("hex");
  const started = await startLocalServer({ appRoot, dataDir: path.join(app.getPath("userData"), "data"), localToken: token, workDir: s.workDir || undefined });
  workDir = started.workDir;
  await session.defaultSession.cookies.set({ url: started.url, name: "blocal", value: token, httpOnly: true, sameSite: "strict", path: "/" });
  return started.url;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: "Bureau",
    icon,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#111110" : "#E4E4E0",
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: path.join(here, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  win.once("ready-to-show", () => win.show());
  win.loadFile(path.join(here, "splash.html"));
  // Links to other sites open in the normal browser; Bureau's own pages stay in the window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(origin)) return { action: "allow" };
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    const allowed = url.startsWith(origin) || url.startsWith("file://") || isSignInProvider(url);
    if (!allowed) {
      e.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });
  win.on("closed", () => (win = null));
}

// Sign in with Claude, ChatGPT or Google happens inside the window and returns to Bureau.
function isSignInProvider(url) {
  try {
    const h = new URL(url).hostname;
    return ["auth.claude.com", "claude.ai", "identity.anthropic.com", "auth.openai.com", "chatgpt.com", "accounts.google.com"].some((d) => h === d || h.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function buildMenu() {
  const s = readSettings();
  const template = [
    { label: "File", submenu: [{ label: "New window", accelerator: "CmdOrCtrl+N", click: () => openAppWindow() }, { type: "separator" }, { role: "quit" }] },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [{ role: "reload" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }, ...(app.isPackaged ? [] : [{ role: "toggleDevTools" }])],
    },
    {
      label: "Server",
      submenu: [
        { label: "Run on this computer", type: "radio", checked: s.mode !== "hosted", click: () => switchMode("local") },
        { label: "Use a hosted Bureau…", type: "radio", checked: s.mode === "hosted", click: () => openConnectWindow() },
        { type: "separator" },
        { label: "Open data folder", click: () => shell.openPath(app.getPath("userData")) },
        { label: "Open work folder (where commands run)", click: () => workDir && shell.openPath(workDir) },
        { label: "Change work folder…", click: () => chooseWorkDir() },
      ],
    },
    {
      label: "Help",
      submenu: [
        { label: "Add desktop shortcut", visible: process.platform === "win32", click: () => addDesktopShortcut(true) },
        { type: "separator" },
        { label: "About Bureau", click: () => dialog.showMessageBox({ type: "none", icon, title: "About Bureau", message: "Bureau", detail: `Version ${app.getVersion()}\n${CREDIT}` }) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function openAppWindow() {
  if (!origin) return;
  const w = new BrowserWindow({ width: 1200, height: 800, icon, backgroundColor: "#E4E4E0", autoHideMenuBar: true, webPreferences: { preload: path.join(here, "preload.cjs"), contextIsolation: true, sandbox: true } });
  w.loadURL(`${origin}/app`);
}

async function chooseWorkDir() {
  const r = await dialog.showOpenDialog(win, { title: "Folder where Bureau runs commands", properties: ["openDirectory", "createDirectory"], defaultPath: workDir || app.getPath("documents") });
  if (r.canceled || !r.filePaths[0]) return;
  writeSettings({ ...readSettings(), workDir: r.filePaths[0] });
  app.relaunch();
  app.exit(0);
}

async function switchMode(mode, hostedUrl) {
  const s = readSettings();
  writeSettings({ ...s, mode, hostedUrl: hostedUrl ?? s.hostedUrl });
  app.relaunch();
  app.exit(0);
}

function openConnectWindow() {
  const w = new BrowserWindow({ width: 520, height: 380, resizable: false, parent: win ?? undefined, modal: !!win, icon, backgroundColor: "#E4E4E0", autoHideMenuBar: true, webPreferences: { preload: path.join(here, "preload.cjs"), contextIsolation: true, sandbox: true } });
  w.loadFile(path.join(here, "connect.html"), { query: { url: readSettings().hostedUrl || "" } });
}
ipcMain.handle("bureau:connect", async (_e, url) => {
  if (url === "local") return switchMode("local");
  if (!/^https:\/\/[^\s]+$/.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(url)) return { ok: false, error: "Use the full https:// address of your Bureau server." };
  try {
    const r = await fetch(`${url.replace(/\/$/, "")}/healthz`);
    if (!r.ok) throw new Error();
  } catch {
    return { ok: false, error: "Couldn't reach a Bureau server at that address." };
  }
  await switchMode("hosted", url.replace(/\/$/, ""));
  return { ok: true };
});

// Portable copies have no installer, so offer the desktop shortcut on first launch.
async function addDesktopShortcut(force = false) {
  if (process.platform !== "win32") return;
  const s = readSettings();
  if (!force && s.askedShortcut) return;
  const target = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  const link = path.join(app.getPath("desktop"), "Bureau.lnk");
  if (!force) {
    const { response } = await dialog.showMessageBox(win, { type: "question", buttons: ["Add shortcut", "Not now"], defaultId: 0, cancelId: 1, title: "Bureau", message: "Add a Bureau shortcut to your desktop?", icon });
    writeSettings({ ...readSettings(), askedShortcut: true });
    if (response !== 0) return;
  }
  const ok = shell.writeShortcutLink(link, fs.existsSync(link) ? "replace" : "create", { target, icon: target, iconIndex: 0, description: "Bureau, your AI business OS", appUserModelId: "com.bureau.desktop" });
  if (force) dialog.showMessageBox(win, { message: ok ? "Shortcut added to your desktop." : "Couldn't add the shortcut.", icon });
}

app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.on("window-all-closed", () => app.quit());

app.whenReady().then(async () => {
  buildMenu();
  createWindow();
  try {
    origin = await resolveOrigin();
    await win?.loadURL(`${origin}/app`);
    if (process.env.PORTABLE_EXECUTABLE_FILE) addDesktopShortcut(false);
  } catch (e) {
    dialog.showErrorBox("Bureau couldn't start", String(e?.message ?? e));
    app.quit();
  }
});
