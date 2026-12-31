// 双击项目根目录的“打开小屋.cmd”运行。
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const url = 'http://127.0.0.1:5181';

async function openRoom() {
  const response = await fetch(url+'/api/models',{signal:AbortSignal.timeout(2500)}).catch(()=>null);
  if (!response) {
    process.env.HOST='127.0.0.1';
    process.env.PORT='5181';
    const {start,server}=require('../server/server.js');
    start();
    await once(server,'listening');
    console.log('小屋运行中。关闭此窗口会关闭本次启动的服务。');
  } else if (!response.ok || !Array.isArray((await response.json()).files)) {
    throw Error('端口 5181 已被其他程序或旧版本占用，请先检查正在运行的服务。');
  }
  console.log('可用浏览器访问 '+url);
  if (process.platform==='win32') spawn('explorer.exe',[url],{stdio:'ignore',windowsHide:true}).unref();
}
openRoom().catch(e=>{ console.error(e.message);process.exitCode=1; });
