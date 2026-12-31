/* 一次性视觉验证：双页进同一房间，让对方猫向右走，截 peer 猫画面。 */
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = 5197;
const CDP_PORT = 9337;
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
const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));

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
    await sleep2(150);
  }
  throw new Error("timeout: " + label);
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-vp-data-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-vp-prof-"));
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], {
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", CATLAMP_DATA: dataDir }, stdio: "ignore",
  });
  const browser = spawn(findBrowser(), [
    "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    "--window-size=1100,800", "about:blank",
  ], { stdio: "ignore" });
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
    await waitFor(host, "!!window.__scene?.getAnimals()", "host scene");
    await evalJs(host, `
      $('people').click();
      $('auth-tab-register').click();
      $('auth-username').value = 'v' + Math.random().toString(36).slice(2, 10);
      $('auth-nickname').value = '房主';
      $('auth-password').value = 'secret123';
      $('auth-form').requestSubmit();
    `);
    await waitFor(host, "document.querySelector('#account-name').textContent === '房主'", "register");
    await evalJs(host, "$('create').requestSubmit()");
    await waitFor(host, "!!JSON.parse(sessionStorage.getItem('lamp.session'))?.roomId", "room");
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

    // 对方向右移动（facingLeft=false → 触发 map=texFlipped 路径）
    let moved = false;
    for (const [gx, gz] of [[-0.5, 2.5], [0.5, 2.5], [-0.2, 1.5], [1.6, 1.8], [-1.0, 3.0]]) {
      moved = await evalJs(guest, `return __scene.moveAnimal('cat', ${gx}, ${gz})`);
      if (moved) break;
    }
    await waitFor(host, "__scene.getPeers().states.length === 1", "peer visible");
    await sleep2(2500);
    const peer = await evalJs(host, "return __scene.getPeers().states[0]");
    console.log("moved:", moved, "peer pos:", JSON.stringify({ x: peer.x, z: peer.z }));
    const pt = await evalJs(host, "return __scene.peerScreenPoint(__scene.getPeers().states[0].pid)");
    await host.send("Page.bringToFront");
    await sleep(400);
    const shot = await host.send("Page.captureScreenshot", { format: "png", clip: { x: Math.max(0, pt.x - 150), y: Math.max(0, pt.y - 170), width: 300, height: 220, scale: 1 } });
    fs.writeFileSync(path.join(__dirname, "..", "shots", "peer-faces-check.png"), Buffer.from(shot.data, "base64"));
    console.log("saved shots/peer-faces-check.png");
  } finally {
    browser.kill(); server.kill(); await sleep(300);
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
