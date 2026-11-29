import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, open, readFile, readdir, rename, rm, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron as electron, expect } from "@playwright/test";

const {version} = JSON.parse(await readFile("package.json", "utf8"));
const zip = path.join(path.resolve(process.env.FEICALENDAR_OUTPUT_DIR || "release"), `FeiCalendar-${version}-win-x64.zip`);
const temp = await mkdtemp(path.join(os.tmpdir(), "fei-folder-"));
const first = path.join(temp, "原电脑 飞历"), copy = path.join(temp, "另一目录 飞历");
const legacy = path.join(temp, "旧版数据");
const env = {...process.env, FEICALENDAR_DATA_DIR: legacy, FEICALENDAR_DISABLE_NOTIFICATIONS: "1"};
delete env.ELECTRON_RUN_AS_NODE;
delete env.FEICALENDAR_DEV_URL;
const password = "synthetic-folder-pass";
let app;
async function start(folder) {
  app = await electron.launch({executablePath: path.join(folder, "FeiCalendar.exe"), cwd: temp, env});
  return app.firstWindow();
}
async function quit() {
  if (app) await app.close();
  app = undefined;
}
async function moveWithRetry(from, to) {
  for (let attempt = 0; attempt < 10; attempt++) {
    try { await rename(from, to); return; }
    catch (err) {
      if ((err.code !== "EPERM" && err.code !== "EBUSY") || attempt === 9) throw err;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
}
async function unlock(page, create) {
  await page.locator("#password").fill(password);
  if (create) await page.locator("#confirm").fill(password);
  const main = app.waitForEvent("window", {timeout: 35_000});
  await page.locator("button").click();
  const loaded = await main;
  await expect(loaded.getByRole("heading", {name: "我的日历"})).toBeVisible();
  return loaded;
}
try {
  await mkdir(first);
  // Pass Unicode paths through Node's Windows file APIs, including on non-Chinese runners.
  const archive = await open(zip, "r");
  try {
    execFileSync("tar.exe", ["-xf", "-"], { cwd: first, windowsHide: true, stdio: [archive.fd, "ignore", "pipe"] });
  } finally { await archive.close(); }
  assert(!(await readdir(first)).includes("Data"), "distribution must have no profile");
  const marker = path.join(first, "FeiCalendar.portable");
  const originalMarker = await readFile(marker);
  await rm(marker);
  await mkdir(legacy);
  let page = await start(first);
  await expect(page.getByRole("heading", {name: "我的日历"})).toBeVisible();
  await page.evaluate(async () => {
    await window.calendar.settings({autoSync:false, autoCheckUpdates:false, teachingWeeks:23});
    await window.calendar.saveConnection({id:"fixture-cloud", name:"虚构连接", kind:"webdav", enabled:false,
      readOnly:true, url:"https://fixture.invalid/portable", username:"fixture-user", password:"fixture-secret"});
    await window.calendar.saveEvent({event:{id:"", calendarId:"local", title:"文件夹迁移测试",
      start:"2030-01-01T09:00:00+08:00", end:"2030-01-01T10:00:00+08:00", allDay:false,
      description:"", location:"", reminder:-1, recurrence:"", completed:false, syncState:"local"}});
  });
  await quit();
  const legacyBytes = await readFile(path.join(legacy, "calendar.json"));
  await writeFile(marker, originalMarker);
  page = await start(first);
  await expect(page.locator("#migrate")).toBeChecked();
  await expect(page.locator("#credentials")).toBeChecked();
  page = await unlock(page, true);
  let state = await page.evaluate(() => window.calendar.snapshot());
  assert.equal(state.connections[0].hasPassword, true);
  assert.equal(state.events[0].title,"文件夹迁移测试");
  await page.evaluate(async () => {
    await window.calendar.settings({teachingWeeks: 27});
    await window.calendar.saveConnection({id:"new-ics", name:"便携订阅", kind:"ics", enabled:false,
      readOnly:true, url:"https://fixture.invalid/ics/private-link", username:""});
  });
  const update = await page.evaluate(() => window.calendar.updateAction("status"));
  assert.equal(update.folder,true);
  assert.equal(update.currentVersion,version);
  assert.equal(update.canInstall,false);
  await quit();
  assert.deepEqual(await readFile(path.join(legacy,"calendar.json")),legacyBytes);
  // Relaunch on the same machine with Data/Runtime intact: must auto-unlock directly into main window!
  page = await start(first);
  await expect(page.getByRole("heading", {name: "我的日历"})).toBeVisible({timeout: 35_000});
  state = await page.evaluate(() => window.calendar.snapshot());
  assert.equal(state.settings.teachingWeeks, 27);
  assert.equal(state.events[0].title, "文件夹迁移测试");
  await quit();
  await cp(first, copy, {recursive:true});
  await moveWithRetry(first,path.join(temp,"原路径已移走"));
  await moveWithRetry(legacy,path.join(temp,"旧配置已移走"));
  // Simulate a new machine / fresh runtime profile. Must prompt for password again.
  await rm(path.join(copy,"Data","Runtime"),{recursive:true,force:true});
  const profile = path.join(copy,"Data","Profile");
  assert((await readdir(path.join(profile,"backups"))).length > 0);
  const vault = path.join(profile,"portable-vault.json");
  const encrypted = await readFile(vault,"utf8");
  assert(!encrypted.includes("fixture-secret") && !encrypted.includes("fixture-user") && !encrypted.includes("private-link") && !encrypted.includes(password));
  page = await start(copy);
  await page.locator("#password").fill("wrong-fixture-password");
  await page.locator("button").click();
  await expect(page.locator("#error")).toContainText("密码不正确");
  assert.equal(await readFile(vault,"utf8"),encrypted);
  // Uncheck remember: next restart on this same machine must prompt for password again.
  await page.locator("#remember").uncheck();
  page = await unlock(page, false);
  state = await page.evaluate(() => window.calendar.snapshot());
  assert.equal(state.settings.teachingWeeks,27);
  assert.equal(state.connections[0].url,"https://fixture.invalid/portable");
  assert.equal(state.connections[0].hasPassword,true);
  assert.equal(state.connections.find(c => c.id === "new-ics").url,"https://fixture.invalid/ics/private-link");
  assert.equal(state.events[0].title,"文件夹迁移测试");
  await page.evaluate(() => window.calendar.settings({teachingWeeks: 28}));
  await quit();
  assert.equal(JSON.parse(await readFile(path.join(profile,"calendar.json"))).settings.teachingWeeks,28);
  // Because #remember was unchecked, launching copy again must show unlock prompt instead of auto-unlocking.
  page = await start(copy);
  await expect(page.locator("#password")).toBeVisible();
  await quit();
  await moveWithRetry(path.join(copy,"Data"),path.join(temp,"保留已有副本"));
  page = await start(copy);
  await expect(page.locator("#migrate")).toBeHidden();
  page = await unlock(page, true);
  state = await page.evaluate(() => window.calendar.snapshot());
  assert.equal(state.events.length,0);
  assert.equal(state.connections.length,0);
  console.log("PASS extracted clean ZIP, fresh start, legacy safeStorage migration, same-machine auto-unlock, new-machine password prompt, remember toggle, copied folder, wrong password, calendar, settings, credentials, backups and writes after move.");
} finally {
  await quit();
  await rm(temp,{recursive:true,force:true,maxRetries:6,retryDelay:250});
}
