/* ============================================================
 * pitch.js — 球种定义 + 飞行物理【纯函数，无 DOM 依赖】
 * v1.1（2026-11-21）：分辨率升级 320×180 → 480×270，坐标与散布同步 ×1.5
 * 判定相关的"时间"参数不变（timingWindow 是飞行进度比例，与分辨率无关）
 * ============================================================ */
'use strict';

/* 捕手视角坐标系：逻辑分辨率 480×270（canvas  backing 960×540）
 * 投手丘 (240, 96) → 本垒板平面 zone 中心 (240, 198)
 * breakY 为负 = 尾劲上飘（四缝线），为正 = 下坠（曲球）
 * 位移量在飞行 35% 之后按平方逐渐展开：真实旋转晚段生效 */
/* 球种全谱系 v1.6（8 种）：4 个速度档 × 4 种移动轴，每种在时长/轨迹/音效三维可辨
 * dur ms 越小越快；breakX>0 右移 breakY>0 下坠（负=上飘）
 * 变速球的欺骗性 = 轨迹像速球但飞行时长接近曲球；指叉 = 速球速度+本垒前骤降 */
const PITCH_ORDER = ['FB', 'SNK', 'FC', 'SL', 'SWP', 'CB', 'CH', 'SPL'];
const PITCH_DEFS = {
  FB:  { cn: '四缝线速球', short: '速球',   dur: 430, breakX:  0.0, breakY: -4.5, jitter: 20 },
  SNK: { cn: '伸卡球',   short: '伸卡',   dur: 445, breakX: -3.0, breakY:  9.0, jitter: 22 },
  FC:  { cn: '卡特球',   short: '卡特',   dur: 440, breakX:  6.0, breakY: -1.0, jitter: 20 },
  SL:  { cn: '滑球',     short: '滑球',   dur: 500, breakX: 13.0, breakY:  2.0, jitter: 22 },
  SWP: { cn: '横扫滑球', short: '横扫滑', dur: 545, breakX: 21.0, breakY:  3.0, jitter: 24 },
  CB:  { cn: '曲球',     short: '曲球',   dur: 630, breakX: -4.0, breakY: 15.0, jitter: 25 },
  CH:  { cn: '变速球',   short: '变速',   dur: 600, breakX: -7.0, breakY:  5.0, jitter: 25 },
  SPL: { cn: '指叉球',   short: '指叉',   dur: 470, breakX: -3.0, breakY: 16.0, jitter: 24 },
};
/* 同族球（外观相近，AI 避免连续投，玩家也需要区分梯度） */
const PITCH_FAMILY = { FB: 'fast', SNK: 'fast', FC: 'fast', SL: 'slide', SWP: 'slide', CB: 'break', CH: 'slow', SPL: 'break' };

/* Ego 难度体系 v1.5：setEgo(1..99) 线性插值（main.js 的滑条调用）
 * 注意命名 PITCH_CFG，避免与 main.js 的 CFG 冲突 */
const PITCH_CFG = { tuning: { timeK: 1.0, breakK: 1.0, aimK: 1.0 } };
function setEgo(v) {
  const t = Math.min(98, Math.max(0, v - 1)) / 98;
  const lerp = (a, b) => a + (b - a) * t;
  PITCH_CFG.tuning.timeK = lerp(1.12, 0.92);   // 低难度球更慢，高难度更快
  PITCH_CFG.tuning.breakK = lerp(0.75, 1.25);  // 低难度位移更小
  PITCH_CFG.tuning.aimK = lerp(1.7, 0.7);      // 低难度控球差（更多甜球），高难度贴边
}

/* AI 配球状态（模块级记忆 v1.5→v1.6）：有策略而非纯随机
 * 原则：同种不三连(硬规则)；同族不连投(×0.5)；变速球后接速差球；
 * 落后好球数时投控带球；两好球时投解决球（曲/横扫/指叉） */
let aiLastType = null, aiSameRun = 0;
function pickType(rng, balls, strikes) {
  const w = PITCHER_LEFT
    ? { FB: 0.18, SNK: 0.13, FC: 0.06, SL: 0.10, SWP: 0.17, CB: 0.12, CH: 0.12, SPL: 0.08 }   // 左投：横扫滑是招牌
    : { FB: 0.20, SNK: 0.13, FC: 0.12, SL: 0.15, SWP: 0.06, CB: 0.10, CH: 0.12, SPL: 0.08 };  // 右投：滑球/卡特更多
  if (aiSameRun >= 2 && aiLastType) w[aiLastType] = 0;      // 同种不三连（硬规则）
  if (aiLastType && PITCH_FAMILY[aiLastType] === 'fast') { w.FB *= 0.6; w.SNK *= 0.6; w.FC *= 0.6; }  // 同族不连投
  if (aiLastType === 'CH') { w.FB *= 1.4; w.SNK *= 1.4; w.SPL *= 1.4; }   // 变速球后接速差球
  if (balls >= 2) { w.FB *= 1.4; w.SNK *= 1.4; w.FC *= 1.4; }             // 落后好球数：控带球
  if (strikes === 2 && balls < 3) { w.CB *= 1.4; w.SWP *= 1.4; w.SPL *= 1.4; } // 两好球：解决球
  let total = 0; for (const k in w) total += w[k];
  let r = rng() * total;
  for (const k of PITCH_ORDER) { r -= w[k]; if (r <= 0) return k; }
  return 'FB';
}

const PLATE = { x: 240, y: 204 };          // 本垒板平面中心（好球带对齐本垒板正上方）
const MOUND = { x: 240, y: 100 };          // 投手丘中心
const ZONE  = { w: 46, h: 60 };            // 好球带视觉尺寸（px）

/* 生成一颗球：决定球种、目标落点（含偏离好球带的坏球）、出手点微移 */
/* 投手惯用手 v1.6：左投时横移方向镜像（滑球/横扫往反方向跑） */
let PITCHER_LEFT = false;
function setPitcherHanded(left) { PITCHER_LEFT = !!left; }

function makePitch(rng, balls, strikes) {
  rng = rng || Math.random;
  const type = pickType(rng, balls || 0, strikes || 0);
  if (type === aiLastType) aiSameRun++; else { aiLastType = type; aiSameRun = 1; }
  const def = PITCH_DEFS[type];
  const t = PITCH_CFG.tuning;
  const sgn = PITCHER_LEFT ? -1 : 1;
  const bx = def.breakX * t.breakK * sgn;   // 左投镜像横向位移
  const dur = def.dur * t.timeK + (rng() * 2 - 1) * def.jitter;

  // 目标落点：围绕好球带中心的高斯散布；约 30% 故意投坏球
  let tx = PLATE.x + gauss(rng) * 13.5 * t.aimK;
  let ty = PLATE.y + gauss(rng) * 16.5 * t.aimK;
  if (rng() < 0.30) {
    const ang = rng() * Math.PI * 2;
    const dist = (24 + rng() * 27) * t.aimK;
    tx = PLATE.x + Math.cos(ang) * dist * 1.2;
    ty = PLATE.y + Math.sin(ang) * dist;
  }
  // 无旋转理论落点（aim）= 实际落点 - 旋转位移，ballPos 再叠回去
  return {
    type, def, dur,
    aimX: tx - bx, aimY: ty - def.breakY * t.breakK,
    targetX: tx, targetY: ty,
    breakX: bx, breakY: def.breakY * t.breakK,
    sx: MOUND.x + (rng() * 2 - 1) * 5 + (PITCHER_LEFT ? -3.5 : 3.5),   // 出手点随惯用手偏移（左投从身体左侧出手）
    sy: MOUND.y - 14,
  };
}

/* 球在飞行进度 t (0→1) 时的位置与视觉大小。
 * 接近镜头时加速变大（平方律），营造"球朝脸上来"的压迫感 */
function ballPos(p, t) {
  const tt = Math.max(0, Math.min(t, 1.08));
  const k = Math.pow(Math.max(0, (tt - 0.35) / 0.65), 2);   // 旋转位移展开系数
  return {
    x: lerp(p.sx, p.aimX, tt) + p.breakX * k,
    y: lerp(p.sy, p.aimY, tt) + p.breakY * k,
    scale: 0.28 + 0.72 * Math.pow(Math.min(tt, 1), 1.7),
    broken: k,                                               // 调试：位移展开程度
    seam: (p.breakY <= 0 ? -1 : 1) * k * 4,                  // A2：背旋(速球)与前旋(曲球)缝线方向相反
  };
}

/* 落点是否进好球带（玩家不挥棒时的判决用） */
function inZone(p) {
  return Math.abs(p.targetX - PLATE.x) <= ZONE.w / 2 + 3 &&
         Math.abs(p.targetY - PLATE.y) <= ZONE.h / 2 + 3;
}

function lerp(a, b, t) { return a + (b - a) * t; }
function gauss(rng) {  // 近似正态：3 个均匀分布之和
  return (rng() + rng() + rng() - 1.5) * 1.15;
}

/* node 测试导出（浏览器中无 module，自然跳过） */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PITCH_DEFS, PITCH_ORDER, PITCH_CFG, setEgo, setPitcherHanded, PLATE, MOUND, ZONE, makePitch, ballPos, inZone };
}
