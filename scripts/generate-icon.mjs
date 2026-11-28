import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import path from "node:path";

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="bg" x1="12%" y1="6%" x2="88%" y2="94%">
      <stop offset="0%" stop-color="#A6E4FF"/>
      <stop offset="46%" stop-color="#60BCFE"/>
      <stop offset="100%" stop-color="#348EEB"/>
    </linearGradient>
    <radialGradient id="topGlow" cx="24%" cy="16%" r="64%">
      <stop offset="0%" stop-color="#EDF9FF" stop-opacity="0.72"/>
      <stop offset="52%" stop-color="#BCE9FF" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#348EEB" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="card" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#EFF7FF"/>
    </linearGradient>
    <linearGradient id="band" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#C4E9FF"/>
      <stop offset="50%" stop-color="#9BD6FF"/>
      <stop offset="100%" stop-color="#7BC7FC"/>
    </linearGradient>
    <linearGradient id="ring" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="68%" stop-color="#ECF6FF"/>
      <stop offset="100%" stop-color="#C4E2FB"/>
    </linearGradient>
    <linearGradient id="today" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#63C5FF"/>
      <stop offset="100%" stop-color="#2E8AEB"/>
    </linearGradient>
    <linearGradient id="wingMain" x1="8%" y1="88%" x2="94%" y2="10%">
      <stop offset="0%" stop-color="#3593EE"/>
      <stop offset="42%" stop-color="#67C3FF"/>
      <stop offset="82%" stop-color="#B0E7FF"/>
      <stop offset="100%" stop-color="#E8F9FF"/>
    </linearGradient>
    <linearGradient id="wingMid" x1="12%" y1="90%" x2="92%" y2="20%">
      <stop offset="0%" stop-color="#4AA7F7"/>
      <stop offset="52%" stop-color="#96DCFF"/>
      <stop offset="100%" stop-color="#EBF9FF"/>
    </linearGradient>
    <linearGradient id="wingLow" x1="15%" y1="90%" x2="90%" y2="35%">
      <stop offset="0%" stop-color="#3D9BF2"/>
      <stop offset="60%" stop-color="#7FD2FF"/>
      <stop offset="100%" stop-color="#D7F3FF"/>
    </linearGradient>
    <filter id="cardShadow" x="-15%" y="-15%" width="130%" height="135%">
      <feDropShadow dx="0" dy="22" stdDeviation="24" flood-color="#135399" flood-opacity="0.24"/>
    </filter>
    <filter id="ringShadow" x="-25%" y="-15%" width="150%" height="140%">
      <feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#1A5FA8" flood-opacity="0.22"/>
    </filter>
    <filter id="wingShadow" x="-15%" y="-15%" width="135%" height="135%">
      <feDropShadow dx="-6" dy="16" stdDeviation="18" flood-color="#12559B" flood-opacity="0.25"/>
    </filter>
  </defs>

  <!-- Apple macOS Squircle Base -->
  <rect x="44" y="44" width="936" height="936" rx="224" fill="url(#bg)"/>
  <rect x="44" y="44" width="936" height="936" rx="224" fill="url(#topGlow)"/>
  <rect x="48" y="48" width="928" height="928" rx="220" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="7"/>

  <!-- Frosted Calendar Sheet -->
  <g filter="url(#cardShadow)">
    <rect x="194" y="252" width="602" height="560" rx="116" fill="url(#card)"/>
    <path d="M194 368C194 303.935 245.935 252 310 252H680C744.065 252 796 303.935 796 368V402H194V368Z" fill="url(#band)"/>
    <line x1="194" y1="402" x2="796" y2="402" stroke="#A6D9FE" stroke-width="3" opacity="0.7"/>
  </g>

  <!-- Binding Sockets & Pearl Rings -->
  <circle cx="356" cy="296" r="46" fill="#2B7ED6" opacity="0.24"/>
  <circle cx="634" cy="296" r="46" fill="#2B7ED6" opacity="0.24"/>
  <g filter="url(#ringShadow)">
    <rect x="322" y="170" width="68" height="156" rx="34" fill="url(#ring)"/>
    <rect x="600" y="170" width="68" height="156" rx="34" fill="url(#ring)"/>
  </g>

  <!-- Minimal Date Grid -->
  <rect x="278" y="462" width="102" height="88" rx="28" fill="url(#today)"/>
  <rect x="414" y="462" width="102" height="88" rx="28" fill="#D5EDFF"/>
  <rect x="550" y="462" width="102" height="88" rx="28" fill="#D5EDFF"/>
  <rect x="278" y="584" width="102" height="88" rx="28" fill="#D5EDFF"/>
  <rect x="414" y="584" width="102" height="88" rx="28" fill="#D5EDFF"/>

  <!-- Flowing Glass Wing ("飞") -->
  <g filter="url(#wingShadow)">
    <path d="M352 812C488 794 592 730 688 672C748 636 786 626 814 612C788 706 710 778 604 804C516 824 426 820 352 812Z" fill="url(#wingLow)"/>
    <path d="M342 812C482 780 572 688 678 614C754 562 820 546 864 514C844 618 766 712 664 764C572 810 456 818 342 812Z" fill="url(#wingMid)"/>
    <path d="M332 812C474 764 550 634 656 544C736 476 832 454 904 398C918 494 866 604 776 684C684 766 546 816 332 812Z" fill="url(#wingMain)"/>
    <path d="M388 796C514 748 584 624 680 542C750 482 832 458 892 414" fill="none" stroke="rgba(255,255,255,0.62)" stroke-width="7" stroke-linecap="round"/>
  </g>
</svg>`;

const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];

function packIco(entries) {
  const header = Buffer.alloc(6 + entries.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = header.length;
  entries.forEach(({ size, png }, index) => {
    const base = 6 + index * 16;
    header.writeUInt8(size >= 256 ? 0 : size, base);
    header.writeUInt8(size >= 256 ? 0 : size, base + 1);
    header.writeUInt8(0, base + 2);
    header.writeUInt8(0, base + 3);
    header.writeUInt16LE(1, base + 4);
    header.writeUInt16LE(32, base + 6);
    header.writeUInt32LE(png.length, base + 8);
    header.writeUInt32LE(offset, base + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...entries.map((entry) => entry.png)]);
}

let browser;
for (const options of [{ channel: "msedge" }, { channel: "chrome" }, {}]) {
  try {
    browser = await chromium.launch(options);
    break;
  } catch {
    /* Try next browser */
  }
}
if (!browser) throw new Error("No Chromium/Edge browser available for icon rendering");
try {
  const page = await browser.newPage({
    viewport: { width: 512, height: 512 },
    deviceScaleFactor: 1,
  });
  await page.setContent(
    `<!doctype html><html><body style="margin:0;background:transparent;display:grid;place-items:center;width:100vw;height:100vh;overflow:hidden">${svg}</body></html>`,
  );
  const el = page.locator("svg");
  await el.evaluate((node) => {
    node.setAttribute("width", "512");
    node.setAttribute("height", "512");
  });
  const png512 = await el.screenshot({ type: "png", omitBackground: true });
  await writeFile(path.resolve("build/icon.png"), png512);

  const entries = [];
  for (const size of sizes) {
    await page.setViewportSize({ width: size, height: size });
    await el.evaluate((node, px) => {
      node.setAttribute("width", String(px));
      node.setAttribute("height", String(px));
    }, size);
    const png = await el.screenshot({ type: "png", omitBackground: true });
    entries.push({ size, png });
  }
  const ico = packIco(entries);
  await writeFile(path.resolve("build/icon.ico"), ico);
  console.log(
    `Generated build/icon.png (${(png512.length / 1024).toFixed(1)} KB) and build/icon.ico (${(ico.length / 1024).toFixed(1)} KB, ${sizes.length} sizes)`,
  );
} finally {
  await browser.close();
}
