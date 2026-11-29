import test from "node:test";
import assert from "node:assert/strict";
import {
  clampDesktopBounds,
  defaultDesktopBounds,
  desktopLayoutOf,
  parseSavedDesktopBounds,
  serializeDesktopBounds,
} from "../src/shared/desktop-layout";

test("desktopLayoutOf maps grid to large and month/week/day/agenda to compact", () => {
  assert.equal(desktopLayoutOf("grid"), "large");
  assert.equal(desktopLayoutOf("month"), "compact");
  assert.equal(desktopLayoutOf("week"), "compact");
  assert.equal(desktopLayoutOf("day"), "compact");
  assert.equal(desktopLayoutOf("agenda"), "compact");
  assert.equal(desktopLayoutOf(undefined), "compact");
});

test("legacy stuck large desktop-panel.json heals automatically when switching back to compact", () => {
  const legacyStuck = { x: 412, y: 28, width: 1100, height: 650 };
  const parsed = parseSavedDesktopBounds(legacyStuck);
  assert.deepEqual(parsed.large, legacyStuck);
  assert.equal(parsed.compact, undefined);

  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  const compactFallback = defaultDesktopBounds(area, "compact");
  assert.ok(compactFallback.width <= 420);
  assert.equal(compactFallback.x, area.width - compactFallback.width - 24);
});

test("legacy compact desktop-panel.json loads as compact layout", () => {
  const legacyCompact = { x: 1400, y: 40, width: 380, height: 620 };
  const parsed = parseSavedDesktopBounds(legacyCompact);
  assert.deepEqual(parsed.compact, legacyCompact);
  assert.equal(parsed.large, undefined);
});

test("serializeDesktopBounds preserves top-level rect and per-layout bounds", () => {
  const compact = { x: 1500, y: 28, width: 396, height: 680 };
  const large = { x: 412, y: 28, width: 1100, height: 650 };
  const serialized = serializeDesktopBounds(compact, { compact, large });
  assert.equal(serialized.x, 1500);
  assert.equal(serialized.width, 396);
  assert.deepEqual(serialized.layouts?.compact, compact);
  assert.deepEqual(serialized.layouts?.large, large);

  const reparsed = parseSavedDesktopBounds(serialized);
  assert.deepEqual(reparsed.compact, compact);
  assert.deepEqual(reparsed.large, large);
});

test("clampDesktopBounds enforces minimum width per layout and stays within work area", () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  const clampedCompact = clampDesktopBounds(
    { x: 5000, y: -50, width: 100, height: 100 },
    area,
    "compact",
  );
  assert.equal(clampedCompact.width, 320);
  assert.equal(clampedCompact.height, 360);
  assert.equal(clampedCompact.x, 1920 - 320);
  assert.equal(clampedCompact.y, 0);

  const clampedLarge = clampDesktopBounds(
    { x: 100, y: 20, width: 400, height: 650 },
    area,
    "large",
  );
  assert.equal(clampedLarge.width, 680);
});
