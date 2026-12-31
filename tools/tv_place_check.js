/* 一次性验证：布置模式里把电视拖到南墙，保存后位置生效。 */
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = 5195;
const CDP_PORT = 9341;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
  for (const p of [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ]) if (fs.existsSync(p)) return p;
  throw new Error("no browser");
}
class CDP {
  constructor(u) { this.wsUrl = u; this.seq = 0; this.pending = new Map(); }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener("open", res, { once: true });
      this.ws.addEventListener("error", () => rej(new Error("ws")), { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}
async function evalJs(cdp, code) {
  const r = await cdp.send("Runtime.evaluate", {
    expression: "(() => {const $ = id => document.getElementById(id);" + code + "})()",
    returnByValue: true, awaitPromise: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "page error");
  return r.result.value;
}
async function navigate(cdp, url) {
  await new Promise((resolve) => {
    const mh = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === "Page.loadEventFired") { cdp.ws.removeEventListener("message", mh); resolve(); }
    };
    cdp.ws.addEventListener("message", mh);
    cdp.send("Page.navigate", { url });
    setTimeout(resolve, 15000);
  });
}
async function waitFor(cdp, expr, label, tries = 80) {
  for (let i = 0; i < tries; i++) {
    if (await evalJs(cdp, "return " + expr)) return;
    await sleep(150);
  }
  throw new Error("timeout: " + label);
}
async function drag(cdp, from, to) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 5; i++) {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from.x + (to.x - from.x) * i / 5, y: from.y + (to.y - from.y) * i / 5, button: "left", buttons: 1 });
    await sleep(40);
  }
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1 });
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-tvp-data-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-tvp-prof-"));
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], {
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", CATLAMP_DATA: dataDir }, stdio: "ignore",
  });
  const browser = spawn(findBrowser(), [
    "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    "--window-size=1150,640", "about:blank",
  ], { stdio: "ignore" });
  let pass = 0;
  const check = (name, ok, extra = "") => {
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
    if (!ok) throw new Error("check failed: " + name);
    pass++;
  };
  try {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) { try { if ((await fetch(`${BASE}/api/version`)).ok) break; } catch (_) {} await sleep(100); }
    while (Date.now() < deadline) { try { if ((await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).ok) break; } catch (_) {} await sleep(100); }
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    const host = new CDP(list.find((t) => t.type === "page").webSocketDebuggerUrl);
    await host.connect();
    await host.send("Page.enable");
    await host.send("Runtime.enable");
    await navigate(host, BASE);
    await waitFor(host, "!!window.__scene?.getAnimals()", "scene");
    await evalJs(host, `
      $('people').click();
      $('auth-tab-register').click();
      $('auth-username').value = 'p' + Math.random().toString(36).slice(2, 10);
      $('auth-nickname').value = '布置者';
      $('auth-password').value = 'secret123';
      $('auth-form').requestSubmit();
    `);
    await waitFor(host, "document.querySelector('#account-name').textContent === '布置者'", "register");
    await evalJs(host, "$('create').requestSubmit()");
    await waitFor(host, "!!JSON.parse(sessionStorage.getItem('lamp.session'))?.roomId", "room");

    const tv0 = await evalJs(host, "return __scene.getFurniture().items.find(t=>t.id==='tv')");
    check("默认电视在北墙", tv0 && Math.abs(tv0.z + 4.93) < 0.01, JSON.stringify({ x: tv0.x, z: tv0.z, ry: tv0.ry }));

    // 访客加入,用于验证布置实时同步
    const roomId = await evalJs(host, "return JSON.parse(sessionStorage.getItem('lamp.session')).roomId");
    const p2 = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" })).json();
    const guest = new CDP(p2.webSocketDebuggerUrl);
    await guest.connect();
    await guest.send("Page.enable");
    await guest.send("Runtime.enable");
    await navigate(guest, BASE);
    await waitFor(guest, "!!window.__scene?.getAnimals()", "guest scene");
    await sleep(600);
    await evalJs(guest, "localStorage.removeItem('catlamp.token')");
    await navigate(guest, BASE);
    await waitFor(guest, "!!window.__scene?.getAnimals()", "guest reload");
    await evalJs(guest, "$('people').click()");
    await waitFor(guest, `!!document.querySelector('[data-room="${roomId}"] button')`, "room listed");
    await evalJs(guest, `document.querySelector('[data-room="${roomId}"] button').click()`);
    await waitFor(guest, "__scene.getAnimals().states.length === 1", "guest joined");

    // 打开布置模式，把电视拖到南墙
    const deco = await evalJs(host, "const d=document.getElementById('decorate'); d.click(); return ({hidden: d.hidden, cls: d.className, editorHidden: document.getElementById('editor').hidden})");
    console.log("decorate:", JSON.stringify(deco));
    await waitFor(host, "!document.getElementById('editor').hidden", "editor open");
    const from = await evalJs(host, "return __scene.furnitureScreenPoint('tv', [0, 4.1, 0.032])");
    // 南墙地面在屏幕下方偏前
    const to = await evalJs(host, "return __scene.screenPoint ? {x: window.innerWidth/2, y: window.innerHeight*0.86} : null");
    await drag(host, from, to);
    await sleep(300);
    const tv1 = await evalJs(host, "return JSON.parse(JSON.stringify(__scene.getFurniture().items.find(t=>t.id==='tv')))");
    const onWall = (Math.abs(tv1.z - 4.93) < 0.01 && Math.abs(tv1.ry - Math.PI) < 0.01)
      || (Math.abs(tv1.z + 4.93) < 0.01 && tv1.ry === 0)
      || (Math.abs(tv1.x + 5.93) < 0.01 && Math.abs(tv1.ry - Math.PI / 2) < 0.01)
      || (Math.abs(tv1.x - 5.93) < 0.01 && Math.abs(tv1.ry + Math.PI / 2) < 0.01);
    check("拖动后电视吸附到墙面", onWall, JSON.stringify({ x: tv1.x, z: tv1.z, ry: tv1.ry }));

    await evalJs(host, "$('save').click()");
    await waitFor(host, "document.getElementById('editor').hidden", "editor saved");
    const tv2 = await evalJs(host, "return __scene.getFurniture().items.find(t=>t.id==='tv')");
    check("保存后电视仍在贴墙位置", onWallPos(tv2), JSON.stringify({ x: tv2.x, z: tv2.z }));
    const plan = await evalJs(host, "return JSON.parse(localStorage.getItem('lamp.plan.v1.' + __scene.getView().theme)).pieces.find(p=>p.id==='tv')");
    check("布置清单里记录了电视", plan && onWallPos(plan), JSON.stringify(plan));

    // 访客收到广播,布局实时更新
    await waitFor(guest, `((t)=>(Math.abs(t.z - 4.93) < 0.01 && Math.abs(t.ry - Math.PI) < 0.01) || (Math.abs(t.z + 4.93) < 0.01 && t.ry === 0) || (Math.abs(t.x + 5.93) < 0.01 && Math.abs(t.ry - Math.PI / 2) < 0.01) || (Math.abs(t.x - 5.93) < 0.01 && Math.abs(t.ry + Math.PI / 2) < 0.01))(__scene.getFurniture().items.find(t=>t.id==='tv'))`, "guest layout updated", 60);
    const gt = await evalJs(guest, "return __scene.getFurniture().items.find(t=>t.id==='tv')");
    check("访客实时收到新电视位置", JSON.stringify({ x: gt.x, z: gt.z, ry: gt.ry }) === JSON.stringify({ x: tv2.x, z: tv2.z, ry: tv2.ry }), JSON.stringify({ x: gt.x, z: gt.z, ry: gt.ry }));
    function onWallPos(t) {
      return (Math.abs(t.z - 4.93) < 0.01 && Math.abs(t.ry - Math.PI) < 0.01)
        || (Math.abs(t.z + 4.93) < 0.01 && t.ry === 0)
        || (Math.abs(t.x + 5.93) < 0.01 && Math.abs(t.ry - Math.PI / 2) < 0.01)
        || (Math.abs(t.x - 5.93) < 0.01 && Math.abs(t.ry + Math.PI / 2) < 0.01);
    }
    console.log(`\nALL PASS (${pass} checks)`);
  } finally {
    browser.kill(); server.kill(); await sleep(300);
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
