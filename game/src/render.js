/* ============================================================
 * render.js — 像素渲染 v1.1（2026-11-21 重做）
 * 逻辑分辨率 480×270，canvas backing 960×540（×2），字体真实抗锯齿
 * 重做原因（用户反馈 M1 v1.0）：320×180 硬放大糊、投手动作不可读、
 * 判决无解释。本版：精致夜场、全身投手四段 windup、判决文案带规则依据
 * ============================================================ */
'use strict';

const R = { W: 480, H: 270, crowd: [], twinkleSeed: 0 };

function initRender() {
  R.crowd = [];
  const cols = ['#3a4d6e', '#54687f', '#6e5a4a', '#405a52', '#5c4a6e', '#6e6e50', '#4a5e7a'];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 140; i++) {
      R.crowd.push({
        x: 10 + Math.random() * (R.W - 20),
        y: 16 + row * 7 + Math.random() * 4,
        c: cols[(Math.random() * cols.length) | 0],
        ph: Math.random() * Math.PI * 2,
      });
    }
  }
}

/* ================= 球场 ================= */
function drawField(c, timeMs, mode) {
  const show = mode === 'show';          // v1.9 打击视角：更大本垒红土圆盘+加长 foul lines
  // 夜空（参考 VUP FIGHT：深靛蓝 → 紫调，暖光点缀）
  const sky = c.createLinearGradient(0, 0, 0, R.H);
  sky.addColorStop(0, '#0b0a26'); sky.addColorStop(0.5, '#1a1140'); sky.addColorStop(1, '#2a1a52');
  c.fillStyle = sky;
  c.fillRect(-400, -400, R.W + 800, R.H + 800);   // 满出血：镜头缩放/平移时不露黑边

  /* v2.9 俯视重排：看台/墙压缩到顶部 26px 给内野让位；本垒(240,212)→丘(240,100)=112px
     定标 1.85px/ft：1B/3B=(323,94)/(157,94) 在 foul lines 上；2B 风格化 (240,52)（真实 127ft
     在 270px 屏必然出画，同 v2.7c 取舍）；内野红土扇形 r150，界外楔区留草 */
  // 灯光塔×4 + 暖色光锥（压扁到顶部带）
  for (const lx of [36, 150, 330, 444]) {
    const glow = c.createRadialGradient(lx, 6, 2, lx, 6, 26);
    glow.addColorStop(0, 'rgba(255,236,190,0.6)'); glow.addColorStop(1, 'rgba(255,236,190,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(lx, 6, 26, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#22304e'; c.fillRect(lx - 1, 8, 2, 10);
    c.fillStyle = '#3a4d6e'; c.fillRect(lx - 8, 2, 16, 6);
    c.fillStyle = 'rgba(255,248,224,0.95)'; c.fillRect(lx - 7, 3, 14, 3.6);
    const cone = c.createLinearGradient(lx, 10, lx, 56);
    cone.addColorStop(0, 'rgba(255,240,200,0.10)'); cone.addColorStop(1, 'rgba(255,240,200,0)');
    c.fillStyle = cone;
    poly(c, [[lx - 5, 10], [lx + 5, 10], [lx + 34, 56], [lx - 34, 56]]);
  }
  // 休息区串灯（沿墙下沿）
  for (let i = 0; i < 12; i++) {
    const lx = 20 + i * 40, swing = Math.sin(timeMs / 500 + i) * 1.5;
    c.fillStyle = 'rgba(255,214,140,0.9)';
    c.beginPath(); c.arc(lx, 28 + swing, 1.6, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,214,140,0.18)';
    c.beginPath(); c.arc(lx, 28 + swing, 5, 0, Math.PI * 2); c.fill();
  }

  // 观众席 + 外野墙（压缩顶带 0..26）
  c.fillStyle = '#0e1730'; c.fillRect(0, 0, R.W, 12);
  c.fillStyle = '#0a1122'; c.fillRect(0, 10, R.W, 2);
  for (const p of R.crowd) {
    c.globalAlpha = 0.5 + 0.4 * Math.sin(timeMs / 420 + p.ph);
    c.fillStyle = p.c;
    c.fillRect(p.x | 0, 2 + (p.y % 10), 2, 3);
  }
  c.globalAlpha = 1;
  c.fillStyle = '#26354f'; c.fillRect(0, 12, R.W, 2);          // 席沿
  c.fillStyle = '#12325e'; c.fillRect(0, 14, R.W, 12);         // 外野墙
  c.fillStyle = '#0d2547'; c.fillRect(0, 14, R.W, 2);
  c.font = 'bold 11px monospace'; c.textAlign = 'center';
  c.fillStyle = '#f4f4f4'; c.fillText('LA', 70, 23);
  c.fillStyle = '#8fb7e8'; c.fillText('DODGERS', 150, 23);
  c.fillStyle = '#e8c33d'; c.fillText('395', 412, 23);
  c.textAlign = 'left';
  // foul poles（foul lines 出墙点 x=112/368）
  c.fillStyle = '#e8c33d'; c.fillRect(111, 8, 2, 20); c.fillRect(367, 8, 2, 20);

  // 草皮 + 剪草条纹（墙脚 26 满铺）
  c.fillStyle = '#1d5230';
  c.fillRect(0, 26, R.W, R.H - 26);
  for (let i = 0; i < 10; i += 2) {
    c.fillStyle = 'rgba(255,255,255,0.05)';
    c.fillRect(0, 26 + i * 19.6, R.W, 19.6);
  }

  /* 内野红土：本垒心 r150 扇形 ±45°（1B/3B 距本垒 144px 在土内；2B 160px 在草上） */
  c.fillStyle = '#8f6a46';
  c.beginPath(); c.moveTo(240, 214);
  c.arc(240, 212, 150, -Math.PI / 4, -Math.PI * 3 / 4, true);
  c.closePath(); c.fill();
  c.fillStyle = '#9a7350';
  c.beginPath(); c.moveTo(240, 214);
  c.arc(240, 212, 112, -Math.PI / 4, -Math.PI * 3 / 4, true);
  c.closePath(); c.fill();

  // 投手丘 + 白色踏板（世界 y=100 不动——pitch.js 出手点锚在这里）
  c.fillStyle = '#8f6a46';
  c.beginPath(); c.ellipse(240, 100, 20, 8, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#f0ead8'; c.fillRect(237, 97, 7, 3);

  // 本垒板（五角板）+ 打者区
  c.fillStyle = '#f0ead8';
  poly(c, [[234, 210], [246, 210], [244, 215], [240, 217], [236, 215]]);
  c.strokeStyle = 'rgba(240,234,216,0.9)'; c.lineWidth = 1;
  c.strokeRect(210, 196, 14, 24); c.strokeRect(256, 196, 14, 24);  // 左右打击区
  /* v2.9 内野钻石：本垒→1B/3B→2B 红土垒道（8px 圆头）；foul lines 白细线出墙 */
  c.strokeStyle = '#8f6a46'; c.lineWidth = 8; c.lineCap = 'round';
  line(c, 240, 208, 323, 94); line(c, 240, 208, 157, 94);
  line(c, 323, 94, 240, 52); line(c, 157, 94, 240, 52);
  c.lineCap = 'butt';
  c.strokeStyle = 'rgba(240,234,216,0.9)'; c.lineWidth = 1.2;
  line(c, 235, 211, 112, 26);
  line(c, 245, 211, 368, 26);
  /* 垒包：1B/3B 在 foul lines 上（丘外 6px、墙前 68px）；2B 风格化居中 */
  c.fillStyle = '#f0ead8';
  poly(c, [[323, 90], [327, 94], [323, 98], [319, 94]]);   // 一垒
  poly(c, [[240, 47], [245, 52], [240, 57], [235, 52]]);   // 二垒（半宽 5）
  poly(c, [[157, 90], [161, 94], [157, 98], [153, 94]]);   // 三垒
}

/* ================= 方块 chibi 小人（VUP FIGHT 画风：粗描边 + 暗面/高光模拟 voxel） ================= */
const OUTLINE = '#221a3a';
const SKIN = '#ffe3cf', SKIN_D = '#f0c8ae';
const UNI = '#f6f7fb', UNI_D = '#d5d9e6';      // 道奇白
const BLUE = '#2f5fb3', BLUE_D = '#244a8c';   // 道奇蓝
const BLUSH = '#ffb3b3';

/* 单块 voxel：填色 + 顶部高光 + 右下暗面 + 粗描边 */
function vblock(c, x, y, w, h, col, dark) {
  c.fillStyle = col; c.fillRect(x, y, w, h);
  c.fillStyle = dark || shade(col, -28);
  c.fillRect(x, y + h - Math.max(2, h * 0.18), w, Math.max(2, h * 0.18));   // 底暗面
  c.fillRect(x + w - Math.max(1.6, w * 0.14), y, Math.max(1.6, w * 0.14), h); // 右暗面
  c.fillStyle = shade(col, 26);
  c.fillRect(x, y, w, Math.max(1.6, h * 0.12));                               // 顶高光
  c.strokeStyle = OUTLINE; c.lineWidth = 1.3;
  c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}

/* chibi 头（方块脑壳+帽/发+简笔表情），返回头顶中心供身体定位 */
function chibiHead(c, cx, topY, size, opt) {
  opt = opt || {};
  const s = size;                        // 头方块边长
  const x = cx - s / 2, y = topY;
  // 发/帽后层
  vblock(c, x - 1.5, y - 2, s + 3, s * 0.5 + 3, opt.hair || BLUE, opt.hairD || BLUE_D);
  // 脸
  vblock(c, x, y + s * 0.28, s, s * 0.72, SKIN, SKIN_D);
  // 刘海（帽檐下露出的发块）
  c.fillStyle = opt.hair || BLUE; c.strokeStyle = OUTLINE; c.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    c.fillRect(x + 1 + i * (s / 4), y + s * 0.24, s / 4 - 1.5, 4);
  }
  // 帽檐（向前）
  vblock(c, x + s * 0.55, y + s * 0.18, s * 0.62, 3.5, opt.hair || BLUE, opt.hairD || BLUE_D);
  // 眼睛：眯眯眼（高兴）或竖点（专注）
  c.strokeStyle = '#3a2a2a'; c.lineWidth = 1.4;
  const ey = y + s * 0.62, ex = s * 0.22;
  if (opt.eyes === 'dot') {
    c.fillStyle = '#3a2a2a';
    c.fillRect(cx - ex - 1.4, ey - 2, 2.8, 4.4);
    c.fillRect(cx + ex - 1.4, ey - 2, 2.8, 4.4);
  } else {  // ^ ^ 眯眯眼
    arc(c, cx - ex, ey + 1, 2.6, Math.PI * 1.15, Math.PI * 1.85);
    arc(c, cx + ex, ey + 1, 2.6, Math.PI * 1.15, Math.PI * 1.85);
  }
  // 腮红
  c.fillStyle = BLUSH;
  c.fillRect(cx - s * 0.34, ey + 2.5, 3, 1.8);
  c.fillRect(cx + s * 0.34 - 3, ey + 2.5, 3, 1.8);
}
function arc(c, x, y, r, a0, a1) { c.beginPath(); c.arc(x, y, r, a0, a1); c.stroke(); }

/* ---------- 投手 chibi ----------
 * pose.phase: 'idle'|'set'|'lift'|'stride'|'release'|'follow'
 * 手臂为离散体块位置（voxel 味），不用旋转：down→up→back→throw→follow
 */
function drawPitcher(c, x, y, pose, mirror) {
  let legLift = 0, stride = 0, arm = 'down', lean = 0;
  switch (pose.phase) {
    case 'set':    arm = 'down'; break;
    case 'lift':   legLift = Math.sin(pose.t * Math.PI); arm = 'up'; lean = -legLift * 1.5; break;
    case 'stride': stride = pose.t; arm = 'back'; lean = 1; break;
    case 'release':stride = 1; arm = 'throw'; lean = 1.6; break;
    case 'follow': stride = 1; arm = 'follow'; lean = 2; break;
    default:       arm = 'down'; lean = Math.sin(pose.t * 4) * 0.4;
  }
  c.save();
  c.translate(x, y);
  if (mirror) c.scale(-1, 1);            // v1.6：左投镜像
  c.rotate(lean * 0.045);

  const feetY = 0;
  /* 双腿改两段式（髋→膝→踝，圆头描边），抬腿时屈膝高抬、小腿下垂，跨步时前伸落地 */
  let kx, ky, fx2, fy2;
  if (stride > 0.02) {                  // 跨步/出手/随挥：右腿前跨落地
    kx = 3.5 + 7 * stride; ky = feetY - 7 + 6 * stride;
    fx2 = 3.5 + 11 * stride; fy2 = feetY;
  } else {                              // 站立~抬腿：右腿屈膝高抬
    kx = 3.5 + 7 * legLift; ky = feetY - 7 - 5 * legLift;
    fx2 = kx + 2; fy2 = ky + 6.5;
  }
  c.lineCap = 'round';
  // 支撑腿（左，微屈）
  c.strokeStyle = UNI_D; c.lineWidth = 6.5;
  c.beginPath(); c.moveTo(-3.5, feetY - 13); c.lineTo(-4.5, feetY - 7); c.lineTo(-5.5, feetY); c.stroke();
  c.strokeStyle = UNI; c.lineWidth = 4.5;
  c.beginPath(); c.moveTo(-3.5, feetY - 13); c.lineTo(-4.5, feetY - 7); c.lineTo(-5.5, feetY); c.stroke();
  // 动力腿（右）
  c.strokeStyle = UNI_D; c.lineWidth = 6.5;
  c.beginPath(); c.moveTo(3.5, feetY - 13); c.lineTo(kx, ky); c.lineTo(fx2, fy2); c.stroke();
  c.strokeStyle = UNI; c.lineWidth = 4.5;
  c.beginPath(); c.moveTo(3.5, feetY - 13); c.lineTo(kx, ky); c.lineTo(fx2, fy2); c.stroke();
  // 膝盖骨点 + 双脚（圆头小掌，不用 vblock——描边方盒在远处像黑框）
  c.fillStyle = UNI_D; c.beginPath(); c.arc(kx, ky, 1.6, 0, Math.PI * 2); c.fill();
  for (const [fx3, fy3] of [[-5.5, feetY], [fx2, fy2]]) {
    c.fillStyle = BLUE;
    c.beginPath(); c.ellipse(fx3 + 0.8, fy3 - 0.8, 3.4, 2.1, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f0ead8';                                            // 白鞋头
    c.beginPath(); c.ellipse(fx3 + 2.2, fy3 - 0.8, 1.5, 1.4, 0, 0, Math.PI * 2); c.fill();
  }
  // 躯干（道奇白 + 蓝袖线）
  vblock(c, -8, feetY - 27, 16, 15, UNI, UNI_D);
  c.fillStyle = BLUE; c.fillRect(-8, feetY - 27, 16, 2.6);        // 领口蓝条
  c.fillStyle = '#c0392b'; c.fillRect(-8, feetY - 14.5, 16, 1.6); // 腰线红细条
  c.fillStyle = BLUE; c.font = 'bold 7px monospace'; c.textAlign = 'center';
  c.save(); if (mirror) c.scale(-1, 1);      // 背号不镜像（否则数字反了）
  c.fillText('17', 0, feetY - 18);
  c.restore();
  c.textAlign = 'left';
  // 手臂（离散体块）
  if (arm === 'up') {          // 抬腿时手套举胸前
    vblock(c, -13, feetY - 30, 5, 8, UNI, UNI_D);
    vblock(c, -15, feetY - 34, 7, 7, '#7a5230', '#5e3f24');        // 手套
  } else if (arm === 'back') { // 挥臂后摆
    vblock(c, 8, feetY - 32, 5, 10, UNI, UNI_D);
    vblock(c, 10, feetY - 36, 5, 5, SKIN, SKIN_D);
    vblock(c, -12, feetY - 26, 5, 6, '#7a5230', '#5e3f24');
  } else if (arm === 'throw') {// 出手前伸
    vblock(c, 8, feetY - 33, 11, 5, UNI, UNI_D);
    vblock(c, 18, feetY - 34, 5, 5, SKIN, SKIN_D);
  } else if (arm === 'follow') {// 随挥横过身体
    vblock(c, -10, feetY - 32, 12, 5, UNI, UNI_D);
    vblock(c, -14, feetY - 33, 5, 5, SKIN, SKIN_D);
  } else {                     // 下垂/手套在前
    vblock(c, -12, feetY - 26, 5, 8, UNI, UNI_D);
    vblock(c, -14, feetY - 20, 7, 7, '#7a5230', '#5e3f24');
    vblock(c, 8, feetY - 26, 5, 8, UNI, UNI_D);
    vblock(c, 8.5, feetY - 19, 4.6, 4.6, SKIN, SKIN_D);
  }
  // 头
  chibiHead(c, 0, feetY - 47, 15, { eyes: 'dot', hair: BLUE, hairD: BLUE_D });
  c.restore();

  // 出手闪光 + 出手瞬间手里的球
  if (pose.phase === 'release' && pose.t < 0.15) {
    const flashX = x + (mirror ? -20 : 20);
    c.fillStyle = 'rgba(255,255,255,' + Math.max(0, 0.5 - pose.t * 3.2) + ')';
    c.beginPath(); c.arc(flashX, y - 32, 5 + pose.t * 34, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.strokeStyle = OUTLINE; c.lineWidth = 1;
    c.beginPath(); c.arc(flashX + (mirror ? -1 : 1), y - 32, 3.4, 0, Math.PI * 2); c.fill(); c.stroke();
  }
}

/* ---------- 打者 chibi（右打） ---------- */
function drawBatter(c, bx, by, pose, mirror) {
  const swing = pose.phase === 'swing' ? easeOut(pose.t) : (pose.phase === 'follow' ? 1 : 0);
  const load = pose.phase === 'swing' ? Math.sin(Math.min(pose.t * 2.4, 1) * Math.PI) : 0;
  c.save();
  c.translate(bx + load * 2.5, by);
  if (mirror) c.scale(-1, 1);            // v1.6：左打镜像（站另一侧打击区）

  const feetY = 0;
  // 腿（微蹲开立）+ 髋部球裤块（连接躯干与双腿，防大倍率下腰部断开）
  vblock(c, -8, feetY - 15, 16, 4, UNI, UNI_D);
  vblock(c, -8, feetY - 13, 5.5, 13, UNI, UNI_D);
  vblock(c, 3 + load * 2, feetY - 13, 5.5, 13, UNI, UNI_D);
  vblock(c, -9, feetY - 3, 7, 3, BLUE, BLUE_D);
  vblock(c, 2 + load * 2, feetY - 3, 7, 3, BLUE, BLUE_D);
  /* 触击姿态（v1.7b）：pose.t = 0(正常举棒)→1(平棒前伸) 的混合系数
   * 核心是棒绕手点从竖直旋转到水平，身体微转——进出都有动画 */
  if (pose.phase === 'bunt') {
    const t = easeOut(Math.max(0, Math.min(1, pose.t)));
    c.save();
    c.translate(0, feetY - 13); c.rotate(-0.2 * t);           // 躯干微转
    vblock(c, -7, -14, 14, 14, UNI, UNI_D);
    c.fillStyle = BLUE; c.fillRect(-7, -14, 14, 2.6);
    c.restore();
    chibiHead(c, -3 * t, feetY - 35, 15, { eyes: 'dot', hair: BLUE, hairD: BLUE_D });
    const px = 7, py = feetY - 30;                            // 手点（举棒时的握点）
    c.save();
    c.translate(px, py);
    c.rotate(-1.45 * t);                                      // 棒从竖直旋到朝 Plate 水平
    vblock(c, -1.7, -17.5, 3.4, 17.5, '#caa15a', '#a37f42');
    c.restore();
    vblock(c, px - 4, py - 2.2, 5, 4.6, SKIN, SKIN_D);        // 上手
    vblock(c, px + 1, py - 1, 5, 4.6, SKIN, SKIN_D);          // 下手
    c.restore();
    return;
  }
  // 躯干
  c.save();
  c.translate(0, feetY - 13); c.rotate(swing * 0.28 + load * 0.06);
  vblock(c, -7, -14, 14, 14, UNI, UNI_D);
  c.fillStyle = BLUE; c.fillRect(-7, -14, 14, 2.6);
  // 手臂 + 球棒（离散三段，随挥姿态变换）
  const batAngle = swing < 0.35 ? 'up' : (swing < 0.8 ? 'level' : 'follow');
  if (batAngle === 'up') {
    vblock(c, 3, -16, 5, 6, UNI, UNI_D);            // 肩块（连接躯干与手臂，防大倍率下断臂感）
    vblock(c, 5, -13, 5, 9, UNI, UNI_D);
    vblock(c, 6, -18, 4.6, 5, SKIN, SKIN_D);
    vblock(c, 8, -26, 3.2, 9, '#caa15a', '#a37f42');
    vblock(c, 8.6, -34, 2.6, 8, '#caa15a', '#a37f42');
  } else if (batAngle === 'level') {
    vblock(c, 5, -11, 9, 5, UNI, UNI_D);
    vblock(c, 13, -12, 5, 4.6, SKIN, SKIN_D);
    vblock(c, 17, -13.5, 12, 3.4, '#caa15a', '#a37f42');
    vblock(c, 28, -14, 10, 2.8, '#caa15a', '#a37f42');
  } else {
    vblock(c, -12, -12, 10, 5, UNI, UNI_D);
    vblock(c, -17, -13, 5, 4.6, SKIN, SKIN_D);
    vblock(c, -26, -12, 10, 3.2, '#caa15a', '#a37f42');
    vblock(c, -33, -11, 8, 2.6, '#caa15a', '#a37f42');
  }
  // 头（戴击球盔，眯眯眼自信脸）
  chibiHead(c, 0, -35, 15, { eyes: swing > 0 ? 'dot' : 'happy', hair: BLUE, hairD: BLUE_D });
  c.restore();
  c.restore();
}

/* ================= 球 ================= */
function drawBall(c, pos, trail) {
  // 地面影
  c.fillStyle = 'rgba(0,0,0,0.25)';
  const shY = 150 + (pos.y - 80) * 0.6;
  c.beginPath(); c.ellipse(pos.x, Math.min(shY, 252), 4 * pos.scale, 1.8, 0, 0, Math.PI * 2); c.fill();
  // 尾迹
  for (let i = 0; i < trail.length; i++) {
    const tp = trail[i], a = (i + 1) / trail.length;
    c.globalAlpha = a * 0.35; c.fillStyle = '#fff';
    const s = 1.5 + tp.scale * 2.4;
    c.beginPath(); c.arc(tp.x, tp.y, s / 2, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
  // 球体 + 缝线（A2：按旋转方向倾斜——背旋 vs 前旋肉眼可辨）
  const r = 2 + pos.scale * 4;
  c.fillStyle = '#ffffff'; c.beginPath(); c.arc(pos.x, pos.y, r, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#c0392b'; c.lineWidth = 1;
  c.save();
  c.translate(pos.x, pos.y);
  c.rotate(pos.seam || 0);
  c.beginPath(); c.arc(-r * 0.3, 0, r * 0.55, -1.2, 1.2); c.stroke();
  c.beginPath(); c.arc(r * 0.3, 0, r * 0.55, Math.PI - 1.2, Math.PI + 1.2); c.stroke();
  c.restore();
}

/* ================= v2.0 The Show 打击视角：真透视投影 =================
 * 重做 v1.9（假变焦被用户否决）：世界坐标 → 屏幕坐标分段透视映射。
 * 参考 MLB The Show 26 打击视角截图构图：
 * 打者左前景全身(~76%屏高)、本垒小板底部居中、投手中央远景(~10%)被好球带框套住、
 * 外野墙+观众压在上 1/4、天空占顶部、 foul lines 由板角发散到墙脚。
 * 世界 y 锚点（smoothstep 插值），x 按深度缩放；判定物理不动，纯展示层。
 */
const SHOW_PROJ = [
  { wy: 214, sy: 244, s: 1.66 },   // 本垒板前（最近，屏幕底部——地面接触锚）
  { wy: 195, sy: 225, s: 1.35 },
  { wy: 160, sy: 195, s: 0.95 },
  { wy: 130, sy: 172, s: 0.66 },
  { wy: 100, sy: 155, s: 0.48 },   // 投手丘（参考图：投手脚在 ~57% 高）
  { wy: 70,  sy: 130, s: 0.38 },
  { wy: 56,  sy: 118, s: 0.32 },   // 外野墙脚（s 单调递减，地面线平滑收敛）
];
function showProj(wx, wy) {
  wy = Math.max(56, Math.min(214, wy));
  let i = 0;
  while (i < SHOW_PROJ.length - 2 && wy < SHOW_PROJ[i + 1].wy) i++;
  const a = SHOW_PROJ[i], b = SHOW_PROJ[i + 1];
  let u = (wy - a.wy) / (b.wy - a.wy);
  u = u * u * (3 - 2 * u);
  const s = a.s + (b.s - a.s) * u;
  return { x: 240 + (wx - 240) * s, y: a.sy + (b.sy - a.sy) * u, s };
}
/* 世界坐标四边形（4 角投影 + 填充/描边） */
function showQuad(c, pts, fill, stroke, lw) {
  const q = pts.map(p => showProj(p[0], p[1]));
  c.beginPath(); c.moveTo(q[0].x, q[0].y);
  for (let i = 1; i < 4; i++) c.lineTo(q[i].x, q[i].y);
  c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1.2; c.stroke(); }
  return q;
}

/* 球（透视版：越近越大，缝线旋向保留） */
function drawBallShow(c, pos, trail) {
  for (let i = 0; i < trail.length; i++) {
    const tp = trail[i], a = (i + 1) / trail.length;
    const p = showProj(tp.x, tp.y);
    c.globalAlpha = a * 0.35; c.fillStyle = '#fff';
    c.beginPath(); c.arc(p.x, p.y, Math.max(1, (1.5 + tp.scale * 2.4) * 0.5 * p.s), 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
  const p = showProj(pos.x, pos.y);
  const r = Math.max(2.6, (2 + pos.scale * 4) * p.s * 1.1);
  c.fillStyle = '#ffffff'; c.beginPath(); c.arc(p.x, p.y, r, 0, Math.PI * 2); c.fill();
  c.strokeStyle = OUTLINE; c.lineWidth = 1.2;              // 深描边：白球在亮草皮上也清晰
  c.beginPath(); c.arc(p.x, p.y, r, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = '#c0392b'; c.lineWidth = 1;
  c.save();
  c.translate(p.x, p.y); c.rotate(pos.seam || 0);
  c.beginPath(); c.arc(-r * 0.3, 0, r * 0.55, -1.2, 1.2); c.stroke();
  c.beginPath(); c.arc(r * 0.3, 0, r * 0.55, Math.PI - 1.2, Math.PI + 1.2); c.stroke();
  c.restore();
}

/* BIP 击球弹道（透视版：地面走投影，弧高按深度缩放） */
function drawHitBallShow(c, h) {
  const u = h.t / h.dur;
  /* v2.8：滚地球多段弹跳（与俯视同一 hops 数据，投影+阴影） */
  let gxf, gyf, ht;
  if (h.hops) {
    let s = h.hops[h.hops.length - 1];
    for (const seg of h.hops) { if (u <= seg.t1) { s = seg; break; } }
    const v = s.t1 > s.t0 ? Math.min(1, (u - s.t0) / (s.t1 - s.t0)) : 1;
    const f = s.f0 + (s.f1 - s.f0) * v;
    gxf = h.sx + (h.lx - h.sx) * f; gyf = h.sy + (h.ly - h.sy) * f;
    ht = Math.sin(v * Math.PI) * s.peak;
  } else {
    gxf = h.sx + (h.lx - h.sx) * u; gyf = h.sy + (h.ly - h.sy) * u;
    ht = Math.sin(u * Math.PI) * h.peak;
  }
  const g = showProj(gxf, gyf);
  const x = g.x, y = g.y - ht * g.s * 0.9;
  const r = Math.max(2, (4 - u * 1.5) * g.s);
  c.fillStyle = 'rgba(0,0,0,0.28)';
  c.beginPath(); c.ellipse(g.x, g.y, r * 1.05, r * 0.45, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(192,57,43,0.8)'; c.lineWidth = 1;
  c.beginPath(); c.arc(x, y, r, 0.4, 2.2); c.stroke();
  if (h.settled) {
    const L = showProj(h.lx, h.ly);
    if (!h.bip) {
      c.fillStyle = 'rgba(220,220,220,0.65)';
      c.beginPath(); c.arc(L.x, L.y, 2.2, 0, Math.PI * 2); c.fill();
    } else if (h.bip.outcome === 'homerun') {
      c.fillStyle = ['#ffd24d', '#ff5340', '#5fb8ff'][(h.after / 90 | 0) % 3];
      for (let k = 0; k < 6; k++) {
        const a = k * 1.05 + h.after / 240;
        c.beginPath(); c.arc(L.x + Math.cos(a) * 9, L.y + Math.sin(a) * 9, 2, 0, Math.PI * 2); c.fill();
      }
    } else if (h.bip.outcome === 'foul') {
      c.fillStyle = 'rgba(200,200,200,0.5)';
      c.beginPath(); c.arc(L.x, L.y, 3, 0, Math.PI * 2); c.fill();
    } else if (isOut(h.bip.outcome)) {
      c.strokeStyle = '#ff5340'; c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(L.x - 4, L.y - 4); c.lineTo(L.x + 4, L.y + 4);
      c.moveTo(L.x + 4, L.y - 4); c.lineTo(L.x - 4, L.y + 4);
      c.stroke();
    } else {
      c.strokeStyle = '#5fd97a'; c.lineWidth = 1.6;
      c.beginPath(); c.arc(L.x, L.y, 5, 0, Math.PI * 2); c.stroke();
    }
  }
}

/* 打击视角整场（屏幕空间自绘，替代世界层） */
function drawShowScene(c, S) {
  /* --- 天空（0..96，夜场；参考图天空+看台占上 42%） + 灯光塔 --- */
  const sky = c.createLinearGradient(0, 0, 0, 96);
  sky.addColorStop(0, '#0b0a26'); sky.addColorStop(0.6, '#1a1140'); sky.addColorStop(1, '#2a1a52');
  c.fillStyle = sky; c.fillRect(0, 0, R.W, 96);
  for (const lx of [60, 190, 290, 420]) {
    const glow = c.createRadialGradient(lx, 10, 2, lx, 10, 30);
    glow.addColorStop(0, 'rgba(255,236,190,0.5)'); glow.addColorStop(1, 'rgba(255,236,190,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(lx, 10, 30, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#22304e'; c.fillRect(lx - 1, 10, 2, 26);
    c.fillStyle = '#3a4d6e'; c.fillRect(lx - 7, 4, 14, 6);
    c.fillStyle = 'rgba(255,248,224,0.95)'; c.fillRect(lx - 6, 5, 12, 3.6);
  }
  /* --- 观众席（40..92） + 外野墙（96..114） --- */
  c.fillStyle = '#0e1730'; c.fillRect(0, 40, R.W, 52);
  for (const p of R.crowd) {
    const cy = 44 + (p.y % 36);
    c.globalAlpha = 0.5 + 0.4 * Math.sin(S.timeMs / 420 + p.ph);
    c.fillStyle = p.c;
    c.fillRect(p.x | 0, cy | 0, 2, 3);
  }
  c.globalAlpha = 1;
  c.fillStyle = '#26354f'; c.fillRect(0, 92, R.W, 4);
  c.fillStyle = '#12325e'; c.fillRect(0, 96, R.W, 18);
  c.fillStyle = '#0d2547'; c.fillRect(0, 96, R.W, 2);
  c.font = 'bold 10px monospace'; c.textAlign = 'center';
  c.fillStyle = '#f4f4f4'; c.fillText('LA', 42, 109);
  c.fillStyle = '#8fb7e8'; c.fillText('DODGERS', 112, 109);
  c.fillStyle = '#e8c33d'; c.fillText('395', 430, 109);
  c.textAlign = 'left';

  /* --- 外野草皮（114 起补满到屏底——红土弧两侧不再露黑底，v2.7） --- */
  const grass = c.createLinearGradient(0, 114, 0, 175);
  grass.addColorStop(0, '#1a4a2b'); grass.addColorStop(1, '#2a7040');
  c.fillStyle = grass; c.fillRect(0, 114, R.W, R.H - 114);
  /* 剪草条纹（近宽远窄） */
  const bands = [114, 120, 127, 135, 144, 154, 165];
  for (let i = 0; i < bands.length - 1; i += 2) {
    c.fillStyle = 'rgba(255,255,255,0.05)';
    c.fillRect(0, bands[i], R.W, bands[i + 1] - bands[i]);
  }

  /* --- 本垒红土大区（参考图：底部 ~40% 全是 home dirt，草弧线 168 起） --- */
  c.fillStyle = '#8f6a46';
  poly(c, [[0, 270], [0, 210], [90, 180], [240, 166], [390, 180], [480, 210], [480, 270]]);
  c.fillStyle = '#9a7350';
  poly(c, [[30, 270], [30, 228], [130, 198], [240, 186], [350, 198], [450, 228], [450, 270]]);

  /* --- 内野红土钻石（v2.9 屏幕空间：foul lines 锚定 1B/3B，内野铺满两线楔区） ---
     右线 y=322.4-0.31x（过 rca），左线 y=173.6+0.31x；土缘过 1B 外侧（真实土弧 95ft 大于 90ft 垒距），
     2B(240,126) 在投手丘（屏 155）正上方、好球带面板（顶 130）之上 */
  c.fillStyle = '#8f6a46';
  poly(c, [[240, 247], [476, 173], [340, 144], [240, 136], [140, 144], [4, 173]]);
  c.fillStyle = '#9a7350';
  poly(c, [[240, 247], [420, 190], [330, 160], [240, 150], [150, 160], [60, 190]]);

/* --- foul lines：实测参考图 slope=∓0.31 直线，过本垒两角穿屏而出 --- */
  const M_LINE = 0.31;
  const rca = showProj(249, 212), lca = showProj(231, 212);
  c.strokeStyle = 'rgba(240,234,216,0.75)'; c.lineWidth = 1.4;
  line(c, lca.x, lca.y, 0, lca.y - M_LINE * lca.x);
  line(c, rca.x, rca.y, R.W, rca.y - M_LINE * (R.W - rca.x));
  c.fillStyle = '#e8c33d';
  c.fillRect(1.5, lca.y - M_LINE * lca.x - 6, 2, 40);
  c.fillRect(R.W - 3.5, rca.y - M_LINE * (R.W - rca.x) - 6, 2, 40);

  /* --- 一/二/三垒包（v2.9 屏幕空间定点：1B/3B 在 foul lines 上，与俯视同拓扑） --- */
  for (const b of [[459, 180, 6], [240, 126, 7], [21, 180, 6]]) {
    const hw = b[2], vh = hw * 0.42;   // 低机位看垒包：横向宽纵向扁
    c.fillStyle = '#f0ead8';
    poly(c, [[b[0], b[1] - vh], [b[0] + hw, b[1]], [b[0], b[1] + vh], [b[0] - hw, b[1]]]);
  }

  /* --- 投手丘 + 投手（~57% 高，远景小） --- */
  const mp = showProj(240, 100);
  c.fillStyle = '#9a7350';
  c.beginPath(); c.ellipse(mp.x, mp.y + 2, 20 * mp.s + 8, 7 * mp.s + 3, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#f0ead8'; c.fillRect(mp.x - 3.5 * mp.s, mp.y - 1.2, 7 * mp.s, 2.2);
  c.save(); c.translate(mp.x, mp.y); c.scale(mp.s, mp.s);
  drawPitcher(c, 0, 0, pitcherPose(), S.pitcherL);
  c.restore();

  /* --- 打击区框（世界四角投影） --- */
  showQuad(c, [[210, 196], [224, 196], [224, 220], [210, 220]], null, 'rgba(240,234,216,0.85)', 1);
  showQuad(c, [[256, 196], [270, 196], [270, 220], [256, 220]], null, 'rgba(240,234,216,0.85)', 1);
  /* 本垒板（比俯视大，参考图板宽 ~8% 屏宽） */
  const pp = showProj(240, 211);
  c.fillStyle = '#f0ead8';
  poly(c, [
    [pp.x - 10, pp.y - 2.5], [pp.x + 10, pp.y - 2.5],
    [pp.x + 7, pp.y + 2], [pp.x, pp.y + 4], [pp.x - 7, pp.y + 2],
  ]);

  /* --- 好球带框 = 悬浮在投手深度的瞄准框（参考图：框套住投手，下缘在投手脚下方，不贴本垒） --- */
  const zhw = 26, zcx = 240, ztop = 130, zbot = 192;
  const zq = [
    { x: zcx - zhw, y: zbot }, { x: zcx + zhw, y: zbot },
    { x: zcx + zhw - 3, y: ztop }, { x: zcx - zhw + 3, y: ztop },
  ];
  c.fillStyle = 'rgba(255,255,255,0.09)';
  c.beginPath(); c.moveTo(zq[0].x, zq[0].y);
  for (let i = 1; i < 4; i++) c.lineTo(zq[i].x, zq[i].y);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.78)'; c.lineWidth = 1.7; c.stroke();
  /* 3×3 九宫格（与俯视 ZONE 一致：1/3、2/3 处） */
  c.strokeStyle = 'rgba(255,255,255,0.62)'; c.lineWidth = 1.3;
  c.beginPath();
  for (const f of [-1 / 3, 1 / 3]) {
    c.moveTo(zcx + zhw * f, ztop); c.lineTo(zcx + zhw * f, zbot);
    c.moveTo(zcx - zhw + 1.5, (ztop + zbot) / 2 + (zbot - ztop) * f / 2);
    c.lineTo(zcx + zhw - 1.5, (ztop + zbot) / 2 + (zbot - ztop) * f / 2);
  }
  c.stroke();

  /* --- 球 + 尾迹 --- */
  if (S.state === 'flight') drawBallShow(c, ballPos(S.pitch, S.ballT), S.trail);

  /* --- 位移展开幽灵圈（投影版） --- */
  if (S.ghost && S.timeMs < S.ghost.until) {
    const g = showProj(S.ghost.x, S.ghost.y);
    const a = 0.55 * (1 - (S.timeMs - (S.ghost.until - 90)) / 90);
    c.strokeStyle = 'rgba(127,216,255,' + Math.max(0, a) + ')';
    c.lineWidth = 2;
    c.beginPath(); c.arc(g.x, g.y, 9 * g.s, 0, Math.PI * 2); c.stroke();
    if (S.ghost.down) {
      c.fillStyle = 'rgba(127,216,255,' + Math.max(0, a * 0.7) + ')';
      c.beginPath(); c.moveTo(g.x - 4, g.y + 12 * g.s); c.lineTo(g.x + 4, g.y + 12 * g.s);
      c.lineTo(g.x, g.y + 18 * g.s); c.closePath(); c.fill();
    }
  }

  /* --- 落点标记（绿=好球 红=坏球） --- */
  if (S.spot && S.spot.ttl > 0) {
    const sp = showProj(S.spot.x, S.spot.y);
    const r = 6 * sp.s;
    c.globalAlpha = Math.min(1, S.spot.ttl / 300);
    c.strokeStyle = S.spot.strike ? '#5fd97a' : '#ff5340'; c.lineWidth = 1.6;
    c.beginPath(); c.arc(sp.x, sp.y, r, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(sp.x - 1.5 * r, sp.y); c.lineTo(sp.x + 1.5 * r, sp.y);
    c.moveTo(sp.x, sp.y - 1.5 * r); c.lineTo(sp.x, sp.y + 1.5 * r); c.stroke();
    c.globalAlpha = 1;
  }

  /* --- K 红框（套好球带面板） --- */
  if (S.kOverlay > 0) {
    const a = Math.min(1, S.kOverlay / 1400) * (0.55 + 0.45 * Math.sin(S.timeMs / 55));
    c.strokeStyle = 'rgba(255,83,64,' + Math.abs(a) + ')'; c.lineWidth = 3;
    c.beginPath();
    c.moveTo(zq[0].x - 4, zq[0].y + 4); c.lineTo(zq[1].x + 4, zq[1].y + 4);
    c.lineTo(zq[2].x + 4, zq[2].y - 4); c.lineTo(zq[3].x - 4, zq[3].y - 4);
    c.closePath(); c.stroke();
    c.font = 'bold 11px monospace'; c.textAlign = 'center'; c.fillStyle = 'rgba(255,83,64,' + Math.abs(a) + ')';
    c.fillText('K', zq[1].x + 12, zq[1].y - 6);
    c.textAlign = 'left';
  }

  /* --- PCI（投影显示；越界压边 + 指向箭头，操作手感不变） --- */
  if (S.showPCI) {
    const pr = showProj(S.pciX, S.pciY);
    let px = pr.x, py = pr.y;
    const off = px < 14 || px > R.W - 14 || py < 68 || py > R.H - 8;
    if (off) {
      px = Math.max(14, Math.min(R.W - 14, px));
      py = Math.max(68, Math.min(R.H - 8, py));
    }
    const p = 0.85 + 0.15 * Math.sin(S.timeMs / 160);
    c.strokeStyle = '#ff5340'; c.lineWidth = 1.4;
    c.beginPath(); c.arc(px, py, 8 * p, 0, Math.PI * 2); c.stroke();
    line(c, px - 12 * p, py, px + 12 * p, py);
    line(c, px, py - 12 * p, px, py + 12 * p);
    c.fillStyle = '#ff5340'; c.beginPath(); c.arc(px, py, 1.6, 0, Math.PI * 2); c.fill();
    if (off) {
      const ang = Math.atan2(pr.y - py, pr.x - px);
      const ax = px + Math.cos(ang) * 18, ay = py + Math.sin(ang) * 18;
      c.fillStyle = '#ff5340';
      c.beginPath();
      c.moveTo(ax + Math.cos(ang) * 6, ay + Math.sin(ang) * 6);
      c.lineTo(ax + Math.cos(ang + 2.5) * 6, ay + Math.sin(ang + 2.5) * 6);
      c.lineTo(ax + Math.cos(ang - 2.5) * 6, ay + Math.sin(ang - 2.5) * 6);
      c.closePath(); c.fill();
    }
  }

  /* --- 打者前景（左 37.5%，全身 ~78% 屏高；左打镜像站右侧） --- */
  const bx0 = S.batterL ? 300 : 180;
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.beginPath(); c.ellipse(bx0, 264, 46, 7, 0, 0, Math.PI * 2); c.fill();
  c.save();
  c.translate(bx0, 273);
  c.scale(4.3, 4.3);
  if (S.swingT >= 0 && S.swingT < CFG.swingAnimMs) {
    for (const back of [50, 105]) {
      const tt = S.swingT - back;
      if (tt < 0) continue;
      c.globalAlpha = back === 50 ? 0.28 : 0.14;
      drawBatter(c, 0, 0, { phase: 'swing', t: tt / CFG.swingAnimMs }, S.batterL);
      c.globalAlpha = 1;
    }
  }
  drawBatter(c, 0, 0, batterPose(), S.batterL);
  c.restore();

  /* --- 蓄力条（左下角，避开右下导播台） --- */
  if (S.charging || S.chargeFlash > 0) {
    const bx = 56, by = 246, bw = 64, bh = 8;
    c.fillStyle = 'rgba(0,0,0,0.65)'; c.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    c.fillStyle = '#26436b'; c.fillRect(bx, by, bw, bh);
    const lo = BAT.chargeGreenLo * bw, hi = BAT.chargeGreenHi * bw;
    c.fillStyle = '#2fae5f'; c.fillRect(bx + lo, by, hi - lo, bh);
    c.fillStyle = S.charge > BAT.chargeGreenHi ? '#e8a33d' : '#fff';
    c.fillRect(bx + S.charge * bw - 1.5, by - 2, 3, bh + 4);
    c.font = '8px "Microsoft YaHei"'; c.fillStyle = '#9fb2c8';
    c.fillText('蓄力', bx + bw + 5, by + 8);
  }

  /* --- 开局引导箭头（指向本垒） --- */
  if (S.guide && !S.swungOnce && S.pitchCount <= 4) {
    const bob = Math.sin(S.timeMs / 200) * 4;
    c.fillStyle = '#e8a33d';
    c.beginPath();
    c.moveTo(pp.x - 7, 206 + bob); c.lineTo(pp.x + 7, 206 + bob); c.lineTo(pp.x, 215 + bob);
    c.closePath(); c.fill();
    c.font = 'bold 13px "Microsoft YaHei", sans-serif'; c.textAlign = 'center';
    c.fillStyle = 'rgba(255,255,255,' + (0.6 + 0.4 * Math.sin(S.timeMs / 260)) + ')';
    c.fillText('空格 按住蓄力，松开挥棒！', 195, 262);
    c.textAlign = 'left';
  }
}

/* ================= HUD ================= */
function drawHUD(c, S) {
  // 好球带框 + 3×3 格（打击视角由 drawShowScene 自绘投影版，这里只画俯视档）
  if (S.cam !== 'show') {
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.2;
    c.strokeRect(PLATE.x - ZONE.w / 2, PLATE.y - ZONE.h / 2, ZONE.w, ZONE.h);
    c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 1;
    for (const f of [-1 / 6, 1 / 6]) {
      line(c, PLATE.x - ZONE.w / 2, PLATE.y + ZONE.h * f, PLATE.x + ZONE.w / 2, PLATE.y + ZONE.h * f);
      line(c, PLATE.x + ZONE.w * f, PLATE.y - ZONE.h / 2, PLATE.x + ZONE.w * f, PLATE.y + ZONE.h / 2);
    }

    // PCI 光标（脉动圆环 + 十字）
    const p = 0.85 + 0.15 * Math.sin(S.timeMs / 160);
    c.strokeStyle = '#ff5340'; c.lineWidth = 1.4;
    c.beginPath(); c.arc(S.pciX, S.pciY, 8 * p, 0, Math.PI * 2); c.stroke();
    line(c, S.pciX - 12 * p, S.pciY, S.pciX + 12 * p, S.pciY);
    line(c, S.pciX, S.pciY - 12 * p, S.pciX, S.pciY + 12 * p);
    c.fillStyle = '#ff5340'; c.beginPath(); c.arc(S.pciX, S.pciY, 1.6, 0, Math.PI * 2); c.fill();

    // 落点标记（每球投完后显示 900ms：绿=好球带内 红=坏球）
    if (S.spot && S.spot.ttl > 0) {
      c.globalAlpha = Math.min(1, S.spot.ttl / 300);
      c.strokeStyle = S.spot.strike ? '#5fd97a' : '#ff5340'; c.lineWidth = 1.6;
      c.beginPath(); c.arc(S.spot.x, S.spot.y, 6, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(S.spot.x - 9, S.spot.y); c.lineTo(S.spot.x + 9, S.spot.y);
      c.moveTo(S.spot.x, S.spot.y - 9); c.lineTo(S.spot.x, S.spot.y + 9); c.stroke();
      c.globalAlpha = 1;
    }
  }

  /* 格斗游戏式顶栏（参考 VUP FIGHT 对战 HUD）：
     左=打者卡（chibi头像+数据） 中=B/S/O 右=投手卡（出手后显示球种）
     打击视角隐藏——信息全部并入右下角导播台（drawScorebug） */
  if (S.cam !== 'show') {
  // 左：打者卡
  hudPanel(c, 8, 8, 150, 40);
  chibiHead(c, 32, 14, 17, { eyes: 'happy', hair: BLUE, hairD: BLUE_D });
  c.font = 'bold 11px "Microsoft YaHei", monospace'; c.fillStyle = '#dfe8f2';
  c.fillText('打者', 52, 21);
  c.font = '9px monospace'; c.fillStyle = '#7f95ad';
  c.fillText(S.ab + '打 ' + S.hits + '安 ' + S.hrs + 'HR', 52, 32);
  c.fillText('AVG ' + avg(S.hits, S.ab), 104, 32);
  // 中：B/S/O
  c.textAlign = 'center';
  c.font = 'bold 10px "Microsoft YaHei"'; 
  const bsx = 190, sgx = 232, osx = 268;
  c.fillStyle = '#9fb2c8';
  c.fillText('BALL', bsx, 18); c.fillText('好球', sgx, 18); c.fillText('出局', osx, 18);
  c.textAlign = 'left';
  countDots(c, S.balls, 3, bsx - 12, 32, '#5fd97a');
  countDots(c, S.strikes, 2, sgx - 4, 32, '#e8c33d');
  countDots(c, S.outs, 2, osx - 4, 32, '#ff5340');
  c.textAlign = 'center'; c.font = '9px monospace'; c.fillStyle = '#7f95ad';
  c.fillText('K ' + S.ks, 232, 44);
  c.textAlign = 'left';
  // 右：投手卡
  hudPanel(c, R.W - 150, 8, 142, 40);
  chibiHead(c, R.W - 124, 14, 17, { eyes: 'dot', hair: BLUE, hairD: BLUE_D });
  c.font = 'bold 11px "Microsoft YaHei", monospace'; c.fillStyle = '#dfe8f2';
  c.fillText('投手', R.W - 104, 21);
  c.font = '9px monospace'; c.fillStyle = '#7f95ad';
  c.fillText(S.pitchNameTtl > 0 ? '这一球：' + S.pitchName : '准备中…', R.W - 104, 32);
  c.fillText('#17', R.W - 60, 32);
  }   // S.cam !== 'show' 顶栏结束

  // 判决横幅（带底色，主文案+规则依据副文案；打击视角挪右上区，避开面板/投手/打者）
  if (S.resultText && S.resultTtl > 0) {
    const a = Math.min(1, S.resultTtl / 400);
    const by = S.cam === 'show' ? 52 : 108;
    const bx = S.cam === 'show' ? 366 : 240;
    c.globalAlpha = a;
    c.font = 'bold 19px "Microsoft YaHei", sans-serif';
    const w = c.measureText(S.resultText).width + 36;
    c.fillStyle = 'rgba(5,10,22,0.78)';
    roundRect(c, bx - w / 2, by, w, S.resultSub ? 46 : 34, 6); c.fill();
    c.strokeStyle = S.resultColor || '#fff'; c.lineWidth = 1.4;
    roundRect(c, bx - w / 2, by, w, S.resultSub ? 46 : 34, 6); c.stroke();
    c.fillStyle = S.resultColor || '#fff'; c.textAlign = 'center';
    c.fillText(S.resultText, bx, by + 23);
    if (S.resultSub) {
      c.font = '10px "Microsoft YaHei", monospace'; c.fillStyle = '#cfd8e3';
      c.fillText(S.resultSub, bx, by + 38);
    }
    c.textAlign = 'left'; c.globalAlpha = 1;
  }

  // 球名闪现（出手瞬间帮助建立球种-球速联想）
  if (S.pitchNameTtl > 0) {
    c.globalAlpha = Math.min(1, S.pitchNameTtl / 350);
    c.font = 'bold 11px "Microsoft YaHei"'; c.fillStyle = '#8aa3c0'; c.textAlign = 'center';
    c.fillText(S.pitchName, 240, 66);
    c.textAlign = 'left'; c.globalAlpha = 1;
  }
}

/* 右下角导播台（scorebug，参考 MLB The Show 转播信息条）——打击视角专用
   v2.7：压缩为 164×48，计分行右侧加迷你垒包钻石（练习模式无跑者，空垒占位） */
function drawScorebug(c, S) {
  const bx = 308, by = 216, bw = 164, bh = 48;
  c.fillStyle = 'rgba(6,10,20,0.88)';
  roundRect(c, bx, by, bw, bh, 4); c.fill();
  c.strokeStyle = '#26436b'; c.lineWidth = 1;
  roundRect(c, bx + 0.5, by + 0.5, bw - 1, bh - 1, 4); c.stroke();
  c.strokeStyle = 'rgba(120,150,190,0.25)'; c.lineWidth = 1;
  line(c, bx + 4, by + 17, bx + bw - 4, by + 17);
  line(c, bx + 4, by + 33, bx + bw - 4, by + 33);
  /* 行1：打者（道奇蓝标） */
  c.fillStyle = BLUE; c.fillRect(bx + 4, by + 4, 2.5, 9);
  c.font = 'bold 8px "Microsoft YaHei"'; c.fillStyle = '#dfe8f2'; c.textAlign = 'left';
  c.fillText('打者', bx + 10, by + 12);
  c.font = '8px monospace'; c.fillStyle = '#9fb2c8';
  c.fillText(S.ab + '打' + S.hits + '安 ' + S.hrs + 'HR', bx + 36, by + 12);
  c.fillStyle = '#ffd24d'; c.textAlign = 'right';
  c.fillText('AVG ' + avg(S.hits, S.ab), bx + bw - 6, by + 12);
  c.textAlign = 'left';
  /* 行2：投手（红标）+ 当前球 */
  c.fillStyle = '#c0392b'; c.fillRect(bx + 4, by + 20, 2.5, 9);
  c.font = 'bold 8px "Microsoft YaHei"'; c.fillStyle = '#dfe8f2';
  c.fillText('投手 #17', bx + 10, by + 28);
  c.font = '8px monospace'; c.fillStyle = S.pitchNameTtl > 0 ? '#ffd24d' : '#9fb2c8';
  c.textAlign = 'right';
  c.fillText(S.pitchNameTtl > 0 ? '这一球:' + S.pitchName : '第' + S.pitchCount + '球', bx + bw - 6, by + 28);
  c.textAlign = 'left';
  /* 行3：B/S/O 计分点 + 迷你垒包钻石（The Show 式垒上跑者示意） */
  c.font = '7px "Microsoft YaHei"'; c.fillStyle = '#7f95ad';
  c.fillText('B', bx + 4, by + 44); c.fillText('S', bx + 50, by + 44); c.fillText('O', bx + 88, by + 44);
  countDots(c, S.balls, 3, bx + 12, by + 41, '#5fd97a');
  countDots(c, S.strikes, 2, bx + 58, by + 41, '#e8c33d');
  countDots(c, S.outs, 2, bx + 96, by + 41, '#ff5340');
  c.fillText('K ' + S.ks, bx + 122, by + 44);
  /* 迷你钻石：2B 在上，3B 左 1B 右（练习模式恒空垒） */
  const mx = bx + bw - 15, my = by + 38, r = 6.5;
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1;
  c.beginPath();
  c.moveTo(mx, my - r); c.lineTo(mx + r, my); c.lineTo(mx, my + r); c.lineTo(mx - r, my); c.closePath(); c.stroke();
  c.fillStyle = '#63809f';
  c.fillRect(mx - 1.6, my - r - 1.6, 3.2, 3.2);   // 二垒
  c.fillRect(mx - r - 1.6, my - 1.6, 3.2, 3.2);   // 三垒
  c.fillRect(mx + r - 1.6, my - 1.6, 3.2, 3.2);   // 一垒
}

/* 内野红土垒道（show 模式）：世界坐标分段采样折线，宽度随 s 收缩 */
function showDirtStrip(c, pts) {
  let prev = showProj(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const cur = showProj(pts[i][0], pts[i][1]);
    c.strokeStyle = 'rgba(143,106,70,0.92)';
    c.lineWidth = Math.max(2, 6.5 * (prev.s + cur.s) / 2);
    c.beginPath(); c.moveTo(prev.x, prev.y); c.lineTo(cur.x, cur.y); c.stroke();
    prev = cur;
  }
}

/* 本垒局部 HUD（v1.8 镜头系统：随相机变换——好球带/PCI/落点/蓄力条） */
function drawPlateHUD(c, S) {
  // 好球带框 + 3×3 格
  c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.2;
  c.strokeRect(PLATE.x - ZONE.w / 2, PLATE.y - ZONE.h / 2, ZONE.w, ZONE.h);
  c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 1;
  for (const f of [-1 / 6, 1 / 6]) {
    line(c, PLATE.x - ZONE.w / 2, PLATE.y + ZONE.h * f, PLATE.x + ZONE.w / 2, PLATE.y + ZONE.h * f);
    line(c, PLATE.x + ZONE.w * f, PLATE.y - ZONE.h / 2, PLATE.x + ZONE.w * f, PLATE.y + ZONE.h / 2);
  }
  // PCI 光标（脉动圆环 + 十字）
  const p = 0.85 + 0.15 * Math.sin(S.timeMs / 160);
  c.strokeStyle = '#ff5340'; c.lineWidth = 1.4;
  c.beginPath(); c.arc(S.pciX, S.pciY, 8 * p, 0, Math.PI * 2); c.stroke();
  line(c, S.pciX - 12 * p, S.pciY, S.pciX + 12 * p, S.pciY);
  line(c, S.pciX, S.pciY - 12 * p, S.pciX, S.pciY + 12 * p);
  c.fillStyle = '#ff5340'; c.beginPath(); c.arc(S.pciX, S.pciY, 1.6, 0, Math.PI * 2); c.fill();
  // 落点标记（绿=好球带内 红=坏球）
  if (S.spot && S.spot.ttl > 0) {
    c.globalAlpha = Math.min(1, S.spot.ttl / 300);
    c.strokeStyle = S.spot.strike ? '#5fd97a' : '#ff5340'; c.lineWidth = 1.6;
    c.beginPath(); c.arc(S.spot.x, S.spot.y, 6, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(S.spot.x - 9, S.spot.y); c.lineTo(S.spot.x + 9, S.spot.y);
    c.moveTo(S.spot.x, S.spot.y - 9); c.lineTo(S.spot.x, S.spot.y + 9); c.stroke();
    c.globalAlpha = 1;
  }
  // 蓄力条（打者右下）
  if (S.charging || S.chargeFlash > 0) {
    const bx = 296, by = 226, bw = 64, bh = 8;
    c.fillStyle = 'rgba(0,0,0,0.65)'; c.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    c.fillStyle = '#26436b'; c.fillRect(bx, by, bw, bh);
    const lo = BAT.chargeGreenLo * bw, hi = BAT.chargeGreenHi * bw;
    c.fillStyle = '#2fae5f'; c.fillRect(bx + lo, by, hi - lo, bh);
    c.fillStyle = S.charge > BAT.chargeGreenHi ? '#e8a33d' : '#fff';
    c.fillRect(bx + S.charge * bw - 1.5, by - 2, 3, bh + 4);
    c.font = '8px "Microsoft YaHei"'; c.fillStyle = '#9fb2c8';
    c.fillText('蓄力', bx - 26, by + 8);
  }
}

function drawDebug(c, S) {
  c.font = '9px monospace'; c.fillStyle = '#7fff9f';
  const rows = [
    'DEBUG  [1/2]时机窗±' + BAT.timingWindow.toFixed(2) + '  [3/4]PCI速' + CFG.pciSpeed.toFixed(0) + '  [5/6]FB球速',
    'state=' + S.state + ' t=' + (S.ballT ? S.ballT.toFixed(2) : '-') + ' q=' + (S.lastQ != null ? S.lastQ : '-'),
    S.statLine || '',
  ];
  rows.forEach((r, i) => c.fillText(r, 8, 234 + i * 10));
}

/* ---------- 小工具 ---------- */
function hudPanel(c, x, y, w, h) {
  c.fillStyle = 'rgba(5,10,22,0.75)'; roundRect(c, x, y, w, h, 5); c.fill();
  c.strokeStyle = '#26436b'; c.lineWidth = 1;
  roundRect(c, x + 0.5, y + 0.5, w - 1, h - 1, 5); c.stroke();
}
function countDots(c, n, max, x, y, color) {
  for (let i = 0; i < max; i++) {
    c.fillStyle = i < n ? color : '#2a3a55';
    c.beginPath(); c.arc(x + i * 9, y - 3.5, 3.2, 0, Math.PI * 2); c.fill();
  }
}
function avg(h, ab) { return ab ? (h / ab).toFixed(3).replace(/^0/, '') : '.000'; }
function poly(c, pts) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); c.fill(); }
function line(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
