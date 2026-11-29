import { ipcRenderer } from "electron";

window.addEventListener("DOMContentLoaded", () => {
  const modes = location.hash.slice(1).split(",");
  const create = modes.includes("create");
  const input = (id: string) => document.getElementById(id) as HTMLInputElement;
  const form = document.querySelector("form")!;
  document.querySelector("h1")!.textContent = create ? "设置便携密码" : "解锁飞历";
  document.getElementById("hint")!.textContent = create
    ? "此密码用于保护云账号凭据。换电脑后，用同一密码打开整个文件夹。日程和备份以普通文件保存在 Data 中。"
    : "输入此文件夹的便携密码，打开日历。";
  const confirm = input("confirm");
  confirm.parentElement!.hidden = !create;
  confirm.required = create;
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
    try { error.textContent = await ipcRenderer.invoke("portable:unlock", input("password").value, migrate.checked, credentials.checked); }
    catch { error.textContent = "打开失败，请重试。"; }
    finally { button.disabled = false; }
  };
});
