import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, cp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PortableVault } from "../electron/portable-vault";
import { PortableFeishu } from "../electron/portable-feishu";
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
