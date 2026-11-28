import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron as electron, expect } from "@playwright/test";

const directory = await mkdtemp(path.join(os.tmpdir(), "feicalendar-tray-"));
const env = { ...process.env, FEICALENDAR_DATA_DIR: directory, FEICALENDAR_DISABLE_NOTIFICATIONS: "1" };
delete env.ELECTRON_RUN_AS_NODE;
let application;
try {
  application = await electron.launch({
    args: [path.resolve("scripts/fixtures/productivity-launch.cjs")], env,
  });
  const tray = (label) => application.evaluate((_electron, prefix) => {
    const item = globalThis.observedTrayMenu.items.find((entry) => entry.label?.startsWith(prefix));
    if (!item) throw new Error("Missing tray item: " + prefix);
    item.click(item);
  }, label);
  const state = async () => JSON.parse(await readFile(path.join(directory, "calendar.json"), "utf8"));
  const page = await application.firstWindow();
  await expect(page.getByRole("heading", { name: "我的日历" })).toBeVisible();
  await page.getByTitle("下一时段").click();
  const title = await page.locator(".toolbar h2").first().innerText();
  await page.getByTitle("下一月").click();
  const miniMonth = await page.locator(".mini-heading b").innerText();
  await page.getByTitle("切换日程侧栏").click();
  await page.evaluate(async () => {
    await window.calendar.settings({ syncMinutes: 1 });
    const start = Date.now() + 45_000;
    await window.calendar.saveEvent({ event: {
      id: "", calendarId: "local", title: "托盘提醒回归", start: new Date(start).toISOString(),
      end: new Date(start + 3600_000).toISOString(), allDay: false, description: "", location: "",
      reminder: 0, recurrence: "", completed: false, syncState: "local",
    } });
  });
  await page.getByTitle("最小化到托盘").click();
  await expect.poll(() => page.isClosed(), { timeout: 40_000 }).toBe(true);
  const suspendedAt = Date.now();
  assert.equal(application.windows().length, 0);
  await expect.poll(async () => {
    const snapshot = await state();
    return Date.parse(snapshot.lastSync) > suspendedAt &&
      snapshot.reminderEntries?.some((entry) => entry.title === "托盘提醒回归");
  }, { timeout: 75_000 }).toBe(true);

  const captureOpened = application.waitForEvent("window");
  await tray("快捷录入");
  const capture = await captureOpened;
  await expect(capture.getByLabel("一句话安排日程")).toBeVisible();
  await capture.evaluate(() => window.calendar.quickCapture("close"));
  await expect.poll(() => capture.isClosed()).toBe(true);

  const opened = application.waitForEvent("window");
  await tray("提醒中心");
  const restored = await opened;
  await expect(restored.getByRole("heading", { name: "提醒中心" })).toBeVisible();
  await restored.getByLabel("关闭设置").click();
  await expect(restored.locator(".toolbar h2").first()).toHaveText(title);
  await expect(restored.locator(".mini-heading b")).toHaveText(miniMonth);
  await expect(restored.locator(".agenda-sidebar")).toHaveCount(0);

  await restored.evaluate(() => window.calendar.settings({ desktopMode: "floating", desktopEnabled: true }));
  await expect.poll(() => application.windows().some((win) => win.url().endsWith("#desktop"))).toBe(true);
  const panel = application.windows().find((win) => win.url().endsWith("#desktop"));
  await restored.getByTitle("最小化到托盘").click();
  await expect.poll(() => restored.isClosed(), { timeout: 40_000 }).toBe(true);
  const fromPanel = application.waitForEvent("window");
  await panel.evaluate(() => window.calendar.navigate({ date: "2030-05-20" }));
  const draft = await fromPanel;
  await expect(draft.getByLabel("开始时间", { exact: true })).toHaveValue(/^2030-05-20/);
  await draft.getByLabel("日程标题", { exact: true }).fill("保留未保存的草稿");
  // Use the native close event even with the editor over the title bar.
  await draft.evaluate(() => window.calendar.window("close"));
  await new Promise((resolve) => setTimeout(resolve, 32_000));
  await tray("打开飞历");
  await expect(draft.getByLabel("日程标题", { exact: true })).toHaveValue("保留未保存的草稿");
  await draft.evaluate(() => window.calendar.settings({ closeToTray: false }));
  const exited = application.waitForEvent("close");
  await draft.evaluate(() => window.calendar.window("close"));
  await exited;
  console.log("PASS tray suspension, timer sync/reminder, capture, navigation, view and draft restoration, desktop panel and exit");
} finally {
  await application?.close();
  await rm(directory, { recursive: true, force: true });
}
