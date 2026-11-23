/* ============================================================
 * batting.js — 挥棒判定 + 击球物理（ball in play）【纯函数】
 * v1.4（2026-11-21）：结果不再由阈值直接分类，改为
 *   1) judgeSwing 算接触质量 → 初速/仰角/方向角（launch 参数）
 *   2) resolveBIP 用弹道物理（距离= f(初速,仰角)）+  fence/边线几何
 *      决定 界外/出局/一垒/二垒/HR——后台计算，界面只呈现结果
 * 铁律：接触标签（滚地/平飞/高飞）接触瞬间可见；最终裁定等球落地。
 * ============================================================ */
'use strict';

const BAT = {
  timingWeight: 0.55, pciWeight: 0.35, chargeWeight: 0.10,
  timingWindow: 0.13,        // ±t 容差，窗外=挥空
  pciRadius: 40,
  chargeGreenLo: 0.75, chargeGreenHi: 0.95,
  contactQuality: 0.30,      // 低于此 = 擦棒界外（foul tip）
};

/* 球场几何（英尺 → 判定用） */
const YARD = {
  fenceCenter: 398,          // 中外野墙
  fenceLine: 328,            // 边线墙角（随 spray 角线性插值）
  foulLineDeg: 47,           // 边线半角（屏幕透视角）
  distK: 6.3,               // 距离公式 dist_ft = distK * (exitVelo-40) * angleFactor
  g: 32.2,                   // ft/s²
};

/* 挥棒判定：返回接触类型与 launch 参数（不含最终落点裁定） */
function judgeSwing(pitch, tSwing, pciX, pciY, charge, rng) {
  rng = rng || Math.random;
  const pos = ballPos(pitch, tSwing);
  const timingErr = tSwing - 1.0;
  const pciDist = Math.hypot(pos.x - pciX, pos.y - pciY);
  const absErr = Math.abs(timingErr);

  let quality = 1.0
    - Math.min(absErr / BAT.timingWindow, 1) * BAT.timingWeight
    - Math.min(pciDist / BAT.pciRadius, 1) * BAT.pciWeight;
  let chargePenalty = 0;
  if (charge < BAT.chargeGreenLo) chargePenalty = (BAT.chargeGreenLo - charge) / BAT.chargeGreenLo;
  else if (charge > BAT.chargeGreenHi) chargePenalty = (charge - BAT.chargeGreenHi) / (1 - BAT.chargeGreenHi);
  quality -= chargePenalty * BAT.chargeWeight;
  quality = Math.max(0, Math.min(1, quality));

  // 挥空：时机离谱 或 PCI 完全够不到
  if (absErr > BAT.timingWindow * 1.15 || pciDist > BAT.pciRadius * 1.3) {
    return { kind: 'whiff', quality: r2(quality), timingErr: r2(timingErr), pciDist: Math.round(pciDist) };
  }
  // 擦棒界外：接触质量太低
  if (quality < BAT.contactQuality) {
    return { kind: 'foul', quality: r2(quality), timingErr: r2(timingErr), pciDist: Math.round(pciDist) };
  }

  // 接触 → launch 参数（v1.6：击球点决定弹道形状——打下缘飞、打上缘滚、中心扎实）
  const dy = pciY - pos.y;                                               // + = 棒打在球下半部（挑高）
  const dx = pciX - pos.x;                                               // + = 棒点在球右侧（推打）
  const velo = 70 + quality * 42 + (rng() - 0.5) * 8;                    // 击球初速 mph
  const launchAngle = clamp(6 + quality * 26 + (rng() - 0.5) * 10 + dy * 0.35, -8, 55);
  const dirOffset = dx / BAT.pciRadius + timingErr * 4;                  // -1 拉打 ~ +1 反打
  const spray = clamp(dirOffset * 38 + timingErr * 30, -65, 65);         // spray 角 °（负=左）
  return {
    kind: 'contact', quality: r2(quality), timingErr: r2(timingErr), pciDist: Math.round(pciDist),
    exitVelo: Math.round(velo), launchAngle: r2(launchAngle), spray: r2(spray),
  };
}

/* ball-in-play 物理裁定（后台，不显示数字）
 * @param j  judgeSwing 的 contact 结果
 * @param rng  可注入随机源（测试用）
 * @returns {outcome, traj:{velo,angle,spray,hang,dist,fence}} */
function resolveBIP(j, rng) {
  rng = rng || Math.random;
  const rad = j.launchAngle * Math.PI / 180;
  const angleFactor = 0.55 + 0.45 * Math.sin(2 * rad);                   // 45° 最优
  const dist = YARD.distK * (j.exitVelo - 40) * angleFactor;             // 飞行距离 ft
  const hang = 2 * (j.exitVelo * 1.467) * Math.sin(rad) / YARD.g;        // 滞空 s
  const fence = YARD.fenceCenter - (YARD.fenceCenter - YARD.fenceLine) * Math.min(Math.abs(j.spray) / YARD.foulLineDeg, 1);
  const traj = { velo: j.exitVelo, angle: j.launchAngle, spray: j.spray, hang: r2(hang), dist: Math.round(dist), fence: Math.round(fence) };

  // 1) 出边线 = 界外（看得见地飞出场）
  if (Math.abs(j.spray) > YARD.foulLineDeg) return { outcome: 'foul', traj };
  // 2) 过墙 = 本垒打
  if (dist > fence) return { outcome: 'homerun', traj };
  // 3) 滚地球（仰角 <14°）：内野处理，硬穿内野才安打
  if (j.launchAngle < 14) {
    const pHit = clamp((j.exitVelo - 88) / 55, 0.05, 0.42);
    return rng() < pHit ? { outcome: 'single', traj } : { outcome: 'out-grounder', traj };
  }
  // 4) 浅落点（<265ft，内外野手身前）：快落地的基本穿成安打；吊高的被站等接杀
  if (dist < 265) {
    if (hang > 2.6) return rng() < 0.7 ? { outcome: 'out-fly', traj } : { outcome: 'single', traj };
    return rng() < 0.12 ? { outcome: 'out-fly', traj } : { outcome: 'single', traj };
  }
  // 5) 深远高飞（滞空 >3s）：离墙 45ft 以外的 88% 被接杀；真正贴墙的才有长打价值
  if (hang > 3.0) {
    if (dist < fence - 45) return rng() < 0.88 ? { outcome: 'out-fly', traj } : { outcome: 'double', traj };
    return rng() < 0.45 ? { outcome: 'out-fly', traj } : { outcome: 'double', traj };
  }
  // 6) 中距离平飞：滞空短的难接——先判定接杀率，再分一/二垒（一垒为主）
  const pOut = hang < 1.8 ? 0.12 : 0.28;
  if (rng() < pOut) return { outcome: 'out-fly', traj };
  return rng() < 0.10 ? { outcome: 'double', traj } : { outcome: 'single', traj };
}

/* 接触瞬间的标签（球一出手就报，最终裁定等落地） */
function contactLabel(j) {
  if (j.launchAngle < 14) return { text: '滚地球！', color: '#8fb7e8' };
  if (j.launchAngle < 26) return { text: '平飞球！', color: '#5fd97a' };
  if (j.launchAngle < 40) return { text: '高飞球！', color: '#e8c33d' };
  return { text: '冲天炮…', color: '#e8a33d' };
}

const OUTCOME_CN = {
  'foul': '界外球', 'out-grounder': '内野滚地出局', 'out-fly': '接杀出局',
  'single': '一垒安打！', 'double': '二垒安打！', 'homerun': '本垒打！！',
};

/* 不挥棒的判决：球进带=好球，出带=坏球 */
function judgeTake(pitch) { return inZone(pitch) ? 'strike' : 'ball'; }

function isHit(o) { return o === 'single' || o === 'double' || o === 'homerun'; }
function isOut(o) { return o === 'out-grounder' || o === 'out-fly'; }

function r2(v) { return Math.round(v * 100) / 100; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/* 触击（短打）判定 v1.7：
 * 触击不是击打而是"吸收"——球不飞，轻跳/前滚后在 10-25 英尺内死掉
 * 时机窗口比挥棒窄（不能蓄力补偿），PCI 只做软度微调与方向
 * 质量分层：漏接(miss)→界外(foulbunt)→牺牲触击(sac-bunt)→触击安打(bunt-single，需时机完美+守备失误)
 * 返回 launch 参数给动画用；outcome 由 q 与 rng 裁定 */
const BUNT = { window: 0.09, foulLo: 0.38, hitLo: 0.78, missGrace: 1.6 };
function judgeBunt(pitch, tSwing, pciX, pciY, rng) {
  rng = rng || Math.random;
  const pos = ballPos(pitch, Math.min(tSwing, 1.05));
  const timingErr = tSwing - 1.0;
  const pciDist = Math.hypot(pos.x - pciX, pos.y - pciY);
  let q = 1
    - Math.min(Math.abs(timingErr) / BUNT.window, 1) * 0.85
    - Math.min(pciDist / (BAT.pciRadius * 1.2), 1) * 0.25;
  q = clamp(q, 0, 1);
  if (Math.abs(timingErr) > BUNT.window * BUNT.missGrace || pciDist > BAT.pciRadius * 1.6) {
    return { kind: 'miss', quality: r2(q), timingErr: r2(timingErr) };
  }
  if (q < BUNT.foulLo) return { kind: 'foulbunt', quality: r2(q), timingErr: r2(timingErr) };
  // 软度：棒点略低于球心（dy>0）更软更死；出速 16-33 mph，仰角微正
  const dy = pciY - pos.y;
  const velo = Math.round(clamp(16 + q * 22 - Math.max(0, dy) * 0.5, 12, 36));
  const ang = r2(-6 + q * 12 + (rng() - 0.5) * 6);
  const spray = r2(clamp((pciX - pos.x) * 2.2, -35, 35));              // 推左右边线
  const outcome = (q >= BUNT.hitLo && rng() < 0.45) ? 'bunt-single' : 'sac-bunt';
  return { kind: 'bunt', quality: r2(q), outcome, exitVelo: velo, launchAngle: ang, spray };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { BAT, YARD, BUNT, judgeSwing, judgeBunt, resolveBIP, contactLabel, judgeTake, OUTCOME_CN, isHit, isOut };
}
