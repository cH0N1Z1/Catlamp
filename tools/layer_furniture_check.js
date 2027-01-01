/* 验证图层遮挡（坐垫/地毯/视频叠加 clip）与功能家具可放置可回收。 */
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = 5197;
const CDP_PORT = 9347;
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
async function waitHttp(url, tries = 100) {
  for (let i = 0; i < tries; i++) {
    try { if ((await fetch(url)).ok) return; } catch (_) {}
    await sleep(150);
  }
  throw new Error("timeout http: " + url);
}
async function clickAt(cdp, pt) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pt.x, y: pt.y, button: "none", buttons: 0 });
  await sleep(100);
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pt.x, y: pt.y, button: "left", buttons: 1, clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pt.x, y: pt.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(220);
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-lf-data-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-lf-prof-"));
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
  let cdp;
  try {
    await waitHttp(`${BASE}/api/version`);
    await waitHttp(`http://127.0.0.1:${CDP_PORT}/json/version`);
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    cdp = new CDP(list.find((t) => t.type === "page").webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await navigate(cdp, BASE);
    await waitFor(cdp, "!!window.__scene?.getAnimals()", "scene ready");
    await sleep(500);

    // 1) 图层规则：地面层家具不写深度、在猫纸片之前；视频叠加被 clip 到屏幕四角
    const layers = await evalJs(cdp, `
      const cush = __scene.getFurnitureItem('cushion');
      const rug = __scene.getFurnitureItem('rug');
      const floorMeshes = [];
      for (const g of [cush, rug]) g.traverse(o => {
        if (o.isMesh) floorMeshes.push({ ro: o.renderOrder, dw: o.material.depthWrite, noOcc: !!o.userData.noOcclude });
      });
      const clip = document.getElementById('tv-clip');
      const screen = document.getElementById('tv-screen');
      const corners = __scene.getScreenCorners('tv');
      const rect = document.getElementById('scene').getBoundingClientRect();
      const pts = corners.map(c => {
        const v = c.clone().project(__scene.getCamera());
        return [rect.left + (v.x + 1) / 2 * rect.width, rect.top + (1 - v.y) / 2 * rect.height];
      });
      return {
        floorMeshes,
        occluderCount: __scene.getOccluderCount(),
        clipHidden: clip.hidden,
        clipPath: clip.style.clipPath,
        screenHidden: screen.hidden,
        pts,
      };
    `);
    check(
      "地面层坐垫/地毯不写深度且在猫之下",
      layers.floorMeshes.length >= 2 && layers.floorMeshes.every((m) => m.dw === false && m.ro < 0 && m.noOcc),
      JSON.stringify(layers.floorMeshes),
    );
    const poly = layers.clipPath && layers.clipPath.match(/polygon\((.*)\)/);
    const polyPts = poly ? poly[1].split(",").map((s) => s.trim().split(/\s+/).map(parseFloat)) : [];
    const clipMatch = !layers.clipHidden && polyPts.length === 4 && polyPts.every((p, i) =>
      Math.abs(p[0] - layers.pts[i][0]) < 2 && Math.abs(p[1] - layers.pts[i][1]) < 2);
    check("视频叠加层被裁剪到电视屏幕四角", clipMatch, JSON.stringify({ clipPath: layers.clipPath, pts: layers.pts }));

    // 视觉留档：俯视角猫紧贴坐垫，斜视角电视叠加
    await evalJs(cdp, "__scene.setView(38, 78, 2.2); return __scene.moveAnimal('cat', 0.9, -1.15)");
    await sleep(900);
    const shot1 = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(__dirname, "..", "shots", "layer-cushion.png"), Buffer.from(shot1.data, "base64"));
    await evalJs(cdp, "__scene.setView(28, 68, 1.0)");
    await sleep(300);
    const shot2 = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(__dirname, "..", "shots", "layer-tv-oblique.png"), Buffer.from(shot2.data, "base64"));

    // 2) 进入布置模式：电视与唱片机在目录中，且都可选中回收
    await evalJs(cdp, "$('decorate').click()");
    await waitFor(cdp, "!document.getElementById('editor').hidden", "editor open");
    const catalogOptions = await evalJs(cdp, "return [...$('pieces').options].map(o => ({ label: o.textContent, value: o.value }))");
    check(
      "电视与唱片机出现在添加目录",
      catalogOptions.some((o) => o.value === "tv") && catalogOptions.some((o) => o.value === "recordPlayer"),
      JSON.stringify(catalogOptions.filter((o) => ["tv", "recordPlayer"].includes(o.value))),
    );

    // 点击电视选中 → 回收
    const tvPoint = await evalJs(cdp, "return __scene.furnitureScreenPoint('tv', [0, 4.1, 0])");
    await clickAt(cdp, tvPoint);
    const sel = await evalJs(cdp, "return { storeDisabled: $('store').disabled, note: $('edit-note').textContent }");
    check("点电视后可选中并回收", !sel.storeDisabled && sel.note.includes('电视机'), JSON.stringify(sel));

    await evalJs(cdp, "$('store').click()");
    await sleep(250);
    const afterStore = await evalJs(cdp, `
      return {
        tv: __scene.getFurniture().items.filter(s => s.type === 'tv').length,
        clipHidden: document.getElementById('tv-clip').hidden,
        screenHidden: document.getElementById('tv-screen').hidden,
      };
    `);
    check("回收电视后场景与视频叠加一起消失", afterStore.tv === 0 && afterStore.clipHidden && afterStore.screenHidden, JSON.stringify(afterStore));

    // 从目录重新放置电视（自动吸附墙）
    await evalJs(cdp, "$('pieces').value='tv'; $('pieces').dispatchEvent(new Event('change'))");
    await sleep(100);
    const floorPt = await evalJs(cdp, "return __scene.floorScreenPoint(-2, -4)");
    await clickAt(cdp, floorPt);
    const afterAdd = await evalJs(cdp, `
      return {
        tv: __scene.getFurniture().items.filter(s => s.type === 'tv').map(s => ({ x: +s.x.toFixed(2), z: +s.z.toFixed(2), ry: +s.ry.toFixed(2) })),
        note: $('edit-note').textContent,
      };
    `);
    check("从目录重新放置电视并自动贴墙", afterAdd.tv.length === 1 &&
      (Math.abs(Math.abs(afterAdd.tv[0].z) - 4.93) < 0.01 || Math.abs(Math.abs(afterAdd.tv[0].x) - 5.93) < 0.01),
      JSON.stringify(afterAdd));

    // 唱片机回收与重新添加
    const rpPoint = await evalJs(cdp, "return __scene.furnitureScreenPoint('recordPlayer', [0, 0.5, 0])");
    await clickAt(cdp, rpPoint);
    const rpSel = await evalJs(cdp, "return { storeDisabled: $('store').disabled, note: $('edit-note').textContent }");
    check("唱片机可选中回收", !rpSel.storeDisabled && rpSel.note.includes('唱片机'), JSON.stringify(rpSel));
    await evalJs(cdp, "$('store').click()");
    await sleep(200);
    check("回收唱片机后从场景消失", await evalJs(cdp, "return __scene.getFurniture().items.filter(s => s.type === 'recordPlayer').length === 0"));
    await evalJs(cdp, "$('pieces').value='recordPlayer'; $('pieces').dispatchEvent(new Event('change'))");
    await sleep(100);
    const rpFloor = await evalJs(cdp, "return __scene.floorScreenPoint(2, 1.5)");
    await clickAt(cdp, rpFloor);
    const rpAdd = await evalJs(cdp, "return { n: __scene.getFurniture().items.filter(s => s.type === 'recordPlayer').length, note: $('edit-note').textContent }");
    check("唱片机可从目录重新放置", rpAdd.n === 1, JSON.stringify(rpAdd));

    await evalJs(cdp, "$('save').click()");
    await waitFor(cdp, "document.getElementById('editor').hidden", "editor saved");
    check("保存布置无报错", true);

    console.log(`ALL PASS (${pass} checks)`);
  } finally {
    try { cdp?.ws?.close(); } catch (_) {}
    try { browser.kill(); } catch (_) {}
    try { server.kill(); } catch (_) {}
    await sleep(300);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  }
}
main().catch((err) => { console.error(err && err.stack || err); process.exitCode = 1; });
