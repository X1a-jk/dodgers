/* ============================================================
 * sanity.js — 无头测试（node tools/sanity.js）
 * v1.4：适配新判定 API（judgeSwing → kind + launch 参数；resolveBIP 物理裁定）
 * 覆盖：物理守恒 / 位移展开 / 判定边界 / BIP 裁定 / 随机分布 / take 判决
 * ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');

/* 浏览器全局桩：用 new Function 加载源文件并显式注入依赖 */
const pitchSrc = fs.readFileSync(path.join(__dirname, '../src/pitch.js'), 'utf8');
const battingSrc = fs.readFileSync(path.join(__dirname, '../src/batting.js'), 'utf8');
const P = new Function(pitchSrc + '\nreturn {PITCH_DEFS, PITCH_CFG, setEgo, PLATE, MOUND, ZONE, makePitch, ballPos, inZone};')();
const B = new Function('ballPos', 'inZone', battingSrc + '\nreturn {BAT, YARD, BUNT, judgeSwing, judgeBunt, resolveBIP, contactLabel, judgeTake, isHit, isOut};')(P.ballPos, P.inZone);
const { PITCH_DEFS, PITCH_CFG, setEgo, PLATE, makePitch, ballPos, inZone } = P;
const { BAT, YARD, BUNT, judgeSwing, judgeBunt, resolveBIP, judgeTake, isHit } = B;

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) pass++;
  else { fail++; console.error('  ✗ ' + msg); }
}
let seeded = 42;
function rng() { seeded = (seeded * 1103515245 + 12345) & 0x7fffffff; return seeded / 0x7fffffff; }
function fixed(v) { return () => v; }

/* 1. 物理：t=1 落点守恒 */
console.log('[1] 飞行物理守恒');
for (let i = 0; i < 500; i++) {
  const p = makePitch(rng);
  const pos = ballPos(p, 1.0);
  ok(Math.abs(pos.x - p.targetX) < 1e-9 && Math.abs(pos.y - p.targetY) < 1e-9, 't=1 落点偏离');
  ok(Number.isFinite(pos.x) && Number.isFinite(pos.scale), 'NaN in ballPos');
}

/* 2. 前段无旋转位移 */
console.log('[2] 前段无旋转位移');
for (let i = 0; i < 200; i++) {
  const p = makePitch(rng);
  const mid = ballPos(p, 0.3);
  ok(Math.abs(mid.x - (p.sx + (p.aimX - p.sx) * 0.3)) < 1e-9, 't=0.3 提前位移 x');
  ok(Math.abs(mid.y - (p.sy + (p.aimY - p.sy) * 0.3)) < 1e-9, 't=0.3 提前位移 y');
}

/* 3. 判定边界 */
console.log('[3] 判定边界');
{
  const p = makePitch(fixed(0.5));
  const bp = ballPos(p, 1.0);
  const perfect = judgeSwing(p, 1.0, bp.x, bp.y, 0.85, fixed(0.5));
  ok(perfect.kind === 'contact', '完美输入应接触，实际 ' + perfect.kind);
  ok(perfect.quality >= 0.9, '完美输入质量 ' + perfect.quality);
  ok(perfect.exitVelo >= 100 && perfect.exitVelo <= 116, '完美初速合理 ' + perfect.exitVelo);

  const tooEarly = judgeSwing(p, 0.7, bp.x, bp.y, 0.85, fixed(0.5));
  ok(tooEarly.kind === 'whiff', '过早应挥空，实际 ' + tooEarly.kind);
  const tooFar = judgeSwing(p, 1.0, 40, 40, 0.85, fixed(0.5));
  ok(tooFar.kind === 'whiff', 'PCI 远离应挥空，实际 ' + tooFar.kind);
  const noCharge = judgeSwing(p, 1.0, bp.x, bp.y, 0.1, fixed(0.5));
  ok(noCharge.quality < perfect.quality, '不蓄力质量应低于绿区蓄力');

  /* 击球点物理（v1.6）：打下缘仰角变大，打上缘变小（用差值断言，避开质量耦合） */
  const hitUnder = judgeSwing(p, 1.0, bp.x, bp.y + 12, 0.85, fixed(0.5));
  const hitTop = judgeSwing(p, 1.0, bp.x, bp.y - 12, 0.85, fixed(0.5));
  ok(hitUnder.kind === 'contact' && hitTop.kind === 'contact', '±12px 偏移应仍能接触');
  ok(hitUnder.launchAngle - hitTop.launchAngle > 5,
    '打下缘与打上缘仰角差应 >5°：' + hitTop.launchAngle + ' → ' + hitUnder.launchAngle);
}

/* 4. BIP 物理裁定 */
console.log('[4] BIP 物理裁定');
{
  // 完美正中心 → HR（初速~111、仰角~36、spray 0 → 距离必过 398ft 墙）
  const p = makePitch(fixed(0.5));
  const bp = ballPos(p, 1.0);
  const j = judgeSwing(p, 1.0, bp.x, bp.y, 0.85, fixed(0.5));
  const bip = resolveBIP(j, fixed(0.99));
  ok(bip.outcome === 'homerun', '完美接触应 HR，实际 ' + bip.outcome + ' ' + JSON.stringify(bip.traj));

  // spray 出边线 → 必界外
  const jFoul = Object.assign({}, j, { spray: 52 });
  ok(resolveBIP(jFoul, fixed(0.99)).outcome === 'foul', 'spray 52° 应界外');

  // 滚地（仰角<14）→ 非 HR 非界外，只能是 out-grounder 或 single
  const jGround = Object.assign({}, j, { launchAngle: 8, spray: 0, exitVelo: 95 });
  const g = resolveBIP(jGround, fixed(0.5)).outcome;
  ok(g === 'out-grounder' || g === 'single', '滚地判定异常 ' + g);

  // 距离公式校准：100mph/45° ≈ 400ft 档
  const j45 = Object.assign({}, j, { exitVelo: 100, launchAngle: 45, spray: 0 });
  const d45 = resolveBIP(j45, fixed(0.5)).traj.dist;
  ok(d45 > 355 && d45 < 425, '100mph 45° 距离应 ~390ft，实际 ' + d45);

  // fence 随 spray 收窄：直球 380ft 墙 vs 边线方向 330ft 墙
  ok(YARD.fenceCenter > YARD.fenceLine, 'fence 几何应中外深边角浅');
}

/* 5. 随机分布：普通玩家全链路（挥棒 → 接触 → BIP） */
console.log('[5] 随机分布');
{
  const dist = {};
  for (let i = 0; i < 5000; i++) {
    const p = makePitch(Math.random);
    const gauss2 = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
    const tSwing = 1.0 + gauss2() * 0.07;
    const bp = ballPos(p, Math.min(tSwing, 1.0));
    const j = judgeSwing(p, tSwing, bp.x + gauss2() * 24, bp.y + gauss2() * 24, 0.5 + Math.random() * 0.5, Math.random);
    let o = j.kind;
    if (j.kind === 'contact') o = resolveBIP(j, Math.random).outcome;
    dist[o] = (dist[o] || 0) + 1;
    ok(Number.isFinite(j.quality), 'NaN quality');
  }
  console.log('  分布:', JSON.stringify(dist));
  ok((dist.whiff || 0) > 200 && (dist.whiff || 0) < 1500, '普通玩家挥空率 5%-30%，实际 ' + dist.whiff);
  ok((dist.homerun || 0) >= 5 && (dist.homerun || 0) < 400, 'HR 少见但非零，实际 ' + dist.homerun);
  ok((dist.single || 0) > (dist.double || 0), '一垒安应多于二垒安（真实棒球 singles≈2/3 安打），实际 ' + dist.single + ' vs ' + dist.double);
  for (const k of Object.keys(dist)) ok(dist[k] >= 5, k + ' 不应为零');
}

/* 6. 好球带判决 */
console.log('[6] 判决 take');
{
  let strikes = 0, balls = 0;
  for (let i = 0; i < 2000; i++) {
    judgeTake(makePitch(Math.random)) === 'strike' ? strikes++ : balls++;
  }
  ok(strikes > 400 && balls > 200, `带内率异常 strike=${strikes} ball=${balls}`);
}

/* 7. AI 配球策略 + Ego 难度体系（v1.5） */
console.log('[7] AI 配球与 Ego');
{
  const dist = {};
  let prev = null, run = 0, maxRun = 0;
  for (let i = 0; i < 2000; i++) {
    const p = makePitch(Math.random, i % 4 === 0 ? 2 : 0, i % 3 === 0 ? 2 : 0);
    dist[p.type] = (dist[p.type] || 0) + 1;
    if (p.type === prev) run++; else { run = 1; prev = p.type; }
    maxRun = Math.max(maxRun, run);
  }
  console.log('  配球:', JSON.stringify(dist));
  ok(dist.FB > 350 && dist.FB < 1000, '速球权重应最高档但不垄断，实际 ' + dist.FB);
  ok(dist.SWP >= 50 && dist.SPL >= 50, '横扫滑与指叉都应出现，实际 SWP=' + dist.SWP + ' SPL=' + dist.SPL);
  ok(maxRun <= 2, '同种球不应连投 3 颗，实际最长连续 ' + maxRun);
  setEgo(1);
  let durMinEasy = 1e9, brkMaxEasy = 0;
  for (let i = 0; i < 400; i++) { const p = makePitch(Math.random); durMinEasy = Math.min(durMinEasy, p.dur); brkMaxEasy = Math.max(brkMaxEasy, Math.abs(p.breakX) + Math.abs(p.breakY)); }
  setEgo(99);
  let durMinHard = 1e9, brkMaxHard = 0;
  for (let i = 0; i < 400; i++) { const p = makePitch(Math.random); durMinHard = Math.min(durMinHard, p.dur); brkMaxHard = Math.max(brkMaxHard, Math.abs(p.breakX) + Math.abs(p.breakY)); }
  ok(durMinHard < durMinEasy, 'Ego99 最快球应快过 Ego1：' + durMinEasy.toFixed(0) + ' vs ' + durMinHard.toFixed(0));
  ok(brkMaxHard > brkMaxEasy, 'Ego99 最大位移应超 Ego1：' + brkMaxEasy.toFixed(1) + ' vs ' + brkMaxHard.toFixed(1));
  setEgo(50);   // 还原，别影响后续（本节在最后无影响，但养成习惯）
}

/* 8. 触击判定（v1.7）：球不飞，软 tap 后落地滚停 */
console.log('[8] 触击');
{
  const p = makePitch(fixed(0.5));
  const bp = ballPos(p, 1.0);
  const perfectBunt = judgeBunt(p, 1.0, bp.x, bp.y, fixed(0.2));      // rng=0.2 < 0.45 → 安打
  ok(perfectBunt.kind === 'bunt', '完美触击应接触，实际 ' + perfectBunt.kind);
  ok(perfectBunt.exitVelo <= 40, '触击出速应 ≤40mph，实际 ' + perfectBunt.exitVelo);
  ok(perfectBunt.outcome === 'bunt-single', '完美触击+rng0.2 应内野安打，实际 ' + perfectBunt.outcome);
  const sacBunt = judgeBunt(p, 1.0, bp.x, bp.y, fixed(0.9));          // rng=0.9 → 牺牲触击
  ok(sacBunt.kind === 'bunt' && sacBunt.outcome === 'sac-bunt', '同质量 rng0.9 应牺牲触击');
  const foulBunt = judgeBunt(p, 1.09, bp.x, bp.y, fixed(0.5));
  ok(foulBunt.kind === 'foulbunt', '偏晚应触击界外，实际 ' + foulBunt.kind);
  const missBunt = judgeBunt(p, 0.8, bp.x, bp.y, fixed(0.5));
  ok(missBunt.kind === 'miss', '过早应漏接，实际 ' + missBunt.kind);
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
