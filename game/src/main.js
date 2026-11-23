/* ============================================================
 * main.js — M1 打击练习模式 v1.1（2026-11-21 重做）
 * 1080p backing（1920×1080 = 480×270 逻辑 ×4 矢量缩放，字体锐利）
 * 投手 windup 四段：set(定式,节奏随机) → lift(抬腿,固定450ms) →
 *   stride(跨步+挥臂,300ms) → release(出手闪光+球离手)
 * 判决文案带规则依据（回应 v1.0 反馈：好坏球判定看不懂）
 * ============================================================ */
'use strict';

const CFG = {
  idleMsMin: 900, idleMsMax: 1800,   // set 之前的随机间歇（出手定式一旦开始节奏固定可学）
  setMs: 500,                        // 踏板定式（手套一拍，听觉锚点）
  liftMs: 450,                       // 抬腿（视觉主锚点，固定时长）
  strideMs: 300,                     // 跨步+挥臂
  followMs: 400,                     // 随挥收势
  chargeMs: 700,
  pciSpeed: 300,
  swingAnimMs: 240,
  resultMs: 1100,
  freezePciOnCharge: true,
};
const SCALE = 4;                     // 480×270 逻辑 → 1920×1080 backing

/* v2.0 双镜头·投打视角（打击视角为真透视投影，见 render.js drawShowScene）：
 * top  = 俯视投打视角（捕手高位机位）
 * show = 打击视角（MLB The Show 26 参考：打者肩后左前景透视）
 * 判定物理不动。M2 投球视角（参考图·投手背后）届时加 pitch 档 */
const CAM_FADE_MS = 130;             // 视角切换黑场过渡时长 */

const S = {
  state: 'idle', stateT: 0, timeMs: 0,
  pitch: null, ballT: 0, trail: [],
  pciX: PLATE.x, pciY: PLATE.y + 8, charging: false, charge: 0, chargeFlash: 0,
  swingT: -1,
  hitAnim: null, shake: 0, pendingBip: null,
  freeze: 0, slowmo: 0, kOverlay: 0, ghost: null, speech: null,
  swings: 0, whiffs: 0, pitchCount: 0, swungOnce: false, statLine: '',
  buntHeld: false, buntT: 0, buntDecay: 0, buntPin: false,   // v1.7b：按住 B 摆触击姿势，松开才触
  cam: 'top', camFade: 0, camPending: null,   // v2.0：top 俯视 / show 打击视角（黑场过渡）
  pitcherL: false, batterL: false,          // v1.6：左右投/左右打（按钮切换）
  balls: 0, strikes: 0, outs: 0, ks: 0, ab: 0, hits: 0, hrs: 0,
  resultText: '', resultSub: '', resultColor: '#fff', resultTtl: 0,
  pitchName: '', pitchNameTtl: 0,
  spot: null,                         // {x,y,ttl,strike} 每球落点标记
  lastQ: null, debug: false, showPCI: true,   // v1.5+：调试面板默认关（正式版不显示），F3 临时开
};

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

Engine.start(
  (stepMs) => update(stepMs),
  () => {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, R.W, R.H);
    ctx.save();
    if (S.shake > 0) ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
    /* 世界层/透视层二选一；HUD 面板留在屏幕层 */
    if (S.cam === 'show') {
      /* v2.0 打击视角：整场屏幕空间自绘（含球/PCI/打者前景） */
      drawShowScene(ctx, S);
      if (S.hitAnim) drawHitBallShow(ctx, S.hitAnim);
    } else {
      /* 俯视档：世界层 = 逻辑坐标系（原样） */
      drawField(ctx, S.timeMs, S.cam);
      drawPitcher(ctx, 240, 96, pitcherPose(), S.pitcherL);
      drawBatter(ctx, S.batterL ? 208 : 272, 214, batterPose(), S.batterL);
      if (S.state === 'flight') drawBall(ctx, ballPos(S.pitch, S.ballT), S.trail);
      if (S.ghost && S.timeMs < S.ghost.until) drawGhost(ctx, S.ghost);
      if (S.hitAnim) drawHitBall(ctx);
      /* 挥棒残影（格斗式全身残像，B1） */
      if (S.swingT >= 0 && S.swingT < CFG.swingAnimMs) {
        for (const back of [50, 105]) {
          const tt = S.swingT - back;
          if (tt < 0) continue;
          ctx.globalAlpha = back === 50 ? 0.28 : 0.14;
          drawBatter(ctx, S.batterL ? 208 : 272, 214, { phase: 'swing', t: tt / CFG.swingAnimMs }, S.batterL);
          ctx.globalAlpha = 1;
        }
      }
      drawPlateHUD(ctx, S);
      if (S.kOverlay > 0) drawKOverlay(ctx);
      if (S.guide && !S.swungOnce && S.pitchCount <= 4) drawGuide(ctx, S.timeMs);
    }
    ctx.restore();                       // 世界层结束
    if (S.speech) drawSpeech(ctx, S.speech.text);
    drawHUD(ctx, S);
    if (S.cam === 'show') drawScorebug(ctx, S);   // v2.4 右下角导播台
    if (S.freeze > 0) { ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(0, 0, R.W, R.H); }
    if (S.camFade > 0) { ctx.fillStyle = 'rgba(0,0,0,' + S.camFade + ')'; ctx.fillRect(0, 0, R.W, R.H); }
    if (S.debug) drawDebug(ctx, S);
    ctx.restore();
  }
);

function update(dt) {
  S.timeMs += dt;
  /* v1.5：HR 慢动作时间缩放（B3）+ 接触冲击冻结帧（B2） */
  const ts = S.slowmo > 0 ? 0.35 : 1;
  S.slowmo = Math.max(0, S.slowmo - dt);
  if (S.freeze > 0) S.freeze--;
  else {
    tickState(dt * ts);
    if (S.hitAnim) tickHitBall(dt * ts);
  }
  tickInput(dt);
  if (S.kOverlay > 0) S.kOverlay = Math.max(0, S.kOverlay - dt);
  if (S.speech) { S.speech.ttl -= dt; if (S.speech.ttl <= 0) S.speech = null; }
  S.statLine = '挥空率 ' + (S.swings ? Math.round(100 * S.whiffs / S.swings) : 0) +
    '% · 打击率 ' + (S.ab ? (S.hits / S.ab).toFixed(3) : '.000') +
    ' · HR ' + S.hrs + ' · Ego ' + document.getElementById('ego').value;
  S.resultTtl = Math.max(0, S.resultTtl - dt);
  S.pitchNameTtl = Math.max(0, S.pitchNameTtl - dt);
  S.chargeFlash = Math.max(0, S.chargeFlash - dt);
  if (S.spot) { S.spot.ttl -= dt; if (S.spot.ttl <= 0) S.spot = null; }
  S.shake = Math.max(0, S.shake - dt * 0.02);
  if (S.swingT >= 0) { S.swingT += dt; if (S.swingT > CFG.swingAnimMs + 340) S.swingT = -1; }
  if (S.buntHeld) S.buntT += dt; else S.buntT = 0;
  if (S.buntDecay > 0) S.buntDecay = Math.max(0, S.buntDecay - dt);
  /* v2.0：视角切换黑场过渡（130ms 淡出→切→130ms 淡入） */
  if (S.camPending) {
    S.camFade = Math.min(1, S.camFade + dt / CAM_FADE_MS);
    if (S.camFade >= 1) { S.cam = S.camPending; S.camPending = null; }
  } else if (S.camFade > 0) {
    S.camFade = Math.max(0, S.camFade - dt / CAM_FADE_MS);
  }
}

/* ---------- 状态机（set → lift → stride → release → follow → idle） ---------- */
function tickState(dt) {
  if (S.freezeFlight) return;            // ?freeze= 调试：定格飞行进度供截图
  S.stateT += dt;
  switch (S.state) {
    case 'idle':
      if (S.stateT >= S.idleDur) { S.state = 'set'; S.stateT = 0; AudioSys.slap(); }
      break;
    case 'set':
      if (S.stateT >= CFG.setMs) { S.state = 'lift'; S.stateT = 0; }
      break;
    case 'lift':
      if (S.stateT >= CFG.liftMs) { S.state = 'stride'; S.stateT = 0; }
      break;
    case 'stride':
      if (S.stateT >= CFG.strideMs) releasePitch();
      break;
    case 'flight': {
      S.ballT = S.stateT / S.pitch.dur;
      const pos = ballPos(S.pitch, S.ballT);
      S.trail.push({ x: pos.x, y: pos.y, scale: pos.scale });
      if (S.trail.length > 7) S.trail.shift();
      /* A2：曲球/滑球位移展开瞬间的预告闪光（落点方向幽灵圈，约 90ms） */
      if (!S.pitch.flashed && S.ballT >= 0.55 &&
          (Math.abs(S.pitch.breakX) > 8 || S.pitch.breakY > 8)) {
        S.pitch.flashed = true;
        const fut = ballPos(S.pitch, 1);
        S.ghost = { x: fut.x, y: fut.y, until: S.timeMs + 90, down: S.pitch.breakY > 8 };
      }
      if (S.ballT > 1.06) resolveTake();
      break;
    }
    case 'follow':
      if (S.stateT >= CFG.followMs) { S.state = 'idle'; S.stateT = 0; S.idleDur = rand(CFG.idleMsMin, CFG.idleMsMax); }
      break;
    case 'result':
      if (S.stateT >= CFG.resultMs) { S.state = 'follow'; S.stateT = 0; }
      break;
  }
}

function releasePitch() {
  S.pitch = makePitch(null, S.balls, S.strikes);   // A3：AI 配球看计分板
  S.ballT = 0; S.trail = []; S.pitch.flashed = false;
  S.pitchCount++;
  S.state = 'flight'; S.stateT = 0;
  S.pitchName = PITCH_DEFS[S.pitch.type].short; S.pitchNameTtl = 700;
  AudioSys.pitchRelease(S.pitch.type);
}

/* ---------- 输入 ---------- */
function tickInput(dt) {
  const frozen = CFG.freezePciOnCharge && S.charging;
  if (!frozen) {
    let dx = 0, dy = 0;
    if (Engine.keys['ArrowLeft']) dx -= 1;
    if (Engine.keys['ArrowRight']) dx += 1;
    if (Engine.keys['ArrowUp']) dy -= 1;
    if (Engine.keys['ArrowDown']) dy += 1;
    if (dx && dy) { dx *= 0.707; dy *= 0.707; }
    S.pciX = clamp(S.pciX + dx * CFG.pciSpeed * dt / 1000, 30, R.W - 30);
    S.pciY = clamp(S.pciY + dy * CFG.pciSpeed * dt / 1000, 84, R.H - 20);
  }

  /* v1.7b：B 按住=摆出触击姿势，松开=触球时机（真实触击的操作节奏） */
  if (Engine.pressed['b'] || Engine.pressed['B']) {
    S.charging = false; S.charge = 0;          // 触击与蓄力挥棒互斥
    S.buntHeld = true; S.buntDecay = 0; S.buntT = 0;
  }
  if (S.buntHeld && !(Engine.keys['b'] || Engine.keys['B'])) {
    S.buntHeld = false; S.buntDecay = 170;     // 松开后姿势短暂保持再收回
    if (S.state === 'flight') doBunt();
  }
  if (!S.buntHeld && Engine.pressed[' ']) { S.charging = true; S.charge = 0; }
  if (S.charging && Engine.keys[' ']) S.charge = Math.min(1, S.charge + dt / CFG.chargeMs);
  if (S.charging && !Engine.keys[' ']) {
    S.charging = false; S.chargeFlash = 600;
    doSwing(S.charge);
  }

  if (Engine.pressed['F3']) S.debug = !S.debug;
  if (Engine.pressed['r'] || Engine.pressed['R']) resetStats();
  if (S.debug) {
    if (Engine.pressed['1']) BAT.timingWindow = Math.max(0.05, BAT.timingWindow - 0.005);
    if (Engine.pressed['2']) BAT.timingWindow = Math.min(0.25, BAT.timingWindow + 0.005);
    if (Engine.pressed['3']) CFG.pciSpeed = Math.max(90, CFG.pciSpeed - 15);
    if (Engine.pressed['4']) CFG.pciSpeed = Math.min(600, CFG.pciSpeed + 15);
    if (Engine.pressed['5']) PITCH_DEFS.FB.dur = Math.max(360, PITCH_DEFS.FB.dur - 10);
    if (Engine.pressed['6']) PITCH_DEFS.FB.dur = Math.min(600, PITCH_DEFS.FB.dur + 10);
  }
}

/* ---------- 挥棒与判决（文案带规则依据） ---------- */
function doSwing(charge) {
  S.swingT = 0;
  if (S.state !== 'flight') { AudioSys.whiff(); return; }
  S.swings++; S.swungOnce = true;

  const j = judgeSwing(S.pitch, S.ballT, S.pciX, S.pciY, charge);
  S.lastQ = j.quality;
  const zone = inZone(S.pitch);
  setSpot(zone);

  if (j.kind === 'whiff') {
    S.strikes++; S.whiffs++;
    AudioSys.whiff(); setTimeout(() => AudioSys.mitt(), 140);
    if (S.strikes >= 3) {
      endPA(); S.ks++; S.kOverlay = 1400;
      showResult('三振出局！', '#ff5340', '');
    } else {
      showResult('挥棒落空', '#e8c33d', '');
      tauntOnTwoStrikes();
    }
    toResult();
  } else if (j.kind === 'foul') {
    AudioSys.crack(j.quality * 0.5);
    if (S.strikes < 2) {
      S.strikes++;
      showResult('界外球', '#e8c33d', '');
    } else {
      showResult('界外球', '#cfd8e3', '');
    }
    toResult();
  } else if (j.kind === 'contact') {
    // 两阶段：接触瞬间报类型+初速，球按真实弹道飞，落地才裁定
    AudioSys.crack(j.quality);
    const bip = resolveBIP(j);
    launchBipBall(bip);
    const lab = contactLabel(j);
    showResult(lab.text, lab.color, '初速 ' + j.exitVelo + ' mph');
    S.pendingBip = bip;
    S.freeze = 3;                          // B2：接触冲击白闪帧
    if (bip.outcome === 'homerun') { S.shake = 4; S.slowmo = 900; }  // B3
    toResult();
  }
}

/* ---------- v1.7 触击（B 键）：球不飞，软 tap 后滚停 ---------- */
function doBunt() {
  S.swings++; S.swungOnce = true;          // 触球判定发生在松开 B 的这一刻
  if (S.state !== 'flight') { AudioSys.whiff(); return; }

  const j = judgeBunt(S.pitch, S.ballT, S.pciX, S.pciY);
  setSpot(inZone(S.pitch));

  if (j.kind === 'miss') {
    S.strikes++; S.whiffs++;
    AudioSys.whiff(); setTimeout(() => AudioSys.mitt(), 140);
    if (S.strikes >= 3) { endPA(); S.ks++; S.kOverlay = 1400; showResult('三振出局！', '#ff5340', ''); }
    else { showResult('触击漏接', '#e8c33d', ''); tauntOnTwoStrikes(); }
    toResult();
  } else if (j.kind === 'foulbunt') {
    AudioSys.crack(0.25);
    launchBuntBall(j, true);
    if (S.strikes >= 2) { endPA(); S.ks++; S.kOverlay = 1400; showResult('两好触击界外！三振', '#ff5340', ''); }
    else { S.strikes++; showResult('触击界外', '#e8c33d', ''); tauntOnTwoStrikes(); }
    toResult();
  } else {
    AudioSys.crack(j.quality * 0.45);
    launchBuntBall(j, false);
    showResult(j.outcome === 'bunt-single' ? '触击安打！' : '触击球…',
      j.outcome === 'bunt-single' ? '#5fd97a' : '#cfd8e3', '初速 ' + j.exitVelo + ' mph');
    toResult();
  }
}
/* 触击动画：1-2 个小 hop 后滚停在本垒前方窄区；界外则滚向板后两侧 */
function launchBuntBall(j, foul) {
  const rad = (j.spray || 0) * Math.PI / 180;
  const px = 12 + (j.exitVelo || 20) * 0.8;
  S.hitAnim = {
    bunt: j, bip: null, t: 0, dur: 560,
    sx: 240, sy: 214,
    lx: clamp(240 + Math.sin(rad) * px * 1.6, 30, 450),
    ly: foul ? 218 + Math.abs(Math.sin(rad)) * 8 : clamp(214 - Math.cos(rad) * px * 0.9, 168, 248),
    peak: 7, settled: false, after: 0,
  };
}
function settleBuntOrBip(h) {
  if (!h.bunt) { settleBip(h.bip); return; }
  const j = h.bunt;
  if (j.kind !== 'bunt') return;                          // foulbunt 计分已在 doBunt 完成
  S.ab++;
  if (j.outcome === 'bunt-single') { S.hits++; AudioSys.cheer(false); showResult('触击安打！', '#5fd97a', ''); }
  else { S.outs++; AudioSys.mitt(); showResult('牺牲触击（一垒刺杀）', '#8a97a8', ''); }
  endPA();
}

function resolveTake() {
  const r = judgeTake(S.pitch);
  const zone = r === 'strike';
  setSpot(zone);
  AudioSys.mitt();
  if (zone) {
    S.strikes++;
    AudioSys.umpStrike();
    if (S.strikes >= 3) { endPA(); S.ks++; S.kOverlay = 1400; showResult('三振出局！', '#ff5340', ''); }
    else { showResult('好球', '#e8c33d', ''); tauntOnTwoStrikes(); }
  } else {
    S.balls++;
    AudioSys.umpBall();
    if (S.balls >= 4) { endPA(); showResult('四坏保送', '#5fd97a', ''); }
    else showResult('坏球', '#7f95ad', '');
  }
  toResult();
}

function setSpot(strike) {
  S.spot = { x: S.pitch.targetX, y: S.pitch.targetY, ttl: 900, strike };
}
function endPA() {
  S.balls = 0; S.strikes = 0;
  if (S.outs >= 3) { S.outs = 0; showResult('三个出局！攻守交换', '#fff'); }
}
function toResult() { S.state = 'result'; S.stateT = 0; }
function resetStats() {
  Object.assign(S, { balls: 0, strikes: 0, outs: 0, ks: 0, ab: 0, hits: 0, hrs: 0 });
  showResult('数据已清空', '#7fff9f', '');
}
function showResult(text, color, sub) {
  S.resultText = text; S.resultColor = color; S.resultTtl = CFG.resultMs;
  S.resultSub = sub || '';
}

/* C4：两好球时投手挑衅（50% 概率，说话时球停 600ms） */
function tauntOnTwoStrikes() {
  if (S.strikes !== 2 || Math.random() > 0.5) return;
  const lines = S.balls === 0
    ? ['这一球解决你！', '别挣扎了，坐下吧！', '看好这一球！']
    : ['两好球咯～', '你还有两次机会。'];
  S.speech = { text: lines[Math.floor(Math.random() * lines.length)], ttl: 1400 };
}
function say(text, ttl) { S.speech = { text, ttl: ttl || 1400 }; }

/* ---------- v1.5 特效绘制（在主 ctx 上直接画） ---------- */
function drawGhost(c, g) {
  const a = 0.55 * (1 - (S.timeMs - (g.until - 90)) / 90);
  c.strokeStyle = 'rgba(127,216,255,' + Math.max(0, a) + ')';
  c.lineWidth = 2;
  c.beginPath(); c.arc(g.x, g.y, 9, 0, Math.PI * 2); c.stroke();
  c.fillStyle = 'rgba(127,216,255,' + Math.max(0, a * 0.7) + ')';
  if (g.down) {   // 下坠预告：圈下方小箭头
    c.beginPath(); c.moveTo(g.x - 4, g.y + 12); c.lineTo(g.x + 4, g.y + 12); c.lineTo(g.x, g.y + 18); c.closePath(); c.fill();
  }
}
function drawKOverlay(c) {
  const a = Math.min(1, S.kOverlay / 1400) * (0.55 + 0.45 * Math.sin(S.timeMs / 55));
  c.strokeStyle = 'rgba(255,83,64,' + Math.abs(a) + ')';
  c.lineWidth = 3;
  c.strokeRect(PLATE.x - ZONE.w / 2 - 5, PLATE.y - ZONE.h / 2 - 5, ZONE.w + 10, ZONE.h + 10);
  c.font = 'bold 11px monospace'; c.textAlign = 'center'; c.fillStyle = 'rgba(255,83,64,' + Math.abs(a) + ')';
  c.fillText('K', PLATE.x + ZONE.w / 2 + 14, PLATE.y - ZONE.h / 2 - 8);
}
function drawGuide(c, t) {
  const bob = Math.sin(t / 200) * 4;
  c.fillStyle = '#e8a33d';
  c.beginPath();
  c.moveTo(PLATE.x - 7, 146 + bob); c.lineTo(PLATE.x + 7, 146 + bob); c.lineTo(PLATE.x, 137 + bob);
  c.closePath(); c.fill();
  c.font = 'bold 13px "Microsoft YaHei", sans-serif'; c.textAlign = 'center';
  c.fillStyle = 'rgba(255,255,255,' + (0.6 + 0.4 * Math.sin(t / 260)) + ')';
  c.fillText('空格 按住蓄力，松开挥棒！', PLATE.x, 258);
}
function drawSpeech(c, text) {
  c.font = 'bold 12px "Microsoft YaHei", sans-serif';
  const w = c.measureText(text).width + 16;
  c.fillStyle = 'rgba(10,16,32,0.85)';
  c.fillRect(240 - w / 2, 52, w, 20);
  c.strokeStyle = '#e8a33d'; c.lineWidth = 1;
  c.strokeRect(240 - w / 2, 52, w, 20);
  c.fillStyle = '#ffd24d'; c.textAlign = 'center';
  c.fillText('🗣 ' + text, 240, 66);
}

/* ---------- 击球弹道动画（真实轨迹，落地裁定） ---------- */
const BIP_START = { x: 240, y: 200 };
function launchBipBall(bip) {
  const rad = bip.traj.spray * Math.PI / 180;
  const pxDist = bip.traj.dist * 0.42;                       // 英尺→屏幕 px（400ft≈168px）
  const foul = bip.outcome === 'foul';
  const landX = BIP_START.x + Math.sin(rad) * pxDist * (foul ? 1.15 : 1);
  const landY = Math.max(58, BIP_START.y - Math.cos(rad) * pxDist * (foul ? 1.15 : 1));
  const h = {
    bip, t: 0,
    dur: clamp(bip.traj.hang * 320, 650, 1500),
    sx: BIP_START.x, sy: BIP_START.y, lx: landX, ly: landY,
    peak: bip.traj.hang * 15,
    settled: false, after: 0,
  };
  /* v2.8 滚地球：多段弹跳路径——首跳落内野草皮（f 0.30..0.41），逐跳递减，
     末段贴地滚；路径穿过投手丘与一/二/三垒之间的垒道（世界坐标与 v2.7c 垒包一致） */
  if (!foul && bip.traj.angle < 14) {
    const seed = Math.abs(Math.round(landX * 7 + landY * 13));
    const f1 = 0.30 + (seed % 12) / 100;
    const f2 = f1 + (1 - f1) * 0.42;
    const f3 = f2 + (1 - f2) * 0.52;
    h.hops = [
      { f0: 0, f1, peak: 6, w: 1.0 },
      { f0: f1, f1: f2, peak: 3.2, w: 1.05 },
      { f0: f2, f1: f3, peak: 1.6, w: 1.1 },
      { f0: f3, f1: 1, peak: 0, w: 1.7 },       // 末段减速贴地滚
    ];
    const sum = h.hops.reduce((a, s) => a + s.w, 0);
    let acc = 0;
    for (const s of h.hops) { s.t0 = acc / sum; acc += s.w; s.t1 = acc / sum; }
    h.dur = clamp(bip.traj.hang * 320 + 300, 950, 1800);   // 弹跳段拉长总时长
  }
  S.hitAnim = h;
}
function tickHitBall(dt) {
  const h = S.hitAnim;
  if (!h.settled) {
    h.t += dt;
    if (h.t >= h.dur) { h.t = h.dur; h.settled = true; settleBuntOrBip(h); }
  } else {
    h.after += dt;
    if (h.after > 500) S.hitAnim = null;
  }
}
/* 落地裁定：统计在这里更新 */
function settleBip(bip) {
  const o = bip.outcome;
  if (o === 'foul') {
    if (S.strikes < 2) { S.strikes++; showResult('界外球', '#e8c33d', ''); }
    else showResult('界外球', '#cfd8e3', '');
    return;                                                  // 打席继续
  }
  S.ab++;
  /* v2.8 滚地球落点区域副标（球路在一/二/三垒之间的位置） */
  const zone = bip.traj.angle < 14 ? grounderZone(bip.traj.spray) : '';
  if (isHit(o)) {
    S.hits++;
    if (o === 'homerun') {
      S.hrs++; AudioSys.cheer(true); showResult('本垒打！！', '#ffd24d', '');
      say('这球被我轰烂了！', 1800);
    } else { AudioSys.cheer(false); showResult(OUTCOME_CN[o], o === 'single' ? '#5fd97a' : '#7fd9c9', zone); }
  } else {
    S.outs++;
    showResult(OUTCOME_CN[o], '#8a97a8', zone);
    AudioSys.mitt();
  }
  endPA();
}
/* 滚地球区域：按 spray 角分五区（负=左/三垒侧） */
function grounderZone(spray) {
  if (spray < -26) return '强拉向三垒边线';
  if (spray < -9) return '穿过三垒游击之间';
  if (spray <= 9) return '穿越投手丘正面';
  if (spray <= 26) return '穿过一二垒之间';
  return '推向一垒边线';
}
function drawHitBall() {
  const h = S.hitAnim;
  const u = h.t / h.dur;
  /* v2.8：滚地球多段弹跳（地面点 gx,gy + 离地高 ht）；平飞/界外保持单弧 */
  let gx, gy, ht;
  if (h.hops) {
    let s = h.hops[h.hops.length - 1];
    for (const seg of h.hops) { if (u <= seg.t1) { s = seg; break; } }
    const v = s.t1 > s.t0 ? Math.min(1, (u - s.t0) / (s.t1 - s.t0)) : 1;
    const f = s.f0 + (s.f1 - s.f0) * v;
    gx = lerpN(h.sx, h.lx, f); gy = lerpN(h.sy, h.ly, f);
    ht = Math.sin(v * Math.PI) * s.peak;
  } else {
    gx = lerpN(h.sx, h.lx, u); gy = lerpN(h.sy, h.ly, u);
    ht = Math.sin(u * Math.PI) * h.peak;
  }
  const r = Math.max(2.2, 4 - u * 1.5);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(gx, gy, r * 1.05, r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  const x = gx, y = gy - ht;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(192,57,43,0.8)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(x, y, r, 0.4, 2.2); ctx.stroke();
  if (h.settled) {
    if (!h.bip) {                       // 触击球滚停（小灰点）
      ctx.fillStyle = 'rgba(220,220,220,0.65)';
      ctx.beginPath(); ctx.arc(h.lx, h.ly, 2.2, 0, Math.PI * 2); ctx.fill();
    } else if (h.bip.outcome === 'homerun') {
      ctx.fillStyle = ['#ffd24d', '#ff5340', '#5fb8ff'][(h.after / 90 | 0) % 3];
      for (let k = 0; k < 6; k++) {
        const a = k * 1.05 + h.after / 240;
        ctx.beginPath(); ctx.arc(h.lx + Math.cos(a) * 9, h.ly + Math.sin(a) * 9, 2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (h.bip.outcome === 'foul') {
      ctx.fillStyle = 'rgba(200,200,200,0.5)';
      ctx.beginPath(); ctx.arc(h.lx, h.ly, 3, 0, Math.PI * 2); ctx.fill();
    } else if (isOut(h.bip.outcome)) {
      ctx.strokeStyle = '#ff5340'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(h.lx - 4, h.ly - 4); ctx.lineTo(h.lx + 4, h.ly + 4);
      ctx.moveTo(h.lx + 4, h.ly - 4); ctx.lineTo(h.lx - 4, h.ly + 4);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#5fd97a'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(h.lx, h.ly, 5, 0, Math.PI * 2); ctx.stroke();
    }
  }
}
function lerpN(a, b, t) { return a + (b - a) * t; }

/* ---------- 投手/打者姿态 ---------- */
function pitcherPose() {
  switch (S.state) {
    case 'set':   return { phase: 'set', t: S.stateT / CFG.setMs };
    case 'lift':  return { phase: 'lift', t: S.stateT / CFG.liftMs };
    case 'stride':return { phase: 'stride', t: S.stateT / CFG.strideMs };
    case 'flight':return { phase: 'release', t: Math.min(S.ballT / 0.15, 1) };
    case 'result':return { phase: 'follow', t: 1 };
    case 'follow':return { phase: 'follow', t: S.stateT / CFG.followMs };
    default:      return { phase: 'idle', t: S.timeMs / 1000 };
  }
}
function batterPose() {
  if (S.buntPin || S.buntHeld || S.buntDecay > 0) {
    const inT = Math.min(S.buntT / 180, 1);                 // 转身进入 180ms
    const outT = S.buntDecay > 0 ? 1 - S.buntDecay / 170 : 1; // 收回 170ms
    return { phase: 'bunt', t: S.buntPin ? 1 : Math.min(inT, outT) };
  }
  if (S.swingT >= 0) {
    return S.swingT < CFG.swingAnimMs
      ? { phase: 'swing', t: S.swingT / CFG.swingAnimMs }
      : { phase: 'follow', t: 1 };
  }
  return { phase: 'idle', t: 0 };
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function rand(lo, hi) { return lo + Math.random() * (hi - lo); }

/* 启动 */
initRender();
/* D2：Ego 滑条接线（1-99 实时调投手强度） */
const egoEl = document.getElementById('ego');
egoEl.addEventListener('input', () => {
  document.getElementById('egov').textContent = egoEl.value;
  setEgo(+egoEl.value);
});
setEgo(50);
/* v1.6：左右投/左右打切换按钮 */
document.getElementById('handP').addEventListener('click', (e) => {
  S.pitcherL = !S.pitcherL;
  e.target.textContent = S.pitcherL ? '投手：左投' : '投手：右投';
  setPitcherHanded(S.pitcherL);
});
document.getElementById('handB').addEventListener('click', (e) => {
  S.batterL = !S.batterL;
  e.target.textContent = S.batterL ? '打者：左打' : '打者：右打';
});
/* v2.0：投打视角切换按钮（黑场过渡，参考 MLB The Show 打击视角） */
document.getElementById('camBtn').addEventListener('click', (e) => {
  if (S.camPending) return;
  S.camPending = S.cam === 'top' ? 'show' : 'top';
  e.target.textContent = S.camPending === 'show' ? '视角：打击' : '视角：俯视';
});
S.idleDur = 600;
/* 调试/验收钩子：?pose=lift|stride|release 定格 windup 某一帧 */
const forcePose = new URLSearchParams(location.search).get('pose');
if (forcePose === 'lift' || forcePose === 'stride') { S.state = forcePose; S.stateT = forcePose === 'lift' ? 225 : 150; }
else if (forcePose === 'release') { S.pitch = makePitch(); S.state = 'flight'; S.stateT = 1; }
else if (forcePose === 'bunt') { S.buntT = 999; S.buntPin = true; }   // 定格触击姿势
if (new URLSearchParams(location.search).get('cam') === 'show') { S.cam = 'show'; }
/* 调试/验收钩子：?freeze=0.6 定格飞行 60% 处（打击视角球路截图用） */
const freezeT = parseFloat(new URLSearchParams(location.search).get('freeze'));
if (!isNaN(freezeT)) {
  S.pitch = makePitch(); S.state = 'flight'; S.freezeFlight = true;
  S.stateT = S.pitch.dur * Math.max(0.02, Math.min(1, freezeT));
  S.ballT = S.stateT / S.pitch.dur;
}
if (new URLSearchParams(location.search).get('left')) { S.pitcherL = true; setPitcherHanded(true); }
/* 调试/验收钩子：?bip=grounder|fly 直接放一段击球动画（弹跳路径截图用） */
const forceBip = new URLSearchParams(location.search).get('bip');
if (forceBip === 'grounder' || forceBip === 'fly') {
  launchBipBall(forceBip === 'grounder'
    ? { outcome: 'out-grounder', traj: { velo: 95, angle: 8, spray: 20, hang: 1.4, dist: 200 } }
    : { outcome: 'out-fly', traj: { velo: 95, angle: 32, spray: -12, hang: 2.6, dist: 300 } });
}
showResult('打击练习 · 准备好了就挥棒', '#7fb8ff', '');
S.resultTtl = 2200;
