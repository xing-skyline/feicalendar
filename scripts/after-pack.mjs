import { readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const KEEP_LOCALES = new Set(["zh-CN.pak", "zh-TW.pak", "en-US.pak"]);
// WebGPU shader compiler binaries (26 MB) are never used by FeiCalendar (WebGPU is disabled).
const UNUSED_WIN_BINARIES = ["dxcompiler.dll", "dxil.dll"];

export default async function afterPack(context) {
  const appOutDir = context.appOutDir;
  let savedBytes = 0;

  // 1. Strip unused Chromium locale packs (saves ~46 MB unpacked)
  const localesDir = path.join(appOutDir, "locales");
  try {
    const entries = await readdir(localesDir);
    for (const file of entries) {
      if (!KEEP_LOCALES.has(file)) {
        const target = path.join(localesDir, file);
        const info = await stat(target).catch(() => null);
        if (info?.isFile()) {
          await rm(target, { force: true });
          savedBytes += info.size;
        }
      }
    }
  } catch {
    /* Non-Windows or macOS bundle structure without flat locales folder */
  }

  // 2. Strip unused WebGPU compiler DLLs on Windows (saves ~26 MB unpacked)
  if (context.electronPlatformName === "win32") {
    if (process.env.FEICALENDAR_FOLDER_DIST === "1")
      await writeFile(path.join(appOutDir, "FeiCalendar.portable"), "FeiCalendar folder profile v1\n");
    for (const binary of UNUSED_WIN_BINARIES) {
      const target = path.join(appOutDir, binary);
      const info = await stat(target).catch(() => null);
      if (info?.isFile()) {
        await rm(target, { force: true });
        savedBytes += info.size;
      }
    }
  }

  if (savedBytes > 0) {
    console.log(
      `[afterPack] Stripped ${(savedBytes / 1048576).toFixed(1)} MB of unused runtime assets`,
    );
  }
}
