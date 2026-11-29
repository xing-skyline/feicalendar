import { app, BrowserWindow, ipcMain, safeStorage } from "electron";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PortableVault } from "./portable-vault";
import { DeviceUnlockStore } from "./device-unlock";
import type { Connection } from "../src/shared/types";

export const importHelper = process.argv.includes("--feicalendar-import-legacy-vault") && Boolean(process.send);
const besideExe = path.dirname(process.execPath);
export const folderData = process.platform === "win32" && app.isPackaged && !importHelper &&
  existsSync(path.join(besideExe, "FeiCalendar.portable")) ? path.join(besideExe, "Data") : undefined;

async function copyRegular(source: string, target: string) {
  const info = await lstat(source);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error("旧配置中含有非普通文件，请检查原数据目录。");
  await copyFile(source, target);
}

// Chromium's Windows key is bound to the user's Local State. Run only against
// a private scratch copy and send the password over IPC, never as an argument.
async function importCredentials(legacy: string, stage: string, password: string) {
  const scratch = await mkdtemp(path.join(os.tmpdir(), "feicalendar-import-"));
  try {
    for (const name of ["Local State", "connections.encrypted"]) {
      if (existsSync(path.join(legacy, name))) await copyRegular(path.join(legacy, name), path.join(scratch, name));
    }
    await new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, ["--feicalendar-import-legacy-vault"], {
        windowsHide: true, env: {...process.env, FEICALENDAR_DATA_DIR: scratch},
        stdio: ["ignore", "ignore", "ignore", "ipc"],
      });
      const timeout = setTimeout(() => child.kill(), 30_000);
      child.once("error", error => { clearTimeout(timeout); reject(error); });
      child.once("exit", code => {
        clearTimeout(timeout);
        if (code === 0) resolve();
        else reject(new Error("原 Windows 用户的凭据无法解锁。请在原机原账号下导入，或取消勾选“迁移旧云连接凭据”。"));
      });
      child.send({stage, password}, error => { if (error) child.kill(); });
    });
  } finally { await rm(scratch, {recursive: true, force: true, maxRetries: 4}); }
}

export function runImportHelper() {
  process.once("disconnect", () => app.exit(1));
  process.once("message", async (message: {stage: string; password: string}) => {
    try {
      await app.whenReady();
      const cipher = await readFile(path.join(app.getPath("userData"), "connections.encrypted"));
      const records = JSON.parse(safeStorage.decryptString(cipher)) as Record<string, Connection>;
      if (!records || Array.isArray(records) || typeof records !== "object") throw new Error();
      const vault = await PortableVault.create(message.stage, message.password, records);
      vault.close();
      app.exit(0);
    } catch { app.exit(1); }
  });
}

async function initialize(data: string, legacy: string, password: string, migrate: boolean, credentials: boolean) {
  const stage = await mkdtemp(path.join(data, ".setup-"));
  const profile = path.join(data, "Profile");
  try {
    if (migrate) {
      for (const name of ["calendar.json", "calendar.json.backup", "desktop-panel.json"]) {
        if (existsSync(path.join(legacy, name))) await copyRegular(path.join(legacy, name), path.join(stage, name));
      }
      const backups = path.join(legacy, "backups");
      if (existsSync(backups)) {
        const info = await lstat(backups);
        if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("旧备份目录不是普通目录。");
        await mkdir(path.join(stage, "backups"));
        for (const name of await readdir(backups)) {
          if (/^\d{4}-\d{2}-\d{2}\.json$/.test(name)) await copyRegular(path.join(backups, name), path.join(stage, "backups", name));
        }
      }
    }
    if (migrate && credentials && existsSync(path.join(legacy, "connections.encrypted"))) {
      await importCredentials(legacy, stage, password);
    } else {
      (await PortableVault.create(stage, password)).close();
    }
    await rename(stage, profile);
  } finally { await rm(stage, {recursive: true, force: true}); }
  return PortableVault.open(profile, password);
}

export async function forgetDeviceUnlock(data: string) {
  const store = new DeviceUnlockStore(path.join(data, "Runtime"));
  await store.forgetCurrent();
}

export async function unlockFolder(data: string) {
  const profile = path.join(data, "Profile");
  const runtime = path.join(data, "Runtime");
  const create = !existsSync(profile);
  if (!create && !existsSync(path.join(profile, "portable-vault.json"))) throw new Error("Data/Profile 缺少便携凭据库。请从完整的 Data 备份恢复。");
  const deviceUnlock = new DeviceUnlockStore(runtime);
  if (!create) {
    try {
      const salt = await PortableVault.readSalt(profile);
      const cachedKey = await deviceUnlock.loadKey(salt);
      if (cachedKey) {
        try {
          return await PortableVault.openWithKey(profile, cachedKey);
        } catch {
          await deviceUnlock.forgetCurrent().catch(() => {});
        } finally {
          cachedKey.fill(0);
        }
      }
    } catch {
      /* Vault header errors will be surfaced cleanly in the unlock dialog. */
    }
  }
  const legacy = process.env.FEICALENDAR_DATA_DIR || path.join(app.getPath("appData"), "FeiCalendar");
  const canImport = create && ["calendar.json", "calendar.json.backup", "connections.encrypted"].some(name => existsSync(path.join(legacy, name)));
  const hasLegacyVault = canImport && existsSync(path.join(legacy, "connections.encrypted"));
  const win = new BrowserWindow({
    width: 535, height: 590, resizable: false, show: false, autoHideMenuBar: true,
    title: "飞历 · 便携文件夹", icon: path.join(app.getAppPath(), "build/icon.png"),
    webPreferences: {preload: path.join(__dirname, "portable-preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false},
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({action: "deny"}));
  win.webContents.on("will-navigate", e => e.preventDefault());
  const activate = () => { win.show(); win.focus(); };
  app.on("second-instance", activate);
  let result: PortableVault | undefined;
  let busy = false;
  win.on("close", event => { if (busy) event.preventDefault(); });
  const closed = new Promise<void>(resolve => win.once("closed", resolve));
  ipcMain.handle("portable:unlock", async (event, password: unknown, migrate: unknown, credentials: unknown, remember: unknown) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || typeof password !== "string" || busy) return "请重试。";
    busy = true;
    try {
      result = create ? await initialize(data, legacy, password, canImport && migrate === true, hasLegacyVault && credentials === true)
        : await PortableVault.open(profile, password);
      if (remember !== false) {
        const material = result.exportUnlockMaterial();
        try { await deviceUnlock.saveKey(material.salt, material.key); }
        catch { /* Remembered unlock is best-effort; never block opening. */ }
        finally { material.key.fill(0); }
      } else {
        await deviceUnlock.forgetCurrent().catch(() => {});
      }
      win.destroy();
      return "";
    } catch (error) { return (error as Error).message; }
    finally { busy = false; }
  });
  try {
    win.once("ready-to-show", () => win.show());
    await win.loadFile(path.join(app.getAppPath(), "build/portable-unlock.html"), { hash: [create ? "create" : "unlock", canImport ? "import" : "", hasLegacyVault ? "secrets" : ""].join(",") });
    await closed;
    return result;
  } finally {
    app.removeListener("second-instance", activate);
    ipcMain.removeHandler("portable:unlock");
    if (!win.isDestroyed()) win.destroy();
  }
}
