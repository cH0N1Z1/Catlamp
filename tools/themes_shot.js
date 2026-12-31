/* 五套主题房间正面截图：node tools/themes_shot.js [baseUrl]
 * 用独立临时 profile + 9337 端口，不碰用户的 9333。
 */
"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const BASE = process.argv[2] || "http://127.0.0.1:5181";
const PORT = 9337;
const OUT = path.resolve(__dirname, "..", "shots");
const THEMES = ["rain", "lamp", "stars", "morning", "shelf"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(url) {
    this.url = url; this.seq = 0; this.pending = new Map(); this.handlers = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.url);
    await new Promise((res, rej) => {
      this.ws.addEventListener("open", res, { once: true });
      this.ws.addEventListener("error", () => rej(new Error("CDP socket error")), { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id) {
        const p = this.pending.get(msg.id); if (!p) return;
        this.pending.delete(msg.id);
        msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
        return;
      }
      const list = this.handlers.get(msg.method);
      if (list) for (const fn of [...list]) fn(msg.params || {});
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((res, rej) => {
      this.pending.set(id, { resolve: res, reject: rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  once(method) {
    return new Promise((res) => {
      const fn = (p) => { this.handlers.get(method).splice(this.handlers.get(method).indexOf(fn), 1); res(p); };
      this.on(method, fn);
    });
  }
  close() { try { this.ws.close(); } catch (_) { /* noop */ } }
}

async function waitHttp(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return; } catch (_) { /* retry */ }
    await sleep(100);
  }
  throw new Error("timeout " + url);
}

function findBrowser() {
  const c = [
    process.env.LAMP_BROWSER,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  for (const p of c) if (fs.existsSync(p)) return p;
  throw new Error("找不到浏览器");
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-themes-"));
  const proc = spawn(findBrowser(), [
    "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    "--window-size=1440,1000", "about:blank",
  ], { stdio: "ignore" });
  let cdp = null;
  try {
    await waitHttp(`http://127.0.0.1:${PORT}/json/version`, 8000);
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const page = list.find((t) => t.type === "page");
    cdp = new CDP(page.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    for (const theme of THEMES) {
      const loadP = cdp.once("Page.loadEventFired");
      await cdp.send("Page.navigate", { url: `${BASE}/scene.html?theme=${theme}` });
      await loadP;
      let ready = false;
      for (let i = 0; i < 60; i++) {
        const r = await cdp.send("Runtime.evaluate", {
          expression: "!!(window.__scene && window.__scene.getFurniture && window.__scene.getFurniture())",
          returnByValue: true,
        });
        if (r.result && r.result.value) { ready = true; break; }
        await sleep(120);
      }
      if (!ready) throw new Error("scene not ready: " + theme);
      await cdp.send("Runtime.evaluate", { expression: "window.__scene.setView(38, 58, 1);", returnByValue: true });
      await sleep(450);
      const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(OUT, `scene-${theme}.png`), Buffer.from(shot.data, "base64"));
      const r = await cdp.send("Runtime.evaluate", { expression: "JSON.stringify({furniture: window.__scene.getFurniture(), view: window.__scene.getView()})", returnByValue: true });
      console.log(theme, r.result.value);
    }
  } finally {
    if (cdp) cdp.close();
    try { proc.kill(); } catch (_) { /* noop */ }
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) { /* noop */ }
  }
}

main().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
