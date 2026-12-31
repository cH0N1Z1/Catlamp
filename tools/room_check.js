"use strict";
module.exports = async function checkRoom({evalJs, waitUntil, clickAt, sleep, shot, check, cdp}) {
  const run=code=>evalJs("(() => {const $=id=>document.getElementById(id);"+code+"})()");
  await run("window.SystemDate=Date");
  for (const [hour,day,file] of [[12,true,'noon'],[18,false,'dusk'],[23,false,'night']]) {
    await run(`window.Date=class extends SystemDate {
      constructor(...args) {super(...args);if(!args.length)this.setHours(${hour},0,0,0);}
    }`);
    await waitUntil("__scene.getDaylight().hour==="+hour,"本机时间变化");
    await sleep(2300);
    check('本机光影 '+hour,await run("return __scene.getDaylight().day === "+day+" && !$('local-time')"));
    await shot('sky-'+file+'.png');
  }
  await run("window.Date=SystemDate; $('decorate').click()");
  await sleep(350);
  await run(`$('pieces').value='model:tea-cart.glb'; $('pieces').dispatchEvent(new Event('change'))`);
  const point=await evalJs("__scene.floorScreenPoint(2.25,1.5)");
  await clickAt(point.x,point.y);
  await sleep(650);
  const status=await run("return [$('edit-note').textContent,__scene.getFurniture().loaded,$('pieces').value]");
  check("GLB 茶车自动入库、点地板放置",status[1].includes('model:tea-cart.glb'),JSON.stringify(status));
  await run("$('turn').click()");
  await waitUntil("__scene.getFurniture().loaded.length===1",'旋转模型');
  await sleep(450);
  await shot('editor.png');
  await run("$('store').click()");
  check('收起家具',await run("return !__scene.getFurniture().ids.includes('model:tea-cart.glb')"));
  await run("$('undo').click();$('save').click()");
  await sleep(450);
  const info=await run("return [$('edit-note').textContent,$('editor').hidden,localStorage.getItem('lamp.plan.v1.rain')]");
  check("撤销并保存布置",info[1] && !!info[2],info[0]);
  await run("__scene.setTheme('lamp');__scene.setTheme('rain')");
  await waitUntil("__scene.getFurniture().loaded.length===1",'读取保存的模型');
  check('恢复位置和角度',await run("const p=__scene.getFurniture().items.find(t=>t.id==='model:tea-cart.glb');return p.x===2.25&&p.z===1.5&&p.ry>1.56"));
  await sleep(400);
  await shot('furnished.png');
  const cart=await evalJs("__scene.furnitureScreenPoint('model:tea-cart.glb',[0,0.97,0])");
  await clickAt(cart.x,cart.y);
  await sleep(60);
  await clickAt(cart.x,cart.y);
  check('双击模型触发提示',await run("return $('hint').textContent.includes('喝口水')"));
  const at=async exp=>{
    const p=await evalJs('__scene.'+exp);
    await clickAt(p.x,p.y);
  };
  await run("__scene.setTheme('rain');__scene.setView(38,58,1);$('decorate').click()");
  await sleep(400);
  await at("furnitureScreenPoint('plant',[0,1.6,0])");
  await run("$('copy').click()");
  const destination=await evalJs("__scene.floorScreenPoint(-4.75,1)");
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',...destination});
  await sleep(350);
  check('鼠标预览不写入实际布局',await run("return $('edit-note').textContent.includes('放置绿植') && !__scene.getFurniture().ids.includes('copy:2:plant')"));
  await shot('decor-preview.png');
  await at("floorScreenPoint(-4.75,1)");
  await sleep(420);
  const copied=await run("return [__scene.getFurniture().ids,$('edit-note').textContent]");
  check('复制第二盆绿植',copied[0].includes('copy:2:plant'),JSON.stringify(copied));
  async function drag(x,z,X,Z) {
    const [p,a,b]=await evalJs(`[__scene.furnitureScreenPoint('copy:2:plant',[0,1.65,0]),__scene.floorScreenPoint(${x},${z}),__scene.floorScreenPoint(${X},${Z})]`);
    const mouse=(type,t)=>cdp.send("Input.dispatchMouseEvent", { type, x:p.x+(b.x-a.x)*t,y:p.y+(b.y-a.y)*t,
      button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1 });
    await mouse('mousePressed',0);
    await mouse('mouseMoved',0.5);
    await mouse('mouseMoved',1);
    await mouse('mouseReleased',1);
  }
  await drag(-4.75,1,-5.04,2.3);
  await run(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'e',bubbles:true}))`);
  await sleep(430);
  const testPlant="const p=__scene.getFurniture().items.find(i=>i.id==='copy:2:plant');return p && p.x===-5 && p.z===2.25 && Math.abs(p.ry-Math.PI/2)<0.001";
  check('按住拖动、网格吸附和 E 旋转',await run(testPlant),JSON.stringify(await run("return [$('edit-note').textContent,__scene.getFurniture().items.at(-1)]")));
  await drag(-5,2.25,-4,-3);
  check('拖进床中自动回到原位',await run(testPlant));
  await run(`for(const [id,key] of [['wall','mint'],['floor','sage']]){
    $(id).value=key; $(id).dispatchEvent(new Event('change'));
  }`);
  await sleep(400);
  await shot('decor-grid.png');
  await run("$('save').click()");
  check('编辑后保存',await run("return $('editor').hidden"),await run("return $('edit-note').textContent"));
  await run("__scene.setTheme('lamp');__scene.setTheme('rain')");
  check('再次进入恢复副本、墙纸和地板',await run(testPlant+" && __scene.getFurniture().decor.wall==='mint' && __scene.getFurniture().decor.floor==='sage'"));
  await sleep(500);
  await at("furnitureScreenPoint('box',[0,0.46,0.57])");
  await waitUntil("__scene.getInteraction().boxOpen===0","单击合盖");
  await at("furnitureScreenPoint('box',[0,0.46,0.57])");
  await waitUntil("__scene.getInteraction().boxOpen===1 && !__scene.getInteraction().boxBusy","单击掀盖");
  check('单击纸箱独立开合',await evalJs("!__scene.getInteraction().boxOccupant"));
  await run("__scene.moveAnimal('cat',3.75,3.75)");
  await waitUntil("__scene.getAnimals().states[0].moving","开始走路");
  await sleep(190);
  await at("floorScreenPoint(-3,0.5)");
  await waitUntil("Math.hypot(__scene.getAnimals().states[0].x+3,__scene.getAnimals().states[0].z-0.5)<0.2","途中更换目的地",3500);
  check('行走途中点别处立即折返',true);
  for(const [theme,id] of [['rain','desk'],['lamp','table'],['rain','bed']]){
    await run("__scene.setTheme('"+theme+"')");
    await sleep(450);
    await at("surfaceScreenPoint('"+id+"')");
    await waitUntil("__scene.getAnimals().states[0].surface==='"+id+"'","跳上 "+id,16000);
    await sleep(350);
    check('上家具保持原尺寸 '+id,await evalJs("__scene.getAnimals().states[0].scale===1"));
    await run("__scene.focusAnimal('cat',3.1)");
    await sleep(450);
    if(id==='desk'){
      await at("screenPoint('cat')");
      await sleep(350);
    }
    await shot('pose-'+id+'.png');
    if(id==='desk'){
      await run("__scene.toggleLamp()");
      await sleep(850);
      await shot('pose-unlit.png');
      await run("__scene.toggleLamp()");
    }
    if(id==='bed'){
      check("上床揣手",await evalJs("__scene.getAnimals().states[0].pose==='loaf'"));
      await waitUntil("__scene.getAnimals().states[0].pose==='sleep'","趴下睡觉");
      await sleep(450);
      await shot('pose-sleep.png');
    }
    await run("__scene.resetView();__scene.setView(38,58,1)");
  }
};
