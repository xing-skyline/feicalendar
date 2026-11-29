import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scrypt } from "node:crypto";
import { readFile, writeFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import type { Connection } from "../src/shared/types";

export interface FeishuLogin {
  appId: string;
  appSecret: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
}
interface Secrets {
  connections: Record<string, Connection>;
  feishu?: FeishuLogin;
}
const format = "feicalendar-portable-v1";
const filename = "portable-vault.json";

function derive(password: string, salt: Buffer): Promise<Buffer> {
  if (password.length < 8 || password.length > 1024)
    throw new Error("便携密码需要 8–1024 个字符。");
  return new Promise((resolve, reject) => scrypt(password, salt, 32,
    { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 },
    (err, key) => err ? reject(err) : resolve(key)));
}

export class PortableVault {
  private writes: Promise<void> = Promise.resolve();
  private constructor(private directory: string, private key: Buffer, private salt: Buffer, private secrets: Secrets) {}

  static async create(directory: string, password: string, connections: Record<string, Connection> = {}) {
    const salt = randomBytes(16);
    const vault = new PortableVault(directory, await derive(password, salt), salt, { connections });
    try {
      await writeFile(path.join(directory, filename), vault.encode(vault.secrets), { flag: "wx", mode: 0o600 });
      return vault;
    } catch (err) { vault.close(); throw err; }
  }
  static async readSalt(directory: string): Promise<string> {
    const box = JSON.parse(await readFile(path.join(directory, filename), "utf8"));
    if (box.format !== format || typeof box.salt !== "string" || Buffer.from(box.salt, "base64").length !== 16)
      throw new Error("便携凭据库格式无效，请从完整备份恢复 Data。");
    return box.salt;
  }
  static async openWithKey(directory: string, key: Buffer) {
    if (key.length !== 32) throw new Error("便携密码不正确，或凭据库已损坏。");
    const box = JSON.parse(await readFile(path.join(directory, filename), "utf8"));
    if (box.format !== format || typeof box.salt !== "string" || Buffer.from(box.salt, "base64").length !== 16)
      throw new Error("便携凭据库格式无效，请从完整备份恢复 Data。");
    const salt = Buffer.from(box.salt, "base64");
    const copy = Buffer.from(key);
    try {
      const decipher = createDecipheriv("aes-256-gcm", copy, Buffer.from(box.iv, "base64"), {authTagLength: 16});
      decipher.setAAD(Buffer.from(format));
      decipher.setAuthTag(Buffer.from(box.tag, "base64"));
      const secrets = JSON.parse(Buffer.concat([decipher.update(Buffer.from(box.data, "base64")), decipher.final()]).toString("utf8"));
      if (!secrets.connections || Array.isArray(secrets.connections) || typeof secrets.connections !== "object") throw new Error();
      return new PortableVault(directory, copy, salt, secrets);
    } catch {
      copy.fill(0);
      throw new Error("便携密码不正确，或凭据库已损坏。");
    }
  }
  static async open(directory: string, password: string) {
    const box = JSON.parse(await readFile(path.join(directory, filename), "utf8"));
    if (box.format !== format || typeof box.salt !== "string" || Buffer.from(box.salt, "base64").length !== 16)
      throw new Error("便携凭据库格式无效，请从完整备份恢复 Data。");
    const salt = Buffer.from(box.salt, "base64");
    const key = await derive(password, salt);
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(box.iv, "base64"), {authTagLength: 16});
      decipher.setAAD(Buffer.from(format));
      decipher.setAuthTag(Buffer.from(box.tag, "base64"));
      const secrets = JSON.parse(Buffer.concat([decipher.update(Buffer.from(box.data, "base64")), decipher.final()]).toString("utf8"));
      if (!secrets.connections || Array.isArray(secrets.connections) || typeof secrets.connections !== "object") throw new Error();
      return new PortableVault(directory, key, salt, secrets);
    } catch {
      key.fill(0);
      throw new Error("便携密码不正确，或凭据库已损坏。");
    }
  }
  exportUnlockMaterial() {
    return { salt: this.salt.toString("base64"), key: Buffer.from(this.key) };
  }
  private encode(value: Secrets) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    cipher.setAAD(Buffer.from(format));
    const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
    return JSON.stringify({format, salt: this.salt.toString("base64"), iv: iv.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64")});
  }
  private change(edit: (next: Secrets) => void) {
    const write = this.writes.then(async () => {
      const next = structuredClone(this.secrets);
      edit(next);
      const temp = path.join(this.directory, filename + "." + randomUUID() + ".tmp");
      try {
        await writeFile(temp, this.encode(next), { flag: "wx", mode: 0o600 });
        await rename(temp, path.join(this.directory, filename));
        this.secrets = next;
      } finally { await rm(temp, {force: true}); }
    });
    this.writes = write.catch(() => {});
    return write;
  }
  async read(id: string) { return structuredClone(this.secrets.connections[id]); }
  write(connection: Connection) { return this.change(next => { next.connections[connection.id] = structuredClone(connection); }); }
  remove(id: string) { return this.change(next => { delete next.connections[id]; }); }
  feishu() { return structuredClone(this.secrets.feishu); }
  setFeishu(login: FeishuLogin, expected?: FeishuLogin) {
    return this.change(next => {
      if (expected && (next.feishu?.appId !== expected.appId || next.feishu?.appSecret !== expected.appSecret ||
        next.feishu?.refreshToken !== expected.refreshToken)) throw new Error("飞书应用配置已变更，请重试。");
      next.feishu = structuredClone(login);
    });
  }
  close() { this.key.fill(0); this.secrets = {connections: {}}; }
}
