/* 特效截图：唱片机音符 + 睡觉 Zzz。node tools/effects_shot.js [baseUrl]
 * 用独立临时 profile + 9337 端口，不碰 9335/9336。
 */
"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const BASE = process.argv[2] || "http://127.0.0.1:5181";
const PORT = 9337;
const OUT = path.resolve(__dirname, "..", "shots");
const ROOT = path.resolve(__dirname, "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeWavTone(seconds, hz, rate) {
  const n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 5000), 44 + i * 2);
  return buf;
}

class CDP {
  constructor(url) { this.url = url; this.seq = 0; this.pending = new Map(); this.handlers = new Map(); }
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

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-effects-"));
  const tone = path.join(ROOT, "public", "__fx_tone.wav");
  fs.writeFileSync(tone, makeWavTone(4, 440, 8000));
  const proc = spawn(findBrowser(), [
    "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
    "--autoplay-policy=no-user-gesture-required",
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    "--window-size=1280,860", "about:blank",
  ], { stdio: "ignore" });
  let cdp = null;
  try {
    await waitHttp(`http://127.0.0.1:${PORT}/json/version`, 8000);
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const page = list.find((t) => t.type === "page");
    cdp = new CDP(page.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
    const loadP = cdp.once("Page.loadEventFired");
    await cdp.send("Page.navigate", { url: BASE + "/?theme=rain" });
    await loadP;
    const evalJs = async (expression) => {
      const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const run = (code) => evalJs("(() => {const $ = id => document.getElementById(id);" + code + "})()");
    const waitUntil = async (expr, label, ms = 12000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await evalJs(expr).catch(() => false)) return;
        await sleep(120);
      }
      throw new Error("timeout: " + label);
    };
    const shot = async (name) => {
      const r = await cdp.send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, "base64"));
      console.log("shot", name);
    };
    await waitUntil("!!(window.__scene && window.__scene.getAnimals && window.__scene.getAnimals())", "scene ready");
    await sleep(500);
    await run(`
      $('people').click();
      $('nickname').value = '特效测试';
      $('host-tab').click();
      $('room-name').value = '特效房';
      $('create').requestSubmit();
    `);
    await waitUntil("document.getElementById('joined').hidden === false", "joined room");
    await run(`$('music-url').value = location.origin + '/__fx_tone.wav'; $('music-form').requestSubmit()`);
    await waitUntil("__scene.getMusic().listLength === 1", "track added");
    await run("document.querySelector('#music-list .music-pick').click()");
    await waitUntil("__scene.getMusic().playing === true", "music playing");
    await waitUntil("__scene.getEffects().spawnedNotes >= 8", "notes spawned", 8000);
    await sleep(350);
    await shot("effects-notes.png");
    await run("$('music-toggle').click()");
    await waitUntil("__scene.getMusic().playing === false", "music paused");
    await evalJs("__scene.focusAnimal('cat', 2.2)");
    await run("document.querySelector('#pet-bar .pet-btn[data-pose=\"sleep\"]').click()");
    await waitUntil("__scene.getEffects().spawnedZzz >= 3 && __scene.getEffects().zzz > 0", "zzz spawned", 8000);
    await sleep(250);
    await shot("effects-zzz.png");
    console.log(JSON.stringify(await evalJs("__scene.getEffects()")));
  } finally {
    if (cdp) cdp.close();
    try { proc.kill(); } catch (_) { /* noop */ }
    try { fs.rmSync(tone, { force: true }); } catch (_) { /* noop */ }
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) { /* noop */ }
  }
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
