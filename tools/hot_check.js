/* 热更新不断线检查：真实模拟一次部署（前端文件变化 + 优雅重启服务），
 * 验证已经在线上的页面会自动重连、静默刷新，并回到原房间、原座位、原猫位置，
 * 聊天记录和专注计时都保留。
 * 用法：node tools/hot_check.js
 * 自带临时数据目录和独立端口（服务 5202 / 调试 9336），不碰 5181 和 9335。
 */
"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const PORT = 5202;
const CDP_PORT = 9336;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = "hot-check-token";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
  const candidates = [
    process.env.LAMP_BROWSER,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  for (const p of candidates) if (fs.existsSync(p)) return p;
  throw new Error("找不到 Edge/Chrome；可设 LAMP_BROWSER 指向浏览器 exe");
}

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.seq = 0;
    this.pending = new Map();
    this.handlers = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", () => reject(new Error("CDP websocket error")), { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${msg.error.message || "CDP error"} ${msg.error.data || ""}`));
        else p.resolve(msg.result);
        return;
      }
      const list = this.handlers.get(msg.method);
      if (list) for (const fn of [...list]) fn(msg.params || {});
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  close() {
    try { this.ws.close(); } catch (_) { /* noop */ }
  }
}

async function waitHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch (_) { /* retry */ }
    await sleep(100);
  }
  throw new Error("timeout waiting " + url);
}

function attachConsole(cdp, errors) {
  cdp.on("Runtime.exceptionThrown", (p) => {
    const t = p.exceptionDetails || {};
    errors.push(`exception: ${(t.exception && t.exception.description) || t.text || "unknown"}`);
  });
  cdp.on("Runtime.consoleAPICalled", (p) => {
    if (p.type === "error") errors.push(`console.error: ${p.args.map((a) => a.value || a.description || "").join(" ")}`);
  });
  cdp.on("Log.entryAdded", (p) => {
    if (!p.entry || p.entry.level !== "error") return;
    // A background presence heartbeat (/api/act) can land in the ~1s window
    // while the old process is down; it is caught and retried, so the network
    // log entry is expected noise during the simulated deploy.
    if (/ERR_CONNECTION_REFUSED/.test(p.entry.text) && /\/api\/act$/.test(p.entry.url || "")) return;
    errors.push(`log: ${p.entry.text}`);
  });
}

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "catlamp-hot-data-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "catlamp-hot-browser-"));
  const probeFile = path.join(ROOT, "public", "__hot_probe.txt");
  let child = null;
  let browser = null;
  let cdp = null;
  const errors = [];
  let failed = false;
  const results = [];
  const check = (name, ok, detail = "") => {
    results.push({ name, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
    if (!ok) throw new Error(`check failed: ${name}`);
  };
  const spawnServer = () => {
    child = spawn(process.execPath, [path.join(ROOT, "server", "server.js")], {
      env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", CATLAMP_DATA: dataDir, CATLAMP_ADMIN_TOKEN: ADMIN },
      stdio: ["ignore", "inherit", "inherit"],
    });
  };

  try {
    spawnServer();
    await waitHttp(`${BASE}/healthz`, 8000);

    browser = spawn(findBrowser(), [
      "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
      "--disable-extensions", "--disable-background-networking", "--disable-sync",
      "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
      "--autoplay-policy=no-user-gesture-required",
      `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
      "--window-size=1280,900", "about:blank",
    ], { stdio: "ignore" });
    await waitHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 8000);
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    const page = list.find((t) => t.type === "page");
    cdp = new CDP(page.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    attachConsole(cdp, errors);

    const evalJs = async (expression) => {
      const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) {
        throw new Error(`eval failed: ${r.exceptionDetails.text} ${r.exceptionDetails.exception && r.exceptionDetails.exception.description}`);
      }
      return r.result.value;
    };
    const run = (code) => evalJs("(() => {const $ = id => document.getElementById(id);" + code + "})()");
    const waitUntil = async (expression, label, timeoutMs = 15000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        try { if (await evalJs(expression)) return; } catch (_) { /* page reloading */ }
        await sleep(100);
      }
      throw new Error("timeout waiting: " + label);
    };

    // 1) enter a room, talk, and move the cat away from its spawn point
    const loaded = new Promise((resolve) => cdp.on("Page.loadEventFired", resolve));
    await cdp.send("Page.navigate", { url: BASE });
    await loaded;
    await waitUntil("!!(window.__scene && window.__scene.getAnimals())", "3D 场景加载");
    await run(`
      $('people').click();
      $('nickname').value = '热更新测试';
      $('host-tab').click();
      $('room-name').value = '热更房';
      $('create').requestSubmit();
    `);
    await waitUntil("document.getElementById('joined').hidden === false && document.getElementById('room-title').textContent === '热更房'", "建房进房");
    await run("$('message').value = '更新前说的话'; $('send').requestSubmit()");
    await waitUntil("document.getElementById('messages').innerText.includes('更新前说的话')", "发送聊天");
    const before = await run(`
      return (async () => {
        const spots = [[0.6, 2.4], [-0.4, 2.6], [1.2, 0.9], [-1.0, 1.4], [0.2, 1.9]];
        for (const [x, z] of spots) {
          const ok = await __scene.moveAnimal('cat', x, z);
          const s = __scene.getAnimals().states[0];
          if (ok && Math.hypot(s.x - x, s.z - z) < 0.5) return { x: s.x, z: s.z };
        }
        const s = __scene.getAnimals().states[0];
        return { x: s.x, z: s.z };
      })();
    `);
    await sleep(500);
    const v1 = await evalJs("fetch('/api/version').then(r => r.json()).then(d => d.version)");
    await evalJs("window.__beforeHotUpdate = true");

    // 2) simulate a deploy: frontend asset changes, then graceful restart
    fs.writeFileSync(probeFile, "hot update probe " + Date.now());
    const exited = new Promise((resolve) => child.once("exit", resolve));
    const stop = await fetch(`${BASE}/api/admin/shutdown`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-admin-token": ADMIN }, body: "{}",
    });
    check("优雅停止被接受", stop.status === 200);
    await exited;
    spawnServer();
    await waitHttp(`${BASE}/healthz`, 8000);
    const v2 = await evalJs("fetch('/api/version').then(r => r.json()).then(d => d.version)");
    check("新版本资源指纹已变化", v1 !== v2, `${v1} -> ${v2}`);

    // 3) the open tab should reconnect, notice the new assets, reload itself and
    //    silently resume into the same room with everything intact.
    await waitUntil("window.__beforeHotUpdate === undefined", "页面自动静默刷新", 20000);
    await waitUntil("!!(window.__scene && window.__scene.getAnimals()) && document.getElementById('joined').hidden === false && document.getElementById('room-title').textContent === '热更房'", "静默回到原房间", 15000);
    await waitUntil("document.getElementById('messages').innerText.includes('更新前说的话')", "聊天记录保留");
    await waitUntil(`Math.hypot(__scene.getAnimals().states[0].x - ${before.x}, __scene.getAnimals().states[0].z - ${before.z}) < 0.6`, "青柠猫回到原位");
    check("静默热更新：房间、聊天和猫位置都保留", await run("return document.getElementById('lobby').hidden === true && document.getElementById('feedback').textContent === ''"));

    // 4) closing the tab and opening the site again (new tab, no sessionStorage) should
    //    also bring the visitor straight back into the same room.
    await cdp.send("Page.navigate", { url: "about:blank" });
    await sleep(350);
    const oldCdp = cdp;
    const created = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" })).json();
    cdp = new CDP(created.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    attachConsole(cdp, errors);
    oldCdp.close();
    const loadedAgain = new Promise((resolve) => cdp.on("Page.loadEventFired", resolve));
    await cdp.send("Page.navigate", { url: BASE });
    await loadedAgain;
    await waitUntil("!!(window.__scene && window.__scene.getAnimals()) && document.getElementById('joined').hidden === false && document.getElementById('room-title').textContent === '热更房'", "新标签页静默回到原房间", 15000);
    await waitUntil("document.getElementById('messages').innerText.includes('更新前说的话')", "新标签页保留聊天记录");
    await waitUntil(`Math.hypot(__scene.getAnimals().states[0].x - ${before.x}, __scene.getAnimals().states[0].z - ${before.z}) < 0.6`, "新标签页青柠猫回到原位");
    check("关掉再打开：自动回到原房间与原位置", await run("return document.getElementById('lobby').hidden === true && document.getElementById('feedback').textContent === ''"));
    check("浏览器控制台 0 报错", errors.length === 0, JSON.stringify(errors));
  } catch (err) {
    failed = true;
    console.error("HOT CHECK FAILED:", err.message);
  } finally {
    try { cdp && cdp.close(); } catch (_) { /* noop */ }
    try { browser && browser.kill(); } catch (_) { /* noop */ }
    try { child && !child.killed && child.kill(); } catch (_) { /* noop */ }
    try { fs.rmSync(probeFile, { force: true }); } catch (_) { /* noop */ }
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) { /* noop */ }
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) { /* noop */ }
    await sleep(150);
    console.log(failed ? "HOT CHECK FAILED" : "HOT CHECK ALL PASS");
    process.exit(failed ? 1 : 0);
  }
})();
