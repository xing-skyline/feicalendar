import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, cp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PortableVault } from "../electron/portable-vault";
import { PortableFeishu } from "../electron/portable-feishu";
import { DeviceUnlockStore, dpapiAvailable } from "../electron/device-unlock";
import type { Connection } from "../src/shared/types";

test("copied vault verifies the password and GCM tag and retains concurrent cloud credentials", async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "fei-vault-"));
  t.after(() => rm(temp, {recursive: true, force: true}));
  const one = path.join(temp, "初始"), two = path.join(temp, "另一个 路径");
  await mkdir(one);
  const vault = await PortableVault.create(one, "mock-passphrase");
  const connection = { id: "a", kind: "google", oauth: {refreshToken: "mock-google-refresh"}, password: "mock-cloud-password" } as Connection;
  await Promise.all([vault.write(connection), vault.setFeishu({appId: "cli_example", appSecret: "mock-app-secret"})]);
  vault.close();
  await cp(one, two, {recursive: true});
  const file = path.join(two, "portable-vault.json"), bytes = await readFile(file, "utf8");
  for (const sensitive of ["mock-passphrase","mock-cloud-password","mock-google-refresh","mock-app-secret"])
    assert.ok(!bytes.includes(sensitive));
  await assert.rejects(PortableVault.open(two, "wrong-password"), /密码不正确/);
  assert.equal(await readFile(file, "utf8"), bytes);
  const moved = await PortableVault.open(two, "mock-passphrase");
  assert.deepEqual(await moved.read("a"), connection);
  assert.equal(moved.feishu()?.appSecret, "mock-app-secret");
  moved.close();
  const box = JSON.parse(bytes);
  box.tag = Buffer.alloc(16).toString("base64");
  await writeFile(file, JSON.stringify(box));
  await assert.rejects(PortableVault.open(two, "mock-passphrase"), /凭据库/);
});

test("portable Feishu device grant and refresh retain a rotated token without the Windows keyring", async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "fei-grant-"));
  t.after(() => rm(temp, {recursive: true, force: true}));
  const vault = await PortableVault.create(temp, "mock-passphrase");
  let refreshes = 0;
  const auth = new PortableFeishu(vault, async (url, init) => {
    const body = init?.body instanceof URLSearchParams ? Object.fromEntries(init.body) : JSON.parse(String(init?.body));
    if (String(url).endsWith("device_authorization")) {
      assert.ok(body.scope.includes("offline_access"));
      return Response.json({device_code:"synthetic-device",verification_uri:"https://accounts.feishu.cn/authorize"});
    }
    if (body.grant_type === "refresh_token") {
      assert.equal(body.refresh_token, "mock-refresh");
      refreshes++;
      return Response.json({access_token:"mock-new-access", refresh_token:"mock-rotated", token_type:"Bearer", expires_in:7200});
    }
    assert.equal(body.device_code, "synthetic-device");
    return Response.json({access_token:"mock-access",refresh_token:"mock-refresh",token_type:"Bearer",expires_in:1});
  });
  await auth.configure("cli_demo", "mock-app-secret");
  const start = await auth.start();
  await auth.finish(start.deviceCode);
  const tokens = await Promise.all([auth.environment(), auth.environment()]);
  assert.equal(refreshes, 1);
  assert.equal(tokens[0].LARKSUITE_CLI_USER_ACCESS_TOKEN, "mock-new-access");
  assert.equal(vault.feishu()?.refreshToken, "mock-rotated");
  vault.close();
});

test("device unlock store remembers current device key without plaintext password and isolates devices", async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "fei-device-unlock-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const profile = path.join(temp, "Profile");
  const runtime = path.join(temp, "Runtime");
  await mkdir(profile);
  const created = await PortableVault.create(profile, "mock-passphrase");
  await created.setFeishu({ appId: "cli_demo", appSecret: "mock-app-secret" });
  const material = created.exportUnlockMaterial();
  created.close();

  const salt = await PortableVault.readSalt(profile);
  assert.equal(salt, material.salt);

  const unlockedByKey = await PortableVault.openWithKey(profile, material.key);
  assert.equal(unlockedByKey.feishu()?.appSecret, "mock-app-secret");
  unlockedByKey.close();

  const badKey = Buffer.alloc(32, 7);
  await assert.rejects(PortableVault.openWithKey(profile, badKey), /密码不正确/);

  if (!dpapiAvailable()) return;
  const pcA = new DeviceUnlockStore(runtime, "device-a");
  const pcB = new DeviceUnlockStore(runtime, "device-b");
  assert.equal(await pcA.saveKey(material.salt, material.key), true);
  assert.equal(await pcB.saveKey(material.salt, material.key), true);

  const raw = await readFile(path.join(runtime, "device-unlock.json"), "utf8");
  assert.ok(!raw.includes("mock-passphrase"));
  assert.ok(!raw.includes(material.key.toString("base64")));

  // Wrong salt is rejected.
  assert.equal(await pcA.loadKey("wrong-salt"), null);

  // Device A recovers key and unlocks vault.
  const recovered = await pcA.loadKey(salt);
  assert.ok(recovered);
  assert.ok(recovered.equals(material.key));
  const reopened = await PortableVault.openWithKey(profile, recovered);
  assert.equal(reopened.feishu()?.appId, "cli_demo");
  reopened.close();

  // Forgetting Device A leaves Device B intact.
  await pcA.forgetCurrent();
  assert.equal(await pcA.loadKey(salt), null);
  const stillB = await pcB.loadKey(salt);
  assert.ok(stillB && stillB.equals(material.key));
  material.key.fill(0);
});
