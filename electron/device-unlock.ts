import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import koffi from "koffi";

const CRYPTPROTECT_UI_FORBIDDEN = 0x1;
const STORE_VERSION = 1;
const FILENAME = "device-unlock.json";
const ENTROPY_PREFIX = "feicalendar-device-unlock-v1";

interface DeviceUnlockEntry {
  salt: string;
  blob: string;
}

interface DeviceUnlockFile {
  version: 1;
  devices: Record<string, DeviceUnlockEntry>;
}

let dpapi:
  | {
      protect: (
        dataIn: { cbData: number; pbData: Buffer },
        descr: string,
        entropy: { cbData: number; pbData: Buffer },
        reserved: null,
        prompt: null,
        flags: number,
        dataOut: Record<string, unknown>,
      ) => number;
      unprotect: (
        dataIn: { cbData: number; pbData: Buffer },
        descrOut: null,
        entropy: { cbData: number; pbData: Buffer },
        reserved: null,
        prompt: null,
        flags: number,
        dataOut: Record<string, unknown>,
      ) => number;
      localFree: (mem: unknown) => unknown;
    }
  | null
  | undefined;

function loadDpapi() {
  if (dpapi !== undefined) return dpapi;
  if (process.platform !== "win32") {
    dpapi = null;
    return dpapi;
  }
  try {
    const crypt32 = koffi.load("crypt32.dll");
    const kernel32 = koffi.load("kernel32.dll");
    koffi.struct("FeiDpapiBlob", {
      cbData: "uint32",
      pbData: "void *",
    });
    dpapi = {
      protect: crypt32.func(
        "int __stdcall CryptProtectData(FeiDpapiBlob *pDataIn, str16 szDataDescr, FeiDpapiBlob *pOptionalEntropy, void *pvReserved, void *pPromptStruct, uint32 dwFlags, _Out_ FeiDpapiBlob *pDataOut)",
      ),
      unprotect: crypt32.func(
        "int __stdcall CryptUnprotectData(FeiDpapiBlob *pDataIn, void *ppszDataDescr, FeiDpapiBlob *pOptionalEntropy, void *pvReserved, void *pPromptStruct, uint32 dwFlags, _Out_ FeiDpapiBlob *pDataOut)",
      ),
      localFree: kernel32.func("void * __stdcall LocalFree(void *hMem)"),
    };
  } catch {
    dpapi = null;
  }
  return dpapi;
}

export function currentDeviceId(): string {
  const host = os.hostname();
  let user = "";
  try {
    user = os.userInfo().username;
  } catch {
    user = process.env.USERNAME || process.env.USER || "";
  }
  return createHash("sha256")
    .update(`${host}\0${user}`)
    .digest("hex")
    .slice(0, 24);
}

function entropyFor(salt: string, deviceId: string): Buffer {
  return Buffer.from(`${ENTROPY_PREFIX}:${salt}:${deviceId}`, "utf8");
}

export function dpapiAvailable(): boolean {
  return loadDpapi() !== null;
}

export function protectForCurrentUser(
  plain: Buffer,
  entropy: Buffer,
): Buffer | null {
  const api = loadDpapi();
  if (!api) return null;
  const out: { cbData?: number; pbData?: unknown } = {};
  const ok = api.protect(
    { cbData: plain.length, pbData: plain },
    "FeiCalendar Portable",
    { cbData: entropy.length, pbData: entropy },
    null,
    null,
    CRYPTPROTECT_UI_FORBIDDEN,
    out,
  );
  if (!ok || !out.pbData || !out.cbData) return null;
  try {
    return Buffer.from(koffi.decode(out.pbData, "uint8", out.cbData));
  } finally {
    api.localFree(out.pbData);
  }
}

export function unprotectForCurrentUser(
  cipher: Buffer,
  entropy: Buffer,
): Buffer | null {
  const api = loadDpapi();
  if (!api) return null;
  const out: { cbData?: number; pbData?: unknown } = {};
  const ok = api.unprotect(
    { cbData: cipher.length, pbData: cipher },
    null,
    { cbData: entropy.length, pbData: entropy },
    null,
    null,
    CRYPTPROTECT_UI_FORBIDDEN,
    out,
  );
  if (!ok || !out.pbData || !out.cbData) return null;
  try {
    return Buffer.from(koffi.decode(out.pbData, "uint8", out.cbData));
  } finally {
    api.localFree(out.pbData);
  }
}

export class DeviceUnlockStore {
  private readonly file: string;
  constructor(
    private readonly directory: string,
    private readonly deviceId: string = currentDeviceId(),
  ) {
    this.file = path.join(directory, FILENAME);
  }

  private async readAll(): Promise<DeviceUnlockFile> {
    try {
      const parsed = JSON.parse(await readFile(this.file, "utf8")) as Partial<DeviceUnlockFile>;
      if (
        parsed?.version === STORE_VERSION &&
        parsed.devices &&
        typeof parsed.devices === "object" &&
        !Array.isArray(parsed.devices)
      ) {
        return { version: STORE_VERSION, devices: { ...parsed.devices } };
      }
    } catch {
      /* Missing or unreadable cache simply falls back to password prompt. */
    }
    return { version: STORE_VERSION, devices: {} };
  }

  private async writeAll(data: DeviceUnlockFile): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    if (Object.keys(data.devices).length === 0) {
      await rm(this.file, { force: true }).catch(() => {});
      return;
    }
    const temp = `${this.file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, JSON.stringify(data, null, 2), {
        flag: "wx",
        mode: 0o600,
      });
      await rename(temp, this.file);
    } finally {
      await rm(temp, { force: true }).catch(() => {});
    }
  }

  async loadKey(expectedSalt: string): Promise<Buffer | null> {
    if (!expectedSalt || !dpapiAvailable()) return null;
    const data = await this.readAll();
    const entry = data.devices[this.deviceId];
    if (
      !entry ||
      typeof entry.salt !== "string" ||
      typeof entry.blob !== "string" ||
      entry.salt !== expectedSalt
    ) {
      return null;
    }
    const cipher = Buffer.from(entry.blob, "base64");
    if (!cipher.length) return null;
    const plain = unprotectForCurrentUser(
      cipher,
      entropyFor(expectedSalt, this.deviceId),
    );
    if (!plain) return null;
    if (plain.length !== 32) {
      plain.fill(0);
      return null;
    }
    return plain;
  }

  async saveKey(salt: string, key: Buffer): Promise<boolean> {
    if (!salt || key.length !== 32 || !dpapiAvailable()) return false;
    const cipher = protectForCurrentUser(
      key,
      entropyFor(salt, this.deviceId),
    );
    if (!cipher) return false;
    const data = await this.readAll();
    data.devices[this.deviceId] = {
      salt,
      blob: cipher.toString("base64"),
    };
    await this.writeAll(data);
    return true;
  }

  async forgetCurrent(): Promise<void> {
    const data = await this.readAll();
    if (!(this.deviceId in data.devices)) return;
    delete data.devices[this.deviceId];
    await this.writeAll(data);
  }
}
