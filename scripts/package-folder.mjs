import { build, Platform, Arch } from "electron-builder";
import { mkdir, mkdtemp, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const {version} = JSON.parse(await readFile("package.json", "utf8"));
const name = `FeiCalendar-${version}-win-x64`;
const output = path.resolve(process.env.FEICALENDAR_OUTPUT_DIR || "release");
await mkdir(output, {recursive: true});
const stage = await mkdtemp(path.join(output, ".folder-build-"));
try {
  process.env.FEICALENDAR_FOLDER_DIST = "1";
  await build({
    targets: Platform.WINDOWS.createTarget("zip", Arch.x64), publish: "never",
    config: { directories: {output: stage}, win: {artifactName: name + ".zip"} },
  });
  const unpacked = path.join(stage, "win-unpacked");
  await stat(path.join(unpacked, "FeiCalendar.portable"));
  execFileSync(process.execPath, ["scripts/check-icons.mjs", path.join(unpacked, "FeiCalendar.exe")], {stdio: "inherit", cwd: root});
  await rename(path.join(stage, name + ".zip"), path.join(output, name + ".zip"));
  const live = path.join(output, name);
  const exists = await stat(live).then(() => true, err => { if (err.code !== "ENOENT") throw err; return false; });
  if (exists) console.log("ZIP 已更新。保留现有便携文件夹及其 Data：" + live);
  else await rename(unpacked, live);
  console.log(path.join(output, name + ".zip"));
} finally {
  await rm(stage, {recursive: true, force: true, maxRetries: 5});
}
