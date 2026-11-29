import { build } from "esbuild";

const sourcemap = process.env.FEICALENDAR_SOURCEMAP === "1";

await build({
  entryPoints: ["electron/main.ts", "electron/preload.ts", "electron/portable-preload.ts"],
  outdir: "dist-electron",
  bundle: true,
  minify: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outExtension: { ".js": ".cjs" },
  external: ["electron", "koffi"],
  sourcemap,
});
