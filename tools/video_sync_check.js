/* 房间电视同步与直链播放检查：
 * 1) 服务端播放中每 2 秒广播视频时钟（serverNow）
 * 2) 两个时钟不同的客户端仍收敛到同一房间进度
 * 3) mp4 直链走原生 <video>，精确同步、可 seek、可共享
 * 4) 非媒体链接与内网地址被拒绝
 * 用法：node tools/video_sync_check.js
 */
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = 5201;
const CDP_PORT = 9341;
const BASE = `http://127.0.0.1:${PORT}`;
const DIRECT_MP4 = "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
  for (const p of [
    process.env.LAMP_BROWSER,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean)) if (fs.existsSync(p)) return p;
  throw new Error("no browser");
}

class CDP {
  constructor(wsUrl) { this.wsUrl = wsUrl; this.seq = 0; this.pending = new Map(); }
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
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  close() { try { this.ws.close(); } catch (_) {} }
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
      try { if (JSON.parse(ev.data).method === "Page.loadEventFired") { cdp.ws.removeEventListener("message", mh); resolve(); } } catch (_) {}
    };
    cdp.ws.addEventListener("message", mh);
    cdp.send("Page.navigate", { url });
    setTimeout(resolve, 15000);
  });
}
async function waitFor(cdp, expr, label, tries = 100) {
  for (let i = 0; i < tries; i++) { if (await evalJs(cdp, "return " + expr)) return; await sleep(150); }
  throw new Error("timeout: " + label);
}
async function waitHttp(url, tries = 100) {
  for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return; } catch (_) {} await sleep(150); }
  throw new Error("timeout http: " + url);
}
async function actRoom(session, action, data) {
  const r = await fetch(`${BASE}/api/act`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ roomId: session.roomId, pid: session.pid, token: session.token, type: "video", action, ...data }),
  });
  return { status: r.status, data: await r.json() };
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-vsync-data-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-vsync-prof-"));
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], {
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", CATLAMP_DATA: dataDir },
    stdio: "ignore",
  });
  const browser = spawn(findBrowser(), [
    "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows", "--disable-features=CalculateNativeWinOcclusion",
    "--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    "--window-size=1440,1000", "about:blank",
  ], { stdio: "ignore" });

  let pass = 0;
  const check = (name, ok, extra = "") => {
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
    if (!ok) throw new Error("check failed: " + name);
    pass++;
  };

  try {
    await waitHttp(`${BASE}/api/version`, 15000);
    await waitHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 15000);
    const first = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find(t => t.type === "page");
    const A = new CDP(first.webSocketDebuggerUrl);
    await A.connect(); await A.send("Page.enable"); await A.send("Runtime.enable");
    await A.send("Page.addScriptToEvaluateOnNewDocument", { source: `
      window.__videoEvents = [];
      const OrigES = window.EventSource;
      window.EventSource = function(...args) {
        const es = new OrigES(...args);
        es.addEventListener('video', e => { try { window.__videoEvents.push(JSON.parse(e.data)); } catch(_){} });
        return es;
      };
      window.EventSource.prototype = OrigES.prototype;
    ` });
    await navigate(A, BASE);
    await waitFor(A, "!!window.__scene?.getAnimals()", "page A loads");
    await evalJs(A, `
      $('people').click();
      $('auth-tab-register').click();
      $('auth-username').value = 'vs' + Math.random().toString(36).slice(2, 10);
      $('auth-nickname').value = '小同';
      $('auth-password').value = 'secret123';
      $('auth-form').requestSubmit();
    `);
    await waitFor(A, "document.querySelector('#account-name').textContent === '小同'", "register A");
    await evalJs(A, "$('create').requestSubmit()");
    await waitFor(A, "!!JSON.parse(sessionStorage.getItem('lamp.session'))?.roomId", "room created");
    const roomId = await evalJs(A, "return JSON.parse(sessionStorage.getItem('lamp.session')).roomId");
    const sessionA = await evalJs(A, "return JSON.parse(sessionStorage.getItem('lamp.session'))");

    // 1) Reject non-media & private-network direct links.
    const bad = await actRoom(sessionA, "add", { url: "https://example.com/not-a-video" });
    const privateIp = await actRoom(sessionA, "add", { url: "http://127.0.0.1/test.mp4" });
    check("拒绝非媒体链接与内网直链", bad.status === 400 && bad.data.error === "BAD_VIDEO"
      && privateIp.status === 400 && privateIp.data.error === "BAD_VIDEO",
      `bad=${bad.status}/${bad.data.error} private=${privateIp.status}/${privateIp.data.error}`);

    // 2) 第二个页面加入同一房间，并故意把本机时钟调快 5 秒。
    const p2 = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" })).json();
    const B = new CDP(p2.webSocketDebuggerUrl);
    await B.connect(); await B.send("Page.enable"); await B.send("Runtime.enable");
    await navigate(B, BASE);
    await waitFor(B, "!!window.__scene?.getAnimals()", "page B loads");
    await evalJs(B, `
      (() => { const real = Date.now; Date.now = () => real() + 5000; })();
      localStorage.removeItem('catlamp.token');
      $('people').click(); $('filter').value = ''; $('filter').dispatchEvent(new Event('change'));
    `);
    await waitFor(B, `!!document.querySelector('[data-room="${roomId}"] button')`, "room listed");
    await evalJs(B, `document.querySelector('[data-room="${roomId}"] button').click()`);
    await waitFor(B, "__scene.getAnimals().states.length === 1", "B joins room");

    // 3) 播放 B 站视频，服务端应持续每 2 秒广播带 serverNow 的时钟。
    await sleep(300);
    await evalJs(A, "window.__videoEvents.length = 0");
    const added = await actRoom(sessionA,"add", { url: "https://www.bilibili.com/video/BV1xx411c7mD", title: "同步测试" });
    check("加入 B 站视频", added.status === 200 && added.data.video.list.length === 1);
    await actRoom(sessionA,"play", { id: added.data.id });
    await waitFor(A, "__scene.getVideo().playing === true", "A receives play");
    await waitFor(B, "__scene.getVideo().playing === true", "B receives play");
    const srcA0 = await evalJs(A, "return __scene.getVideo().frameSrc");
    const srcB0 = await evalJs(B, "return __scene.getVideo().frameSrc");
    await sleep(11200);
    const events = await evalJs(A, "return window.__videoEvents");
    const clocked = events.filter(e => Number.isFinite(e.video?.serverNow));
    check("服务端持续广播视频时钟（5 秒节拍）",
      clocked.length >= 2, `收到 ${clocked.length} 次 video 时钟广播`);
    const reloadA = await evalJs(A, "return __scene.getVideo()");
    const reloadB = await evalJs(B, "return __scene.getVideo()");
    check("周期时钟同步不会重载 iframe（不暂停/重播）",
      reloadA.reloads === 1 && reloadB.reloads === 1
      && reloadA.frameSrc === srcA0 && reloadB.frameSrc === srcB0,
      `A reloads=${reloadA.reloads}, B reloads=${reloadB.reloads}`);
    const stA = await evalJs(A, "return __scene.getVideo()");
    const stB = await evalJs(B, "return __scene.getVideo()");
    check("时钟偏差 5 秒的客户端被校准", Math.abs(stB.clockOffset + 5000) < 400 && Math.abs(stA.clockOffset) < 400,
      `A offset=${stA.clockOffset}ms, B offset=${stB.clockOffset}ms`);
    check("两端 B 站播放进度收敛", Math.abs(stA.position - stB.position) < 0.8,
      `A=${stA.position}s, B=${stB.position}s, diff=${Math.abs(stA.position - stB.position).toFixed(2)}s`);

    // 4) 直链：原生 <video> 播放，按房间时钟同步，seek 同步。
    await sleep(700);
    const directAdd = await actRoom(sessionA,"add", { url: DIRECT_MP4, title: "直链测试" });
    check("mp4 直链加入放映单", directAdd.status === 200 && !!directAdd.data.video.list.at(-1).direct,
      directAdd.data.video.list.at(-1)?.direct || "");
    await actRoom(sessionA,"play", { id: directAdd.data.id });
    await waitFor(A, "__scene.getVideo().direct !== '' && __scene.getVideo().playing === true", "A plays direct");
    await waitFor(B, "__scene.getVideo().direct !== '' && __scene.getVideo().playing === true", "B plays direct");
    await A.send("Page.bringToFront");
    // Headless Chromium has no user activation on load: tap both pages once,
    // exactly like a real visitor unlocking audio autoplay.
    await sleep(800);
    for (const cdp of [A, B]) {
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 20, y: 20, button: "left", buttons: 1, clickCount: 1 });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 20, y: 20, button: "left", buttons: 0, clickCount: 1 });
    }
    // Headless Chromium suspends media in background tabs; keep A active.
    await A.send("Page.bringToFront");
    // The public test MP4 occasionally drops a connection; retry load once.
    for (const cdp of [A, B]) {
      try { await waitFor(cdp, "document.getElementById('tv-native').readyState >= 1", "native metadata", 80); }
      catch (_) {
        await evalJs(cdp, "$('tv-native').load(); $('tv-native').play().catch(()=>{});");
        await waitFor(cdp, "document.getElementById('tv-native').readyState >= 1", "native metadata retry", 80);
      }
    }
    await sleep(1200);
    const probeNative = `(() => { const v=document.getElementById('tv-native'); return { st:__scene.getVideo(), hidden:v.hidden, src:v.src, currentTime:v.currentTime, paused:v.paused, readyState:v.readyState, networkState:v.networkState, duration:v.duration, err:v.error && v.error.code }; })()`;
    const dA = await evalJs(A, "return " + probeNative);
    const dB = await evalJs(B, "return " + probeNative);
    check("直链走原生 video 元素（iframe 已隐藏）",
      !dA.hidden && !dB.hidden && dA.st.frameHidden && dB.st.frameHidden
      && dA.src === DIRECT_MP4 && dB.src === DIRECT_MP4,
      JSON.stringify({ A: dA, B: dB }));
    check("两端直链播放进度同步",
      Math.abs(dA.st.position - dB.st.position) < 0.8 && Math.abs(dA.currentTime - dB.currentTime) < 1.2,
      `room A=${dA.st.position} B=${dB.st.position}; native A=${dA.currentTime.toFixed(2)} B=${dB.currentTime.toFixed(2)}`);

    await actRoom(sessionA,"seek", { position: 2 });
    await sleep(1200);
    const sA = await evalJs(A, "return { st: __scene.getVideo(), t: document.getElementById('tv-native').currentTime }");
    const sB = await evalJs(B, "return { st: __scene.getVideo(), t: document.getElementById('tv-native').currentTime }");
    check("拖动进度条后两端一起跳转",
      Math.abs(sA.st.position - sB.st.position) < 0.8 && Math.abs(sA.t - sB.t) < 1.2
      && sA.t >= 1.5 && sA.t < 4.5,
      `room A=${sA.st.position} B=${sB.st.position}; native A=${sA.t.toFixed(2)} B=${sB.t.toFixed(2)}`);

    console.log(`\nALL PASS (${pass} checks)`);
  } finally {
    browser.kill();
    server.kill();
    await sleep(300);
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
