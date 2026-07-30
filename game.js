(() => {
  'use strict';

  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  const mini = document.querySelector('#minimap');
  const mctx = mini.getContext('2d');
  const $ = (s) => document.querySelector(s);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let W = innerWidth, H = innerHeight;
  let started = false, soundOn = false, audioCtx = null, last = performance.now();
  let toastTimer = null, landmarkNear = null;
  const keys = Object.create(null);

  const world = { w: 2500, h: 1700 };
  const player = { x: 1270, y: 1000, vx: 0, vy: 0, r: 19, angle: .1, boost: 0 };
  const camera = { x: player.x, y: player.y };
  const particles = [];
  const clouds = [{ x: 160, y: 110, s: 1 }, { x: 840, y: 280, s: .65 }, { x: 1870, y: 180, s: .9 }, { x: 2230, y: 870, s: .72 }];
  const buildings = [
    { x: 510, y: 390, w: 228, h: 170, c: '#ee7960', roof: '#b84b40', label: 'PIZZA · KORO' },
    { x: 835, y: 300, w: 180, h: 218, c: '#f1b855', roof: '#cf812c', label: 'BAKERY' },
    { x: 1120, y: 330, w: 176, h: 136, c: '#8eb8b1', roof: '#487e78', label: 'FLOWER' },
    { x: 1505, y: 330, w: 210, h: 180, c: '#e79a80', roof: '#ba604e', label: 'BOOKS' },
    { x: 1875, y: 355, w: 182, h: 230, c: '#ecbf52', roof: '#bd7d27', label: 'HOTEL' },
    { x: 314, y: 800, w: 205, h: 170, c: '#78afa2', roof: '#3f7870', label: 'POST' },
    { x: 705, y: 1055, w: 246, h: 158, c: '#d8816c', roof: '#af5045', label: 'RECORDS' },
    { x: 1608, y: 1020, w: 234, h: 184, c: '#f0b758', roof: '#c78229', label: 'MARKET' },
    { x: 1992, y: 1090, w: 206, h: 160, c: '#8dafca', roof: '#4c718a', label: 'GARAGE' },
    { x: 1080, y: 1345, w: 190, h: 136, c: '#b48bb1', roof: '#7d5c7c', label: 'CINEMA' },
  ];
  const landmarks = [
    { id: 'windmill', x: 1265, y: 625, r: 82, name: '風車広場', type: 'WINDMILL SQUARE', color: '#f5c542', text: '風をつかまえた！ 広場のスタンプを獲得。' },
    { id: 'bakery', x: 915, y: 635, r: 66, name: 'ころころベーカリー', type: 'BAKERY', color: '#f08053', text: '焼きたての香り！ ベーカリーのスタンプを獲得。' },
    { id: 'harbor', x: 2200, y: 720, r: 72, name: 'あおい港', type: 'BLUE HARBOR', color: '#61a9c9', text: '潮風にゴール！ 港のスタンプを獲得。' },
    { id: 'field', x: 1400, y: 1325, r: 80, name: 'ゆうぐれピッチ', type: 'SUNSET PITCH', color: '#79b45c', text: 'ナイスゴール！ ピッチのスタンプを獲得。' },
  ];
  const curiosities = [
    { x: 599, y: 700, name: 'ねむたい猫', text: '猫はボールより、陽だまりが気になるみたい。', icon: '⌁' },
    { x: 1755, y: 710, name: 'レモネード屋さん', text: 'きんきんのレモネード、ひと休みどう？', icon: '✦' },
    { x: 1040, y: 900, name: '街のベンチ', text: '「ころがる道も、悪くないね」', icon: '☀' },
  ];
  let collected = 0;

  function resize() {
    W = innerWidth; H = innerHeight;
    canvas.width = Math.floor(W * dpr); canvas.height = Math.floor(H * dpr);
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', resize); resize();

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  function noise(n) { const x = Math.sin(n * 82.31) * 43758.5453; return x - Math.floor(x); }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
  function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function worldToScreen(x, y) { return { x: x - camera.x + W / 2, y: y - camera.y + H / 2 }; }
  function visible(x, y, pad = 120) { const p = worldToScreen(x, y); return p.x > -pad && p.x < W + pad && p.y > -pad && p.y < H + pad; }

  function drawBackground(t) {
    ctx.fillStyle = '#b8d9cf'; ctx.fillRect(0, 0, W, H);
    ctx.save();
    for (const cloud of clouds) {
      const p = worldToScreen(cloud.x + Math.sin(t / 12000 + cloud.y) * 10, cloud.y);
      if (!visible(cloud.x, cloud.y, 170)) continue;
      ctx.globalAlpha = .15; ctx.fillStyle = '#f7f2e7';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 43 * cloud.s, 17 * cloud.s, 0, 0, Math.PI * 2);
      ctx.ellipse(p.x + 32 * cloud.s, p.y + 3, 28 * cloud.s, 12 * cloud.s, 0, 0, Math.PI * 2);
      ctx.ellipse(p.x - 25 * cloud.s, p.y + 5, 24 * cloud.s, 11 * cloud.s, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function applyCamera() { ctx.translate(W / 2 - camera.x, H / 2 - camera.y); }

  function drawGround() {
    // a gently textured grass floor
    ctx.fillStyle = '#b8d9cf'; ctx.fillRect(0, 0, world.w, world.h);
    ctx.save(); ctx.globalAlpha = .20;
    for (let i = 0; i < 370; i++) {
      const x = noise(i * 3) * world.w, y = noise(i * 8 + 4) * world.h;
      ctx.fillStyle = i % 3 ? '#79b9a4' : '#ecddad';
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.restore();
    // river
    ctx.save(); ctx.strokeStyle = '#78b9d0'; ctx.lineWidth = 92; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(2290, -40); ctx.bezierCurveTo(2180, 330, 2345, 550, 2190, 820); ctx.bezierCurveTo(2060, 1060, 2260, 1380, 2140, 1760); ctx.stroke();
    ctx.strokeStyle = 'rgba(235,253,255,.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) { ctx.beginPath(); const y = i * 230 + 70; ctx.moveTo(2165, y); ctx.quadraticCurveTo(2205, y - 13, 2245, y); ctx.stroke(); }
    ctx.restore();
    // park lawn and pitch
    ctx.fillStyle = '#99c776'; rr(ctx, 1200, 1210, 400, 285, 24); ctx.fill();
    ctx.strokeStyle = 'rgba(255,253,247,.75)'; ctx.lineWidth = 4; ctx.strokeRect(1230, 1240, 340, 225); ctx.beginPath(); ctx.arc(1400, 1352, 38, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(1400, 1240); ctx.lineTo(1400, 1465); ctx.stroke();
    // roads
    const roads = [ [[-40, 745], [2215,745]], [[1025,-30],[1025,1540]], [[1430,-30],[1430,1210]], [[-30,1040],[1100,1040]], [[1600,1010],[2260,1010]], [[730,580],[730,1040]] ];
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const route of roads) { ctx.strokeStyle = '#f6eedf'; ctx.lineWidth = 112; ctx.beginPath(); ctx.moveTo(...route[0]); for (let i=1;i<route.length;i++) ctx.lineTo(...route[i]); ctx.stroke(); ctx.strokeStyle = 'rgba(206,188,161,.55)'; ctx.lineWidth = 2; ctx.setLineDash([8, 11]); ctx.beginPath(); ctx.moveTo(...route[0]); for (let i=1;i<route.length;i++)ctx.lineTo(...route[i]);ctx.stroke(); ctx.setLineDash([]); }
    // town square
    ctx.fillStyle = '#f2dfbd'; rr(ctx, 1120, 510, 300, 235, 18); ctx.fill();
    ctx.fillStyle = 'rgba(209,176,134,.35)';
    for(let x=1140;x<1410;x+=22) for(let y=530;y<730;y+=22) ctx.fillRect(x,y,12,1);
  }

  function drawTree(x, y, s, hue = 0) {
    if (!visible(x, y)) return;
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = 'rgba(32,73,59,.16)'; ctx.beginPath(); ctx.ellipse(4, 12, 22*s, 7*s, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#8a6548'; rr(ctx, -3*s, -1*s, 6*s, 15*s, 2); ctx.fill();
    ctx.fillStyle = hue ? '#78ac70' : '#4d9d85'; ctx.beginPath(); ctx.arc(-8*s, -7*s, 11*s, 0, Math.PI*2);ctx.arc(5*s,-10*s,14*s,0,Math.PI*2);ctx.arc(13*s,-2*s,10*s,0,Math.PI*2);ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.14)';ctx.beginPath();ctx.arc(1*s,-13*s,5*s,0,Math.PI*2);ctx.fill(); ctx.restore();
  }
  const trees = Array.from({ length: 65 }, (_, i) => ({ x: 70 + noise(i + 40) * 2300, y: 75 + noise(i + 80) * 1550, s: .6 + noise(i + 2) * .55, h: i % 4 === 0 }));

  function drawBuilding(b) {
    if (!visible(b.x + b.w / 2, b.y + b.h / 2, 180)) return;
    ctx.save(); ctx.translate(b.x, b.y);
    ctx.fillStyle = 'rgba(28,67,59,.18)'; rr(ctx, 10, 12, b.w, b.h, 5); ctx.fill();
    ctx.fillStyle = b.roof; rr(ctx, -7, -10, b.w + 14, 42, 4); ctx.fill();
    ctx.fillStyle = b.c; rr(ctx, 0, 20, b.w, b.h - 20, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(5, 26, b.w - 10, 3);
    // windows
    ctx.fillStyle = '#436773';
    for (let x = 18; x < b.w - 15; x += 44) { ctx.fillRect(x, 54, 21, 25); ctx.fillStyle = 'rgba(248,234,168,.75)'; ctx.fillRect(x+3, 57, 15, 19); ctx.fillStyle = '#436773'; }
    ctx.fillStyle = '#5f4943'; rr(ctx, b.w / 2 - 15, b.h - 31, 30, 31, 2);ctx.fill();
    ctx.fillStyle = '#fff5d6'; ctx.font = 'bold 9px DM Mono';ctx.textAlign='center';ctx.fillText(b.label, b.w/2, 14);ctx.restore();
  }

  function drawWindmill(x, y, t) {
    ctx.save();ctx.translate(x,y); ctx.fillStyle='rgba(35,78,68,.17)';ctx.beginPath();ctx.ellipse(8,39,55,13,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#efe3c4';ctx.beginPath();ctx.moveTo(-27,35);ctx.lineTo(-14,-45);ctx.lineTo(14,-45);ctx.lineTo(30,35);ctx.closePath();ctx.fill();ctx.strokeStyle='#c18b57';ctx.lineWidth=3;ctx.stroke();
    ctx.fillStyle='#c46045';ctx.beginPath();ctx.moveTo(-23,-44);ctx.lineTo(0,-68);ctx.lineTo(23,-44);ctx.closePath();ctx.fill();
    ctx.translate(0,-46);ctx.rotate(t/1300);ctx.fillStyle='#f2b951';
    for(let i=0;i<4;i++){ctx.rotate(Math.PI/2);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(7,-8);ctx.lineTo(42,-2);ctx.lineTo(9,7);ctx.closePath();ctx.fill();}
    ctx.fillStyle='#b95c43';ctx.beginPath();ctx.arc(0,0,7,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  function drawBakery(x,y) { ctx.save();ctx.translate(x,y);ctx.fillStyle='#f3d3a1';rr(ctx,-40,-24,80,50,3);ctx.fill();ctx.fillStyle='#dd704d';rr(ctx,-47,-33,94,18,3);ctx.fill();ctx.fillStyle='#fff4d2';ctx.font='bold 9px DM Mono';ctx.textAlign='center';ctx.fillText('BREAD',0,-21);ctx.fillStyle='#a45b44';ctx.fillRect(-12,1,24,25);ctx.restore(); }
  function drawHarbor(x,y,t) { ctx.save();ctx.translate(x,y);ctx.fillStyle='#e9b960';rr(ctx,-14,-8,28,62,2);ctx.fill();ctx.fillStyle='#da694d';ctx.beginPath();ctx.moveTo(-28,-8);ctx.lineTo(0,-48);ctx.lineTo(28,-8);ctx.closePath();ctx.fill();ctx.strokeStyle='#624c40';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,-8);ctx.lineTo(0,-62);ctx.lineTo(42,-42);ctx.stroke();ctx.fillStyle='#f8f3d6';ctx.beginPath();ctx.moveTo(3,-58);ctx.lineTo(3,-15);ctx.lineTo(38,-40);ctx.closePath();ctx.fill();ctx.fillStyle='#5f9fbd';ctx.beginPath();ctx.ellipse(-48,40,43,12,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#f7e9cc';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-86,40);ctx.lineTo(-10,40);ctx.stroke();ctx.restore(); }
  function drawField(x,y) { ctx.save();ctx.translate(x,y);ctx.fillStyle='#f9f2dc';ctx.fillRect(-61,12,9,31);ctx.fillRect(52,12,9,31);ctx.strokeStyle='#f9f2dc';ctx.lineWidth=4;ctx.strokeRect(-61,-7,122,50);ctx.fillStyle='#ef7c53';ctx.beginPath();ctx.arc(0,19,10,0,Math.PI*2);ctx.fill();ctx.restore(); }

  function drawLandmarks(t) {
    for (const l of landmarks) {
      if (!visible(l.x,l.y,170)) continue;
      const glow = l.collected ? 0 : .18 + Math.sin(t/260 + l.x)*.08;
      ctx.save();ctx.globalAlpha=glow;ctx.fillStyle=l.color;ctx.beginPath();ctx.arc(l.x,l.y, l.r+18 + Math.sin(t/300)*4, 0, Math.PI*2);ctx.fill();ctx.restore();
      if (l.id === 'windmill') drawWindmill(l.x,l.y,t); if(l.id==='bakery')drawBakery(l.x,l.y);if(l.id==='harbor')drawHarbor(l.x,l.y,t);if(l.id==='field')drawField(l.x,l.y);
      if (!l.collected) { ctx.fillStyle='#fffdf1';ctx.strokeStyle=l.color;ctx.lineWidth=2;ctx.beginPath();ctx.arc(l.x,l.y-85,10,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle=l.color;ctx.beginPath();ctx.arc(l.x,l.y-85,3,0,Math.PI*2);ctx.fill(); }
    }
  }
  function drawCuriosities() {
    for(const c of curiosities){ if(!visible(c.x,c.y))continue;ctx.save();ctx.translate(c.x,c.y);ctx.fillStyle='rgba(31,63,56,.13)';ctx.beginPath();ctx.ellipse(0,9,17,5,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#f3e6b3';ctx.beginPath();ctx.arc(0,0,12,0,Math.PI*2);ctx.fill();ctx.fillStyle='#50685f';ctx.font='16px Zen Maru Gothic';ctx.textAlign='center';ctx.fillText(c.icon,0,5);ctx.restore();}
  }

  function drawPlayer() {
    const {x,y,r,angle} = player;
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);
    ctx.fillStyle='rgba(25,58,51,.24)';ctx.beginPath();ctx.ellipse(5, r*.78, r*1.12, r*.39,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fffdf2';ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#273537';ctx.lineWidth=1.8;ctx.stroke();
    ctx.fillStyle='#28383b';
    ctx.beginPath(); for(let i=0;i<5;i++){let a=-Math.PI/2+i*Math.PI*2/5;let px=Math.cos(a)*7,py=Math.sin(a)*7;i?ctx.lineTo(px,py):ctx.moveTo(px,py);}ctx.closePath();ctx.fill();
    for(let i=0;i<5;i++){ const a=-Math.PI/2+i*Math.PI*2/5;ctx.beginPath();ctx.arc(Math.cos(a)*12,Math.sin(a)*12,4.2,0,Math.PI*2);ctx.fill(); }
    ctx.restore();
  }
  function drawParticles() { for (const p of particles) { ctx.save();ctx.globalAlpha=p.life;ctx.fillStyle=p.c;ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill();ctx.restore(); } }
  function drawDestinationArrow() {
    const target=landmarks.find(l=>!l.collected); if(!target||!started)return;
    const dx=target.x-player.x,dy=target.y-player.y,dist=Math.hypot(dx,dy);if(dist<220)return;
    const ang=Math.atan2(dy,dx);const radius=Math.min(W,H)*.24;const x=W/2+Math.cos(ang)*radius,y=H/2+Math.sin(ang)*radius;
    ctx.save();ctx.translate(x,y);ctx.rotate(ang);ctx.globalAlpha=.72;ctx.fillStyle='#f05c3e';ctx.beginPath();ctx.moveTo(12,0);ctx.lineTo(-7,-8);ctx.lineTo(-3,0);ctx.lineTo(-7,8);ctx.closePath();ctx.fill();ctx.restore();
  }

  function draw(t) {
    drawBackground(t);ctx.save();applyCamera();drawGround();
    for(const tree of trees) drawTree(tree.x,tree.y,tree.s,tree.h);
    for(const b of buildings)drawBuilding(b);
    drawLandmarks(t);drawCuriosities();drawParticles();drawPlayer();ctx.restore();drawDestinationArrow();drawMiniMap();
  }

  function drawMiniMap() {
    const c=mctx;c.clearRect(0,0,210,132);c.fillStyle='#b8d9cf';c.fillRect(0,0,210,132); const sx=210/world.w,sy=132/world.h;
    c.save();c.scale(sx,sy);c.strokeStyle='#f6eedf';c.lineWidth=85; c.lineCap='round';
    const rs=[[[0,745],[2215,745]],[[1025,0],[1025,1540]],[[1430,0],[1430,1210]],[[0,1040],[1100,1040]],[[1600,1010],[2260,1010]]];for(const r of rs){c.beginPath();c.moveTo(...r[0]);c.lineTo(...r[1]);c.stroke();}
    c.fillStyle='#8bb26c';c.fillRect(1200,1210,400,285);for(const b of buildings){c.fillStyle='#9b7163';c.fillRect(b.x,b.y,b.w,b.h)}
    for(const l of landmarks){c.fillStyle=l.collected?'#85928b':'#f05c3e';c.beginPath();c.arc(l.x,l.y,22,0,Math.PI*2);c.fill();}
    c.fillStyle='#172426';c.beginPath();c.arc(player.x,player.y,30,0,Math.PI*2);c.fill();c.restore();
  }

  function isInsideBuilding(x, y) { return buildings.some(b => x > b.x - 13 && x < b.x+b.w+13 && y > b.y-3 && y < b.y+b.h+13); }
  function update(dt, t) {
    const up=keys.ArrowUp||keys.KeyW,down=keys.ArrowDown||keys.KeyS,left=keys.ArrowLeft||keys.KeyA,right=keys.ArrowRight||keys.KeyD;
    let dx=(right?1:0)-(left?1:0),dy=(down?1:0)-(up?1:0);
    if (touch.dir) { dx += touch.dir.x;dy += touch.dir.y; }
    const moving=dx||dy;let max=started?(keys.Space||touch.boost?405:250):0;
    if(moving){const d=Math.hypot(dx,dy);dx/=d;dy/=d;player.vx=lerp(player.vx,dx*max,Math.min(1,dt*8));player.vy=lerp(player.vy,dy*max,Math.min(1,dt*8));}else {player.vx=lerp(player.vx,0,Math.min(1,dt*7));player.vy=lerp(player.vy,0,Math.min(1,dt*7));}
    const oldX=player.x,oldY=player.y; player.x=clamp(player.x+player.vx*dt,24,world.w-24); if(isInsideBuilding(player.x,player.y)) {player.x=oldX;player.vx*=-.25;} player.y=clamp(player.y+player.vy*dt,24,world.h-24);if(isInsideBuilding(player.x,player.y)){player.y=oldY;player.vy*=-.25;}
    const speed=Math.hypot(player.vx,player.vy); player.angle += (speed*dt/16) * (player.vx < 0 ? -1 : 1);
    if(started&&speed>100&&Math.random()<dt*14)particles.push({x:player.x-player.vx*.04+(Math.random()-.5)*9,y:player.y-player.vy*.04+(Math.random()-.5)*9,size:1+Math.random()*2,c:'#fff3d0',life:.55});
    for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt*1.7;p.x+=(p.vx||0)*dt;p.y+=(p.vy||0)*dt-5*dt;if(p.vx)p.vx*=.96;if(p.vy)p.vy*=.96;if(p.life<=0)particles.splice(i,1);}
    camera.x=lerp(camera.x,player.x,.055);camera.y=lerp(camera.y,player.y,.055);
    checkDiscoveries();
  }

  function checkDiscoveries() {
    if(!started)return;
    let nearest=null,nearD=9999;
    for(const l of landmarks){const d=distance(player,l);if(!l.collected&&d<nearD){nearest=l;nearD=d;}if(!l.collected&&d<l.r){collect(l);return;}}
    for(const c of curiosities){const d=Math.hypot(player.x-c.x,player.y-c.y);if(d<42&&!c.seen){c.seen=true;showToast(c.icon,c.name,c.text);}}
    if(nearest&&nearD<200){landmarkNear=nearest;$('#landmarkType').textContent=nearest.type;$('#landmarkName').textContent=nearest.name;$('#landmarkLabel').classList.remove('is-hidden');}else {landmarkNear=null;$('#landmarkLabel').classList.add('is-hidden');}
  }
  function collect(l) {
    l.collected=true;collected++;for(let i=0;i<36;i++){const a=Math.random()*Math.PI*2,sp=25+Math.random()*105;particles.push({x:l.x+Math.cos(a)*10,y:l.y+Math.sin(a)*10,size:2+Math.random()*3,c:l.color,life:1.5,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp});}
    $('#progressNumber').textContent=collected;$('#missionLine').style.width=`${collected*25}%`;
    const next=landmarks.find(x=>!x.collected);$('#missionTitle').textContent=next?`つぎは、「${next.name}」へ。`:'ぜんぶ見つけた！ きょうの街、制覇。';
    showToast('✦',l.name,l.text);playChime();$('#landmarkLabel').classList.add('is-hidden');
    if(!next)setTimeout(()=>showToast('★','まちの名キッカー！','4つのスタンプをコンプリート。どこまでも寄り道しよう。'),1200);
  }
  function showToast(icon,title,text){$('#toastIcon').textContent=icon;$('#toastTitle').textContent=title;$('#toastText').textContent=text;const toast=$('#toast');toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),3900);}

  // Mobile joystick
  const touch={dir:null,boost:false};const stick=$('#joystick'),knob=stick.querySelector('span');
  function moveStick(e){const r=stick.getBoundingClientRect(),x=e.clientX-(r.left+r.width/2),y=e.clientY-(r.top+r.height/2),d=Math.hypot(x,y),m=Math.min(25,d),nx=x/(d||1)*m,ny=y/(d||1)*m;knob.style.transform=`translate(${nx}px, ${ny}px)`;touch.dir={x:nx/25,y:ny/25};}
  stick.addEventListener('pointerdown',e=>{stick.setPointerCapture(e.pointerId);moveStick(e);});stick.addEventListener('pointermove',e=>{if(e.buttons)moveStick(e);});stick.addEventListener('pointerup',()=>{touch.dir=null;knob.style.transform='';});stick.addEventListener('pointercancel',()=>{touch.dir=null;knob.style.transform='';});
  const boost=$('#boostButton');boost.addEventListener('pointerdown',e=>{touch.boost=true;boost.setPointerCapture(e.pointerId)});['pointerup','pointercancel','pointerleave'].forEach(n=>boost.addEventListener(n,()=>touch.boost=false));

  addEventListener('keydown', e=>{ if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();keys[e.code]=true; });addEventListener('keyup',e=>keys[e.code]=false);
  canvas.addEventListener('click',()=>{ if(started&&landmarkNear) showToast('⌁',landmarkNear.name,'もう少し近づくと、スタンプを押せるよ。'); });

  function startGame(){if(started)return;started=true;$('#startScreen').classList.add('hide');showToast('⚽','ころがりスタート！','最初の目的地、風車広場の光をめざそう。');startAudio();}
  $('#startButton').addEventListener('click',startGame);$('#modalGo').addEventListener('click',()=>{$('#aboutModal').classList.add('is-hidden');startGame();});
  $('#aboutButton').addEventListener('click',()=>$('#aboutModal').classList.remove('is-hidden'));$('#closeModal').addEventListener('click',()=>$('#aboutModal').classList.add('is-hidden'));$('#aboutModal').addEventListener('click',e=>{if(e.target===$('#aboutModal'))$('#aboutModal').classList.add('is-hidden');});

  function startAudio(){try{audioCtx=new (window.AudioContext||window.webkitAudioContext)();soundOn=true;updateSoundIcon();}catch(e){soundOn=false;}}
  function tone(freq,duration,type='sine',volume=.035,delay=0){if(!soundOn||!audioCtx)return;const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(0,audioCtx.currentTime+delay);g.gain.linearRampToValueAtTime(volume,audioCtx.currentTime+delay+.015);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+delay+duration);o.connect(g).connect(audioCtx.destination);o.start(audioCtx.currentTime+delay);o.stop(audioCtx.currentTime+delay+duration+.03);}
  function playChime(){tone(523,.22,'sine',.04);tone(659,.26,'sine',.035,.13);tone(784,.42,'sine',.03,.28);}
  function updateSoundIcon(){ $('#soundButton').style.opacity=soundOn?'1':'.45'; $('#soundButton').title=soundOn?'サウンドをOFF':'サウンドをON'; }
  $('#soundButton').addEventListener('click',()=>{if(!audioCtx)startAudio();else{soundOn=!soundOn;if(soundOn)tone(440,.1);updateSoundIcon();}});

  function tick(t) { const dt=Math.min((t-last)/1000,.04);last=t;update(dt,t);draw(t);const mins=Math.floor(t/1000/8)%60;$('#timeLabel').textContent=`DAY 01 · ${String(15+Math.floor(mins/60)).padStart(2,'0')}:${String(40+mins%20).padStart(2,'0')}`;requestAnimationFrame(tick);}
  requestAnimationFrame(tick);
})();
