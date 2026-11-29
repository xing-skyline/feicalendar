import { ipcRenderer } from "electron";

window.addEventListener("DOMContentLoaded", () => {
  const modes = location.hash.slice(1).split(",");
  const create = modes.includes("create");
  const input = (id: string) => document.getElementById(id) as HTMLInputElement;
  const form = document.querySelector("form")!;
  document.querySelector("h1")!.textContent = create ? "设置便携密码" : "解锁飞历";
  document.getElementById("hint")!.textContent = create
    ? "此密码用于保护云账号凭据。新电脑首次打开需输入一次密码，勾选记住后本机下次将自动解锁。"
    : "首次在此电脑打开需输入便携密码；勾选“本机记住解锁状态”后，之后打开无需重复解锁。";
  const confirm = input("confirm");
  confirm.parentElement!.hidden = !create;
  confirm.required = create;
  const remember = input("remember");
  const migrate = input("migrate"), credentials = input("credentials");
  migrate.parentElement!.hidden = !modes.includes("import");
  credentials.parentElement!.hidden = !modes.includes("secrets");
  migrate.checked = modes.includes("import");
  credentials.checked = modes.includes("secrets");
  migrate.onchange = () => { credentials.disabled = !migrate.checked; };
  const button = document.querySelector("button")!;
  button.textContent = create ? "创建并打开" : "解锁";
  input("password").focus();
  form.onsubmit = async event => {
    event.preventDefault();
    const error = document.getElementById("error")!;
    if (create && confirm.value !== input("password").value) { error.textContent = "两次输入的密码不一致。"; return; }
    button.disabled = true;
    error.textContent = "";
    try { error.textContent = await ipcRenderer.invoke("portable:unlock", input("password").value, migrate.checked, credentials.checked, remember.checked); }
    catch { error.textContent = "打开失败，请重试。"; }
    finally { button.disabled = false; }
  };
});
