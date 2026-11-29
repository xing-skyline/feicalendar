import type { DesktopView } from "./types";

export type DesktopLayout = "compact" | "large";

export interface PanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SavedDesktopBounds extends PanelRect {
  layouts?: Partial<Record<DesktopLayout, PanelRect>>;
}

export function desktopLayoutOf(view?: DesktopView): DesktopLayout {
  return view === "grid" ? "large" : "compact";
}

export function isValidRect(value: unknown): value is PanelRect {
  if (!value || typeof value !== "object") return false;
  const rect = value as Record<string, unknown>;
  return (
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    Number.isFinite(rect.height)
  );
}

export function defaultDesktopBounds(
  area: PanelRect,
  layout: DesktopLayout,
): PanelRect {
  const width =
    layout === "large"
      ? Math.min(1120, Math.max(680, area.width - 48))
      : Math.min(396, Math.max(320, area.width - 48));
  const height = Math.min(680, Math.max(360, area.height - 56));
  return {
    x: Math.round(area.x + area.width - width - 24),
    y: Math.round(area.y + 28),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export function clampDesktopBounds(
  bounds: PanelRect,
  area: PanelRect,
  layout: DesktopLayout,
): PanelRect {
  const minWidth = layout === "large" ? Math.min(680, area.width) : 320;
  const width = Math.round(
    Math.min(Math.max(minWidth, bounds.width), area.width),
  );
  const height = Math.round(Math.min(Math.max(360, bounds.height), area.height));
  return {
    x: Math.round(
      Math.min(Math.max(bounds.x, area.x), area.x + area.width - width),
    ),
    y: Math.round(
      Math.min(Math.max(bounds.y, area.y), area.y + area.height - height),
    ),
    width,
    height,
  };
}

export function parseSavedDesktopBounds(
  raw: unknown,
): Partial<Record<DesktopLayout, PanelRect>> {
  if (!raw || typeof raw !== "object") return {};
  const data = raw as Record<string, unknown>;
  const layouts: Partial<Record<DesktopLayout, PanelRect>> = {};
  if (data.layouts && typeof data.layouts === "object") {
    const savedLayouts = data.layouts as Record<string, unknown>;
    if (isValidRect(savedLayouts.compact)) {
      layouts.compact = {
        x: savedLayouts.compact.x,
        y: savedLayouts.compact.y,
        width: savedLayouts.compact.width,
        height: savedLayouts.compact.height,
      };
    }
    if (isValidRect(savedLayouts.large)) {
      layouts.large = {
        x: savedLayouts.large.x,
        y: savedLayouts.large.y,
        width: savedLayouts.large.width,
        height: savedLayouts.large.height,
      };
    }
    if (layouts.compact || layouts.large) return layouts;
  }
  // Legacy desktop-panel.json (no layouts map): classify by width so a panel
  // previously stuck at large-month width auto-heals when switching to compact.
  if (isValidRect(data)) {
    const rect: PanelRect = {
      x: data.x,
      y: data.y,
      width: data.width,
      height: data.height,
    };
    if (rect.width >= 760) layouts.large = rect;
    else layouts.compact = rect;
  }
  return layouts;
}

export function serializeDesktopBounds(
  active: PanelRect,
  layouts: Partial<Record<DesktopLayout, PanelRect>>,
): SavedDesktopBounds {
  return {
    x: active.x,
    y: active.y,
    width: active.width,
    height: active.height,
    layouts: {
      ...(layouts.compact ? { compact: layouts.compact } : {}),
      ...(layouts.large ? { large: layouts.large } : {}),
    },
  };
}
