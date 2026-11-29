import { setTimeout as delay } from "node:timers/promises";
import type { FeishuLogin, PortableVault } from "./portable-vault";

const accounts = "https://accounts.feishu.cn";
export const calendarScope = "calendar:calendar:read calendar:calendar.event:read calendar:calendar.event:create calendar:calendar.event:update calendar:calendar.event:delete offline_access";

// Use the service's device grant for the portable profile. The CLI accepts the
// resulting bearer token through its documented environment credential provider.
export class PortableFeishu {
  private challenge?: { code: string; expires: number; interval: number; login: FeishuLogin };
  private refreshing?: Promise<FeishuLogin>;
  constructor(private vault: PortableVault, private request: typeof fetch = fetch) {}

  async configure(appId: string, appSecret: string) {
    this.challenge = undefined;
    await this.vault.setFeishu({appId, appSecret});
  }
  private async post(route: string, body: URLSearchParams | Record<string, string>, basic?: string) {
    const response = await this.request(accounts + route, {
      method: "POST", body: body instanceof URLSearchParams ? body : JSON.stringify(body),
      redirect: "error", signal: AbortSignal.timeout(20_000),
      headers: basic ? {Authorization: "Basic " + basic} : body instanceof URLSearchParams ? {} : {"Content-Type": "application/json"},
    });
    const result = await response.json();
    if (!response.ok && !result.error) throw new Error("飞书授权服务返回 HTTP " + response.status);
    return result;
  }
  async start() {
    const login = this.vault.feishu();
    if (!login) throw new Error("请先配置此便携文件夹的飞书应用。");
    const data = await this.post("/oauth/v1/device_authorization", new URLSearchParams({
      client_id: login.appId, scope: calendarScope,
    }), Buffer.from(login.appId + ":" + login.appSecret).toString("base64"));
    const url = data.verification_uri_complete || data.verification_uri;
    if (typeof url !== "string" || new URL(url).protocol !== "https:" || typeof data.device_code !== "string")
      throw new Error("飞书未接受设备授权申请，请核对应用和服务商策略。");
    this.challenge = {code: data.device_code, login, expires: Date.now() + Math.min(900, Number(data.expires_in) || 240)*1000,
      interval: Math.max(1, Number(data.interval) || 5)};
    return {url, deviceCode: data.device_code};
  }
  private async storeToken(login: FeishuLogin, data: Record<string, unknown>, refresh: boolean) {
    if (typeof data.access_token !== "string" || !data.access_token ||
        (data.token_type && String(data.token_type).toLowerCase() !== "bearer"))
      throw new Error("飞书未发放可携带的登录凭据。请检查组织的设备授权策略。");
    const next = {...login, accessToken: data.access_token,
      refreshToken: typeof data.refresh_token === "string" && data.refresh_token || (refresh ? login.refreshToken : undefined),
      expiresAt: Date.now() + (Number(data.expires_in) || 7200)*1000};
    await this.vault.setFeishu(next, login);
    return next;
  }
  async finish(code: string) {
    const pending = this.challenge;
    if (!pending || pending.code !== code) throw new Error("授权请求已失效，请重新扫码。");
    let interval = pending.interval;
    while (pending === this.challenge && Date.now() < pending.expires) {
      const login = pending.login;
      const data = await this.post("/oauth/v3/token", new URLSearchParams({client_id: login.appId,
        client_secret: login.appSecret, grant_type: "urn:ietf:params:oauth:grant-type:device_code", device_code: code}));
      if (pending !== this.challenge) throw new Error("授权请求已变更。");
      if (data.access_token) {
        await this.storeToken(login, data, false);
        this.challenge = undefined;
        return;
      }
      if (data.error !== "authorization_pending" && data.error !== "slow_down")
        throw new Error("飞书未批准授权，请重新扫码或检查组织策略。");
      if (data.error === "slow_down") interval += 5;
      await delay(Math.min(interval * 1000, Math.max(0, pending.expires - Date.now())));
    }
    throw new Error("飞书授权码已过期，请重新扫码。");
  }
  private async active() {
    const login = this.vault.feishu();
    if (!login?.accessToken) throw new Error("请先在此便携文件夹中授权飞书。");
    if ((login.expiresAt || 0) > Date.now() + 60_000) return login;
    if (!login.refreshToken) throw new Error("飞书授权已过期，请重新扫码。");
    if (!this.refreshing) this.refreshing = this.post("/oauth/v3/token", {
      grant_type: "refresh_token", client_id: login.appId, client_secret: login.appSecret, refresh_token: login.refreshToken,
    }).then(data => this.storeToken(login, data, true)).finally(() => { this.refreshing = undefined; });
    return this.refreshing;
  }
  async environment() {
    const login = await this.active();
    return {LARKSUITE_CLI_APP_ID: login.appId, LARKSUITE_CLI_BRAND: "feishu", LARKSUITE_CLI_USER_ACCESS_TOKEN: login.accessToken!};
  }
  async status() {
    try { await this.active(); return { portable: true, available: true, message: "已连接飞书账号" }; }
    catch (error) { return { portable: true, available: false, message: (error as Error).message }; }
  }
}
