// 青柠猫 · 34 × 31 原画网格。头部像素、白胡须与青柠色阶沿用原设定。
// 帧与帧之间留透明边，避免显卡在动画切换时采到隔壁的像素。
const palette = {a:'#9fee54', m:'#99e550', s:'#93dc4d', b:'#89cd47', g:'#77b13e', w:'#ffffff'};
const head = [
  '              aa',
  '   aa         aaa',
  '   aaa       amma',
  '   agaa     amgmb',
  '  aagmb    amggmb',
  '  agggmaaaaaaggmb',
  '  bmmaaaaaaaaamb',
  '  aaaaaaaaaaammaa',
  ' baamwmmmmmwmmmmm',
  'bwwmmwmmmmmwmmwwm',
  'bsswmwmmammwmwsmm',
  'wwwwmsmmwmmsmwwwm',
  'bmmmmmmwswmmmmmmm',
  ' bmmmmmmmmmmmmmmm',
  ' bmmmmmmmmmmmmmm',
  '  bmmmmmmmmmmmm',
  '   bmmmmmmmmmm',
  '    bmmmmmmmb',
];
export const poses = ['walk','idle','sit','loaf','sleep','jump'];
export const frameCount=poses.length*4;

export function paintCat(ctx, pose, phase) {
  const sleep=pose==='sleep', loaf=pose==='loaf'||sleep;
  const sitting=pose==='sit', walk=pose==='walk', jump=pose==='jump';
  const breath=phase===1 || phase===2 ? 1 : 0;
  function rect(x,y,w,h,color) {
    ctx.fillStyle=palette[color];
    ctx.fillRect(x,y,w,h);
  }
  function band(y,left,right,c) { rect(left,y,right-left+1,1,c); }
  function tail(points) {
    const samples=[];
    for(let n=1;n<points.length;n++){
      const [x,y]=points[n-1], [u,v]=points[n];
      const steps=Math.max(Math.abs(x-u),Math.abs(y-v));
      for(let i=0;i<=steps;i++) samples.push([Math.round(x+(u-x)*i/steps),Math.round(y+(v-y)*i/steps)]);
    }
    for(const [x,y] of samples) rect(x-1,y-1,4,4,'b');
    for(const [x,y] of samples) rect(x-1,y-1,3,3,'m');
    const [x,y]=samples.at(-1);
    rect(x-1,y-1,3,2,'a');
  }
  if (!loaf && !sitting) {
    const curl = [0,1,2,1][phase];
    tail([[25,22],[30,19],[31,15],[30+curl,11],[28+curl,8],[25+curl,8],[24+curl,10]]);
  }

  const lift=walk ? phase%2 : loaf||sitting ? breath : 0;
  const top=(loaf ? 20 : 15)-lift;
  const bottom=loaf||sitting?30:jump?26:27;
  for(let y=top;y<=bottom;y++) {
    const d=y-top, edge=bottom-y;
    const l=loaf ? 6 : sitting ? 8 : 6;
    const right=loaf ? 30 : sitting ? 28 : 30;
    const inset=Math.max(0,4-d)+Math.max(0,2-d)*2+Math.max(0,2-edge);
    band(y,l,right-inset,edge===0?'b':d<3?'a':edge<=2?'s':'m');
  }
  if (sitting || loaf) {
    // Tucked paws, rounded haunch, tail curved around the flank.
    tail([[27,25],[30,25],[30,27],[27,28],[22,28],[19,27-breath]]);
    band(26,21,26,'b');
    band(27,20,27,'a');
    if (sitting) {
      rect(14,24,1,6,'b'); rect(18,25,1,4,'b');
      band(29,9,13,'a'); band(29,15,17,'a');
    } else {
      band(29,6,9,'a'); band(29,11,14,'a'); band(30,6,14,'b');
    }
  } else {
    for(const [i,x] of [5,12,22,27].entries()){
      const gait=walk?(phase+[0,2,2,0][i])%4:0;
      const dx=jump?(i<2?-2:1):walk?[0,-1,0,1][gait]:0;
      const y=jump?27:gait===1?28:30;
      rect(x,26,3,2,'s');
      rect(x+dx,27,3,y-26,i%2?'b':'s');
      band(y,x+dx-1,x+dx+1,'b');
    }
  }
  const headY=loaf?(sleep?15:13):sitting?9:jump?9:10-lift;
  const headX=sitting?4:loaf?1:0;
  const shut=sleep || (!walk && !jump && !loaf && phase===3);
  head.forEach((line,y)=>{
    if (headY+y>(loaf?27:29)) return;
    [...line].forEach((c,x)=>{
      if(c===' ')return;
      if(shut && (x===3||x===13) && y===9)c='m';
      if((x===5||x===11) && y>=8 && y<=11 && shut)c='m';
      rect(headX+x,headY+y,1,1,c);
    });
  });
  if(loaf) {
    band(28,5,15,'b'); band(29,6,9,'a');band(29,11,14,'a');
  }
  if(shut) {
    for(const x of [5,11]) {
      rect(headX+x-1,headY+8,3,1,'w');
      rect(headX+x,headY+9,1,1,'b');
    }
  }
}

export function catAtlas() {
  const canvas=document.createElement('canvas');
  canvas.width=36*frameCount;
  canvas.height=32;
  const ctx=canvas.getContext('2d');
  for(const pose of poses) for(let i=0;i<4;i++){
    ctx.save();
    ctx.translate((poses.indexOf(pose)*4+i)*36+1,1);
    paintCat(ctx,pose,i);
    ctx.restore();
  }
  return canvas;
}

export function catPose(idle, seat, manual = null) {
  if (manual) return manual;
  if (seat==='bed' || seat==='cushion') return idle<3?'loaf':'sleep';
  if (seat) return idle<8?'sit':idle<15?'loaf':'sleep';
  // On the floor the cat stays awake and standing for a long while; only dozes
  // off when it has been left alone for a long time.
  if (idle<60) return 'idle';
  if (idle<90) return 'loaf';
  return 'sleep';
}
