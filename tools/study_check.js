"use strict";
const fs = require("node:fs");
const path = require("node:path");

function makeWavTone(seconds, hz, rate) {
  const n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 5000), 44 + i * 2);
  }
  return buf;
}

module.exports = async function checkStudy({ evalJs, waitUntil, shot, check, CDP, cdp, attachConsole, errors, PORT, BASE, sleep }) {
  const run = code => evalJs("(() => {const $ = id => document.getElementById(id);" + code + "})()");
  const clickAt = async (x, y) => {
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
  };
  await run("$('clock').click()");
  await sleep(350);
  await shot("study-mobile.png");
  await run(`
    $('minutes').value = '1';
    $('custom').requestSubmit();
    $('start').click();
    $('people').click();
    $('auth-tab-register').click();
    $('auth-username').value = 'u' + Math.random().toString(36).slice(2, 10);
    $('auth-nickname').value = '小禾';
    $('auth-password').value = 'secret123';
    $('auth-form').requestSubmit();
  `);
  await waitUntil("document.querySelector('#account-name').textContent === '小禾' && document.getElementById('nickname').readOnly && document.getElementById('account-out').hidden", "注册并登录账号");
  check("账号注册并绑定昵称", await run("return $('account-name').textContent === '小禾' && $('nickname').value === '小禾'"));
  await run(`
    $('room-name').value = '晚自习';
    $('host-tab').click();
    $('theme').value = 'rain';
    document.querySelector('#tag-choices button').click();
    $('custom-tag').value = '读书会';
    $('add-tag').click();
  `);
  await sleep(450);
  await shot('host-mobile.png');
  const furnished=await run("return !!localStorage.getItem('lamp.plan.v1.rain')");
  await run(`
    $('create').requestSubmit();
  `);
  await waitUntil("document.querySelector('#members').innerText.includes('专注中') && __scene.getView().theme === 'rain'", "建房时同步专注和主题");
  check("自定义计时、建房与专注", await run("return $('start').dataset.state === 'running' && $('start').dataset.rest === '0'"));
  const roomId = await evalJs("JSON.parse(sessionStorage.getItem('lamp.session')).roomId");
  const secondPage = await (await fetch('http://127.0.0.1:' + PORT + '/json/new?about:blank', { method:'PUT' })).json();
  const peer = new CDP(secondPage.webSocketDebuggerUrl);
  await peer.connect();
  const other = async code => {
    const expression = "(() => {const $ = id => document.getElementById(id);" + code + "})()";
    const r = await peer.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  try {
    await peer.send('Page.enable');
    await peer.send('Runtime.enable');
    attachConsole(peer, errors);
    const loaded = peer.once('Page.loadEventFired');
    await peer.send('Page.navigate', {url: BASE});
    await loaded;
    for (let i=0;i<50 && !await other("return !!window.__scene?.getAnimals()");i++) await sleep(100);
    // 同一浏览器共享 localStorage：等 restore 完成，再清登录态让第二个标签页当游客「小雨」
    await sleep(600);
    for (let attempt = 0; attempt < 2; attempt++) {
      await other("localStorage.removeItem('catlamp.token')");
      const guestReady = peer.once('Page.loadEventFired');
      await peer.send('Page.reload');
      await guestReady;
      for (let i=0;i<50 && !await other("return !!window.__scene?.getAnimals()");i++) await sleep(100);
      await sleep(200);
      if (!(await other("return !!localStorage.getItem('catlamp.token')"))) break;
    }
    await other("localStorage.removeItem('lamp.plan.v1.rain'); __scene.setTheme('stars'); $('people').click()");
    for (let i = 0; i < 60 && !await other("return !!document.querySelector('#rooms button')"); i++) await sleep(100);
    await other(`
      $('nickname').value = '小雨';
      $('filter').value='读书会';
      $('filter').dispatchEvent(new Event('change'));
      if (!document.querySelector('[data-room="${roomId}"] button')) throw Error('未找到公开的布置');
      $('random').click();
    `);
    await waitUntil("document.querySelector('#members').innerText.includes('小雨')", "第二个浏览器页面加入");
    await sleep(500);
    check("按自定义标签随机进房", await other("return $('room-tags').textContent.includes('自习室') && $('room-tags').textContent.includes('读书会')"));
    if(furnished) check("访客读取房主模型与摆放",await other("return __scene.getFurniture().loaded.length===1 && __scene.getFurniture().items.some(t=>t.id==='model:tea-cart.glb' && t.x===2.25 && t.z===1.5)"));
    if(furnished) check('访客读取墙纸、地板和家具副本',await other("const f=__scene.getFurniture();return f.decor.wall==='mint' && f.decor.floor==='sage' && f.ids.includes('copy:2:plant')"));
    check("两个页面进入同房，场景仍只有一只猫", await other("return __scene.getAnimals().states.length === 1 && __scene.getView().theme === 'rain'"));
    check("同房可见其他人的小绿猫", await run("return __scene.getPeers().states.length === 1 && __scene.getPeers().states[0].name === '小雨'"));
    check("对方可以移动", await other("return __scene.moveAnimal('cat', 1.6, 1.8)") === true);
    const movedTo = await other("const p = __scene.getAnimals().states[0]; return { x: p.x, z: p.z };");
    await waitUntil(`Math.abs(__scene.getPeers().states[0]?.x - ${movedTo.x}) < 0.35 && Math.abs(__scene.getPeers().states[0]?.z - ${movedTo.z}) < 0.35`, "同步对方猫的移动");
    const peerPid = await run("return __scene.getPeers().states[0].pid");
    await cdp.send("Page.bringToFront");
    await run("$('social').querySelector('.close').click()");
    const peerPoint = await run(`return __scene.peerScreenPoint(${JSON.stringify(peerPid)})`);
    await clickAt(peerPoint.x, peerPoint.y);
    await waitUntil("__scene.getPeers().states[0]?.card.includes('小雨')", "点击对方的猫显示昵称与状态");
    check("点击他人猫显示昵称与在线/专注状态", await run("return /小雨/.test(__scene.getPeers().states[0].card) && /(在线|专注中|休息中)/.test(__scene.getPeers().states[0].card)"));
    const lampId = await run("return __scene.getFurniture().items.find(t=>t.type==='lamp'||t.type==='floorLamp')?.id");
    if (lampId) {
      const before = await other(`return __scene.getFurniture().lampOn`);
      const lampPoint = await run(`return __scene.furnitureScreenPoint(${JSON.stringify(lampId)}, [0, 3.05, 0])`);
      await clickAt(lampPoint.x, lampPoint.y);
      await clickAt(lampPoint.x, lampPoint.y);
      await waitUntil(`__scene.getFurniture().lampOn !== ${before}`, "同步台灯开关");
      check("家具互动双向同步", true);
    }
    await other("$('message').value = '今晚一起读一章吗？'; $('send').requestSubmit()");
    await waitUntil("document.querySelector('#messages').innerText.includes('今晚一起读一章吗？')", "收到同房聊天");
    await waitUntil("__scene.getPeers().states[0]?.bubble.includes('今晚一起读一章吗？')", "对方猫头顶冒出聊天气泡");
    await run("$('message').value = '好呀，小猫已经睡着啦。'; $('send').requestSubmit()");
    await waitUntil("document.querySelectorAll('#messages p').length === 2", "双方发言");
    await waitUntil("__scene.getPeers().selfBubble.includes('好呀')", "自己猫头顶冒出聊天气泡");
    check('像素手机左右气泡',await run("return !!document.querySelector('.peer .bubble') && !!document.querySelector('.mine .bubble')"));
    await sleep(350);
    await shot('chat-mobile.png');
    // Room music: the record player is furniture. Single click opens its panel,
    // double click plays / pauses; the playlist is shared with the room.
    const toneFile = path.resolve(__dirname, '..', 'public', '__test_tone.wav');
    fs.writeFileSync(toneFile, makeWavTone(0.6, 440, 8000));
    try {
      await run("$('social').querySelector('.close').click()");
      const recordPoint = await run("return __scene.furnitureScreenPoint('recordPlayer', [0, 0.9, 0])");
      await clickAt(recordPoint.x, recordPoint.y);
      await waitUntil("!document.getElementById('music').hidden", "单击唱片机打开播放器面板");
      const toneUrl = JSON.stringify(BASE + '/__test_tone.wav');
      await run(`$('music-url').value = ${toneUrl}; $('music-name').value = '测试小调'; $('music-form').requestSubmit()`);
      await waitUntil("__scene.getMusic().listLength === 1 && __scene.getMusic().title === ''", "加入播放列表但不自动播放");
      await sleep(560);
      await run(`$('music-url').value = ${toneUrl}; $('music-name').value = '第二首'; $('music-form').requestSubmit()`);
      await waitUntil("__scene.getMusic().listLength === 2 && document.querySelectorAll('#music-list li').length === 2", "播放列表显示两首歌");
      await sleep(300);
      await shot('music-panel.png');
      await run("$('music').querySelector('.close').click()");
      await waitUntil("document.getElementById('music').hidden", "收起播放器面板");
      await clickAt(recordPoint.x, recordPoint.y);
      await clickAt(recordPoint.x, recordPoint.y);
      await waitUntil("__scene.getMusic().playing === true && __scene.getMusic().title === '测试小调'", "双击唱片机播放第一首");
      await waitUntil("__scene.getEffects().notes > 0 && __scene.getEffects().spawnedNotes > 0", "播放时唱片机冒像素音符");
      check("唱片机播放时冒出音乐音符", await run("return __scene.getEffects().notes > 0"));
      await sleep(700);
      await shot('music-notes.png');
      for (let i = 0; i < 60 && !(await other("return __scene.getMusic().playing === true && __scene.getMusic().title === '测试小调' && __scene.getMusic().listLength === 2")); i++) await sleep(100);
      check("公共播放列表同步到对方", await other("return document.querySelectorAll('#music-list li').length === 2 && __scene.getMusic().playing === true"));
      await sleep(350);
      await clickAt(recordPoint.x, recordPoint.y);
      await clickAt(recordPoint.x, recordPoint.y);
      // The 0.6s test tone loops through the two-track queue, so the paused
      // track may be either of them by now; only playing state matters here.
      await waitUntil("__scene.getMusic().playing === false && __scene.getMusic().title !== ''", "双击唱片机暂停");
      for (let i = 0; i < 60 && !(await other("return __scene.getMusic().playing === false")); i++) await sleep(100);
      check("播放与暂停状态同步给双方", await other("return __scene.getMusic().playing === false && __scene.getMusic().title !== ''"));
      // VRChat-style player extras: local volume / mute, shared repeat mode, shared seek.
      await run("const v=$('music-volume'); v.value='40'; v.dispatchEvent(new Event('input',{bubbles:true}))");
      check("音量滑块只改本机", await run("return __scene.getMusic().volume === 40 && $('music-volume-num').textContent === '40'") && (await other("return __scene.getMusic().volume")) === 80);
      await run("$('music-mute').click()");
      check("静音开关", await run("return __scene.getMusic().muted === true && $('music-mute').textContent === '🔇'"));
      await run("$('music-mute').click()");
      check("取消静音", await run("return __scene.getMusic().muted === false"));
      await run("$('music-repeat').click()");
      await waitUntil("__scene.getMusic().repeat === 'one' && document.getElementById('music-repeat').getAttribute('aria-pressed') === 'true'", "切换到单曲循环");
      for (let i = 0; i < 60 && !(await other("return __scene.getMusic().repeat === 'one'")); i++) await sleep(100);
      check("循环模式同步给双方", await other("return __scene.getMusic().repeat === 'one' && document.getElementById('music-repeat').textContent === '🔂'"));
      await run("$('music-repeat').click()");
      await waitUntil("__scene.getMusic().repeat === 'all'", "切回列表循环");
      const canSeek = await (async () => { for (let i = 0; i < 50; i++) { if (await run("return !$('music-seek').disabled && Number($('music-seek').max) > 0")) return true; await sleep(100); } return false; })();
      check("音频加载后进度条可用", canSeek);
      if (canSeek) {
        const seekTarget = await run("const s=$('music-seek'); const t=Math.round(Number(s.max)*0.5*10)/10; s.value=String(t); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return t;");
        await waitUntil(`Math.abs(__scene.getMusic().position - ${seekTarget}) < 0.5`, "拖动进度条跳转");
        for (let i = 0; i < 60 && !(await other(`return Math.abs(__scene.getMusic().position - ${seekTarget}) < 0.5`)); i++) await sleep(100);
        check("进度跳转同步给双方", await other(`return Math.abs(__scene.getMusic().position - ${seekTarget}) < 0.5`));
      }
      await clickAt(recordPoint.x, recordPoint.y);
      await waitUntil("!document.getElementById('music').hidden", "再次单击打开播放器面板");
      await run("document.querySelectorAll('#music-list .music-pick')[1].click()");
      await waitUntil("__scene.getMusic().title === '第二首' && __scene.getMusic().playing === true", "在播放列表里点第二首");
      for (let i = 0; i < 60 && !(await other("return __scene.getMusic().title === '第二首' && __scene.getMusic().playing === true")); i++) await sleep(100);
      await run("$('music-next').click()");
      await waitUntil("__scene.getMusic().title === '测试小调' && __scene.getMusic().playing === true", "下一首回到第一首");
      await run("document.querySelector('#music-list .music-del').click()");
      await waitUntil("__scene.getMusic().listLength === 1", "从列表删除当前歌曲");
      await run("document.querySelector('#music-list .music-del').click()");
      await waitUntil("__scene.getMusic().listLength === 0 && __scene.getMusic().title === ''", "清空播放列表后停止播放");
      await run("$('music').querySelector('.close').click()");
    } finally { try { fs.unlinkSync(toneFile); } catch (_) { /* already gone */ } }
    // Room TV: a Bilibili video player on the TV furniture. Single click opens
    // its panel, double click plays / pauses; the screening list is shared.
    const tvPoint = await run("return __scene.furnitureScreenPoint('tv', [0.9, 3.2, 0.03])");
    await clickAt(tvPoint.x, tvPoint.y);
    await waitUntil("!document.getElementById('video').hidden", "单击电视机打开面板");
    check("单击电视机打开电视面板", await run("return !$('video').hidden && $('music').hidden"));
    check("电视机是挂壁大屏（宽 4.6、高 2.59）", await run("const b = __scene.getVisualBounds().tv; return Math.max(b.hx, b.hz) >= 2.28 && b.yMax >= 5.35 && b.yMin >= 2.2"));
    await run("$('video-url').value = 'https://www.bilibili.com/video/BV1xx411c7mD?p=2'; $('video-name').value = '测试视频'; $('video-form').requestSubmit()");
    await waitUntil("__scene.getVideo().listLength === 1 && __scene.getVideo().title === ''", "加入放映单但不自动播放");
    check("B 站链接解析并进入放映单", await run("const v = __scene.getVideo(); return v.list[0].bvid === 'BV1xx411c7mD' && v.title === ''"));
    await sleep(560);
    await run("$('video-url').value = '<iframe src=\"//player.bilibili.com/player.html?bvid=BV1GJ411x7h7&page=1\"></iframe>'; $('video-form').requestSubmit()");
    await waitUntil("__scene.getVideo().listLength === 2 && document.querySelectorAll('#video-list li').length === 2", "嵌入代码也能加入放映单");
    check("播放列表显示两个 B 站视频", await run("return __scene.getVideo().list[1].bvid === 'BV1GJ411x7h7'"));
    await shot('video-panel.png');
    await run("$('video').querySelector('.close').click()");
    await waitUntil("document.getElementById('video').hidden", "收起电视面板");
    await clickAt(tvPoint.x, tvPoint.y);
    await clickAt(tvPoint.x, tvPoint.y);
    await waitUntil("__scene.getVideo().playing === true && __scene.getVideo().title === '测试视频'", "双击电视机播放");
    await waitUntil("!__scene.getVideo().frameHidden && __scene.getVideo().frameSrc.includes('bvid=BV1xx411c7mD')", "电视屏幕加载 B 站播放器");
    check("电视屏幕出现 B 站播放器并自动播放", await run("const v = __scene.getVideo(); return v.playing && v.frameSrc.includes('autoplay=1') && v.frameSrc.includes('page=2') && !document.getElementById('tv-screen').hidden"));
    for (let i = 0; i < 60 && !(await other("return __scene.getVideo().playing === true && __scene.getVideo().title === '测试视频' && __scene.getVideo().listLength === 2")); i++) await sleep(100);
    check("电视放映单同步到对方", await other("return __scene.getVideo().playing === true && __scene.getVideo().listLength === 2 && __scene.getVideo().frameSrc.includes('bvid=BV1xx411c7mD')"));
    await clickAt(tvPoint.x, tvPoint.y);
    await clickAt(tvPoint.x, tvPoint.y);
    await waitUntil("__scene.getVideo().playing === false && __scene.getVideo().title === '测试视频'", "双击电视机暂停");
    await waitUntil("__scene.getVideo().frameHidden", "暂停后收起播放器");
    for (let i = 0; i < 60 && !(await other("return __scene.getVideo().playing === false && __scene.getVideo().frameHidden")); i++) await sleep(100);
    check("播放与暂停状态同步给双方", await other("return __scene.getVideo().playing === false && __scene.getVideo().title === '测试视频'"));
    await clickAt(tvPoint.x, tvPoint.y);
    await waitUntil("!document.getElementById('video').hidden", "再次单击打开电视面板");
    await run("$('video-expand').click()");
    await waitUntil("document.getElementById('tv-screen').classList.contains('expanded') && !document.getElementById('tv-exit').hidden", "放大电视画面");
    check("电视画面可以放大观看", await run("return __scene.getVideo().expanded === true"));
    await run("$('tv-exit').click()");
    await waitUntil("!document.getElementById('tv-screen').classList.contains('expanded') && document.getElementById('tv-exit').hidden", "退出电视放大");
    await run("document.querySelectorAll('#video-list .music-pick')[1].click()");
    await waitUntil("__scene.getVideo().title.includes('BV1GJ411x7h7') && __scene.getVideo().playing === true", "在放映单里点第二个视频");
    for (let i = 0; i < 60 && !(await other("return __scene.getVideo().title.includes('BV1GJ411x7h7') && __scene.getVideo().playing === true")); i++) await sleep(100);
    await run("$('video-next').click()");
    await waitUntil("__scene.getVideo().title === '测试视频' && __scene.getVideo().playing === true", "下一个回到第一个视频");
    await run("document.querySelector('#video-list .music-del').click()");
    await waitUntil("__scene.getVideo().listLength === 1 && __scene.getVideo().title.includes('BV1GJ411x7h7')", "删除当前视频自动接下一个");
    await run("document.querySelector('#video-list .music-del').click()");
    await waitUntil("__scene.getVideo().listLength === 0 && __scene.getVideo().title === '' && __scene.getVideo().frameHidden", "清空放映单后电视待机");
    check("清空放映单后双方回到待机", await other("return __scene.getVideo().listLength === 0 && __scene.getVideo().playing === false"));
    await run("$('video').querySelector('.close').click()");
    // Pixel fireworks in the empty sky: HUD button and F key launch, shapes sync.
    await evalJs("__scene.setFireworkAuto(false)");
    await other("__scene.setFireworkAuto(false)");
    await sleep(150);
    check("烟花画布覆盖全屏且不挡操作", await evalJs("(() => { const c = document.getElementById('fx-canvas'); if (!c) return false; const r = c.getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight && getComputedStyle(c).pointerEvents === 'none' && !!document.getElementById('fireworks'); })()"));
    const fwBefore = await run("return __scene.getFireworks().launched");
    const fwRemoteBefore = await other("return __scene.getFireworks().remote");
    await run("document.getElementById('fireworks').click()");
    await waitUntil(`__scene.getFireworks().launched > ${fwBefore} && __scene.getFireworks().active > 0`, "点击烟花按钮放烟花");
    const fwKind = await run("return __scene.getFireworks().lastKind");
    for (let i = 0; i < 60 && !(await other(`return __scene.getFireworks().remote > ${fwRemoteBefore} && __scene.getFireworks().active > 0`)); i++) await sleep(100);
    check("烟花的形状同步给同房间的人", await other(`return __scene.getFireworks().remote > ${fwRemoteBefore} && __scene.getFireworks().lastKind === ${JSON.stringify(fwKind)}`));
    await sleep(200);
    const fwBeforeKey = await run("return __scene.getFireworks().launched");
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }))");
    await waitUntil(`__scene.getFireworks().launched > ${fwBeforeKey}`, "按 F 键也能放烟花");
    check("按 F 键放烟花", true);
    await sleep(250);
    await evalJs("__scene.launchFirework('heart')");
    await sleep(420);
    await shot('fireworks.png');
    await other("$('message').value = '<b>123</b>'; $('send').requestSubmit()");
    await waitUntil("document.querySelector('#messages').innerText.includes('<b>123</b>')", "聊天按纯文本显示");
    await run("$('start').click()");
    await waitUntil("document.querySelector('#count').innerText.includes('0/2')", "暂停同步");
    await sleep(350);
    check("聊天和暂停状态双向同步", await other("return $('messages').innerText.includes('好呀') && $('count').innerText.includes('0/2')"));
    await run("$('start').click()");
    await waitUntil("document.getElementById('count').textContent.includes('1/2')", "恢复专注");
    // Walk the cat somewhere, then reload: the tab should silently come back to the
    // same room, keep messages/timer and put the cat back where it stood.
    const beforeReload = await run(`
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
    const loadP = cdp.once('Page.loadEventFired');
    await cdp.send('Page.reload');
    await loadP;
    await waitUntil("document.getElementById('count').textContent.includes('1/2') && document.querySelectorAll('#messages p').length === 3", "刷新恢复计时与房间");
    await waitUntil(`__scene.getAnimals() && Math.hypot(__scene.getAnimals().states[0].x - ${beforeReload.x}, __scene.getAnimals().states[0].z - ${beforeReload.z}) < 0.6`, "刷新后青柠猫回到原位");
    check("静默回来：房间、消息和猫的位置都保留", await run("return document.getElementById('joined').hidden === false && document.getElementById('lobby').hidden === true && document.querySelectorAll('#messages p').length === 3"));
    // Advance just one tab's clock, leaving the server and peer on real time.
    await evalJs("window.realNow = Date.now; Date.now = () => realNow() + 61000");
    await waitUntil("document.getElementById('summary').textContent === '✦ 1' && document.getElementById('count').textContent.includes('0/2')", "完成后同步记录");
    check("刷新恢复、专注完成只计一次", await run("return $('total').textContent === '1 轮 · 1 分钟'"));
    const sameDay = await evalJs("new Date(Date.now()).toDateString() === new Date(realNow()+362000).toDateString()");
    await run("$('start').click(); Date.now = () => realNow() + 362000");
    await waitUntil("document.getElementById('start').dataset.state === 'idle' && document.getElementById('start').dataset.rest === '0'", "休息结束");
    check("休息不计入专注", await run("return $('total').textContent") === (sameDay ? '1 轮 · 1 分钟' : '0 轮 · 0 分钟'));
    await evalJs("Date.now = () => realNow() + 86400000");
    await waitUntil("document.getElementById('total').textContent === '0 轮 · 0 分钟'", "次日记录归零");
    await other("$('leave').click()");
    await waitUntil("document.getElementById('count').textContent.includes('0/1')", "同房成员离开");
    await run("$('leave').click()");
    await sleep(500);
    const lobby = await (await fetch(BASE + '/api/lobby')).json();
    check("两人退出后清空房间", !lobby.rooms.some(r => r.id === roomId));
  } finally { peer.close(); }
};
