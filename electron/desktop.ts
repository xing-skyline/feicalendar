import { BrowserWindow, screen, app, type Rectangle } from "electron";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Settings } from "../src/shared/types";
import {
  clampDesktopBounds,
  defaultDesktopBounds,
  desktopLayoutOf,
  parseSavedDesktopBounds,
  serializeDesktopBounds,
  type DesktopLayout,
} from "../src/shared/desktop-layout";
import { DesktopHost } from "./desktop-native";

export class DesktopPanel {
  window: BrowserWindow | null = null;
  private host?: DesktopHost;
  private movement?: ReturnType<typeof setInterval>;
  private recovery?: ReturnType<typeof setInterval>;
  private bounds?: Rectangle;
  private layouts: Partial<Record<DesktopLayout, Rectangle>> = {};
  private loaded = false;
  private opening?: Promise<void>;
  private settings!: Settings;
  private stopped = false;
  private hidden = false;
  constructor(
    private directory: string,
    private changed: () => void,
  ) {}
  get status() {
    return {
      mode: this.window
        ? this.host?.embedded
          ? ("embedded" as const)
          : ("floating" as const)
        : ("off" as const),
      visible: Boolean(this.window?.isVisible()),
    };
  }
  async apply(settings: Settings) {
    if (this.opening) await this.opening.catch(() => {});
    const previousLayout = this.settings
      ? desktopLayoutOf(this.settings.desktopView)
      : undefined;
    const nextLayout = desktopLayoutOf(settings.desktopView);
    const modeChanged =
      this.settings && this.settings.desktopMode !== settings.desktopMode;
    const displayChanged =
      this.settings && this.settings.desktopDisplay !== settings.desktopDisplay;
    const layoutChanged = Boolean(
      previousLayout && previousLayout !== nextLayout,
    );
    if (layoutChanged && previousLayout) {
      const current = this.host?.bounds() || this.bounds;
      if (current) this.layouts[previousLayout] = current;
    }
    this.settings = { ...settings };
    if (modeChanged) this.close();
    if (displayChanged) {
      this.layouts = {};
      this.reset();
    } else if (layoutChanged) {
      this.switchLayout(nextLayout);
    }
    if (!settings.desktopEnabled) {
      this.close();
      return;
    }
    if (this.window || this.stopped) return;
    if (this.opening) return this.opening;
    this.opening = this.create().finally(() => {
      this.opening = undefined;
    });
    return this.opening;
  }
  private layout(): DesktopLayout {
    return desktopLayoutOf(this.settings?.desktopView);
  }
  private targetArea(): Rectangle {
    const display =
      screen
        .getAllDisplays()
        .find((item) => String(item.id) === this.settings.desktopDisplay) ||
      screen.getPrimaryDisplay();
    return display.workArea;
  }
  private defaultBounds(layout: DesktopLayout = this.layout()): Rectangle {
    return defaultDesktopBounds(this.targetArea(), layout);
  }
  private clamp(
    bounds: Rectangle,
    layout: DesktopLayout = this.layout(),
  ): Rectangle {
    const area = screen.getDisplayMatching(bounds).workArea;
    return clampDesktopBounds(bounds, area, layout);
  }
  private switchLayout(layout: DesktopLayout) {
    const next = this.layouts[layout] || this.defaultBounds(layout);
    this.bounds = this.clamp(next, layout);
    this.layouts[layout] = this.bounds;
    this.host?.place(this.bounds);
    void this.saveBounds();
  }
  private async loadLayouts() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const saved = JSON.parse(
        await readFile(
          path.join(this.directory, "desktop-panel.json"),
          "utf8",
        ),
      );
      this.layouts = parseSavedDesktopBounds(saved);
    } catch {
      /* Position is optional; recover on the primary display. */
    }
  }
  private async create() {
    await this.loadLayouts();
    if (this.stopped || !this.settings.desktopEnabled) return;
    const layout = this.layout();
    this.bounds = this.clamp(
      this.layouts[layout] || this.defaultBounds(layout),
      layout,
    );
    this.layouts[layout] = this.bounds;
    const panel = new BrowserWindow({
      ...this.bounds,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      show: false,
      skipTaskbar: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      hasShadow: false,
      title: "飞历桌面日历",
      icon: path.join(app.getAppPath(), "build/icon.png"),
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: true,
      },
    });
    this.window = panel;
    this.host = new DesktopHost(panel);
    panel.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    panel.webContents.on("will-navigate", (event) => event.preventDefault());
    panel.on("closed", () => {
      this.stopMovement();
      this.window = null;
      this.host = undefined;
      this.changed();
    });
    const devUrl = process.env.FEICALENDAR_DEV_URL;
    if (!app.isPackaged && devUrl === "http://127.0.0.1:5179")
      await panel.loadURL(`${devUrl}/#desktop`);
    else
      await panel.loadFile(path.join(__dirname, "..", "dist", "index.html"), {
        hash: "desktop",
      });
    if (panel.isDestroyed()) return;
    if (this.settings.desktopMode === "embedded") this.host?.attach();
    panel.setAlwaysOnTop(this.settings.desktopMode === "topmost");
    this.host?.place(this.bounds);
    if (!this.hidden) panel.showInactive();
    this.changed();
    this.recovery ||= setInterval(() => {
      if (!this.settings.desktopEnabled || this.stopped) return;
      if (!this.window || this.window.isDestroyed()) {
        void this.apply(this.settings).catch(() => {});
        return;
      }
      if (this.settings.desktopMode === "embedded" && !this.host?.embedded)
        this.host?.attach();
    }, 10_000);
  }
  async show() {
    this.hidden = false;
    await this.apply(this.settings);
    this.window?.showInactive();
    this.changed();
  }
  hide() {
    this.hidden = true;
    this.window?.hide();
    this.changed();
  }
  reset() {
    const layout = this.layout();
    this.bounds = this.defaultBounds(layout);
    this.layouts[layout] = this.bounds;
    this.host?.place(this.bounds);
    void this.saveBounds();
  }
  move(resize = false) {
    this.stopMovement();
    if (!this.window || !this.host || this.settings.desktopLocked) return;
    const origin = screen.getCursorScreenPoint();
    const bounds = this.host.bounds();
    const layout = this.layout();
    this.movement = setInterval(() => {
      if (!this.host) return;
      const cursor = screen.getCursorScreenPoint();
      const dx = cursor.x - origin.x,
        dy = cursor.y - origin.y;
      const next = resize
        ? { ...bounds, width: bounds.width + dx, height: bounds.height + dy }
        : { ...bounds, x: bounds.x + dx, y: bounds.y + dy };
      this.bounds = this.clamp(next, layout);
      this.layouts[layout] = this.bounds;
      this.host.place(this.bounds);
    }, 16);
  }
  stopMovement() {
    clearInterval(this.movement);
    this.movement = undefined;
    void this.saveBounds();
  }
  private async saveBounds() {
    if (this.bounds)
      await writeFile(
        path.join(this.directory, "desktop-panel.json"),
        JSON.stringify(serializeDesktopBounds(this.bounds, this.layouts)),
      ).catch(() => {});
  }
  close() {
    this.stopMovement();
    clearInterval(this.recovery);
    this.recovery = undefined;
    this.window?.destroy();
    this.window = null;
    this.hidden = false;
    this.changed();
  }
  dispose() {
    this.stopped = true;
    this.close();
  }
}
