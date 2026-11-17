import { _electron as electron, expect } from "@playwright/test";
import { cp, mkdtemp, mkdir, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin") throw new Error("Run this check on macOS");
const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = await mkdtemp(path.join(os.tmpdir(), "feicalendar-mac-"));
const bundle = path.join(directory, "移动后的 飞历.app");
const source = process.env.FEICALENDAR_MAC_APP || path.join(
  root, "release", process.arch === "arm64" ? "mac-arm64" : "mac", "FeiCalendar.app",
);
const env = {
  ...process.env,
  PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
  FEICALENDAR_DATA_DIR: path.join(directory, "日历数据"),
  FEICALENDAR_DISABLE_NOTIFICATIONS: "1",
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.FEICALENDAR_DEV_URL;
let application;
try {
  await cp(source, bundle, { recursive: true, verbatimSymlinks: true });
  await mkdir(env.FEICALENDAR_DATA_DIR);
  const executablePath = path.join(bundle, "Contents/MacOS/FeiCalendar");
  const cli = path.join(bundle, "Contents/Resources/lark-cli/bin/lark-cli");
  const version = await run(cli, ["--version"], { env });
  expect(version.stdout).toMatch(/\d+\.\d+\.\d+/);
  const desktop = await run(process.execPath, [path.join(root, "scripts/smoke.mjs")], {
    cwd: directory,
    env: { ...env, FEICALENDAR_EXECUTABLE: executablePath },
    timeout: 600_000,
  });
  console.log(desktop.stdout.trim());
  application = await electron.launch({ executablePath, args: [], cwd: directory, env });
  const page = await application.firstWindow();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await expect(page.getByRole("heading", { name: "我的日历" })).toBeVisible();
  expect(await page.evaluate(() => window.calendar.platform)).toBe("darwin");
  await page.evaluate(() => window.calendar.settings({
    autoCheckUpdates: false, desktopEnabled: true, desktopMode: "floating",
  }));
  await expect.poll(() => page.evaluate(() => window.calendar.desktopStatus()))
    .toEqual({ mode: "floating", visible: true });
  const panel = application.windows().find((item) => item.url().endsWith("#desktop"));
  await expect(panel.locator(".desktop-panel")).toBeVisible();
  await page.evaluate(() => window.calendar.settings({ desktopMode: "topmost" }));
  await expect.poll(() => application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith("#desktop"))?.isAlwaysOnTop(),
  )).toBe(true);
  // Existing Windows settings remain readable when copied to a Mac.
  await page.evaluate(() => window.calendar.settings({ desktopMode: "embedded" }));
  await expect.poll(() => page.evaluate(() => window.calendar.desktopStatus()))
    .toEqual({ mode: "floating", visible: true });
  await page.evaluate(() => window.calendar.quickCapture("open"));
  await expect.poll(() => application.windows().some((item) => item.url().endsWith("#capture")))
    .toBe(true);
  await page.evaluate(() => window.calendar.quickCapture("close"));
  await page.getByTitle("最小化到托盘", { exact: true }).click();
  await application.evaluate(({ app }) => app.emit("activate"));
  await expect.poll(() => application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find((win) => !win.webContents.getURL().includes("#"))?.isVisible(),
  )).toBe(true);
  expect(await application.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().items[0].submenu.items.some((item) => item.label === "退出飞历"),
  )).toBe(true);
  expect((await page.evaluate(() => window.calendar.updateAction("status"))).canInstall).toBe(false);
  await page.getByTitle("设置", { exact: true }).click();
  await page.getByRole("button", { name: "桌面日历", exact: true }).click();
  const opacity = page.getByLabel("桌面背景不透明度");
  await opacity.press("Home");
  await expect.poll(() => page.evaluate(async () =>
    (await window.calendar.snapshot()).settings.desktopOpacity,
  )).toBe(0);
  await opacity.press("End");
  await expect.poll(() => page.evaluate(async () =>
    (await window.calendar.snapshot()).settings.desktopOpacity,
  )).toBe(100);
  await page.getByLabel("关闭设置").click();
  await page.screenshot({ path: path.join(root, "test-results/macos-portable.png") });
  expect(errors).toEqual([]);
  console.log("PASS relocated macOS app, isolated PATH, bundled Feishu CLI, floating/topmost panel, legacy settings, quick capture, Dock activation and native menu");
} finally {
  await application?.close();
  await rm(directory, { recursive: true, force: true });
}
