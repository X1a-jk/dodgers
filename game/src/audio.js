/* ============================================================
 * audio.js — Web Audio 全合成音效（零音频文件）
 * 路线与门户风琴浮窗一致：振荡器 + 噪声缓冲，即时生成
 * ============================================================ */
'use strict';

const AudioSys = {
  ctx: null, noiseBuf: null,

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // 预生成 1s 白噪声缓冲（风声/欢呼/脆响都用它滤波）
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // 观众底噪：循环低通白噪声，音量极小
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480;
    const g = this.ctx.createGain(); g.gain.value = 0.012;
    src.connect(lp).connect(g).connect(this.ctx.destination);
    src.start();
  },

  _noise(dur, filterType, freq, gain, sweepTo) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.ctx.destination);
    src.start(t); src.stop(t + dur + 0.02);
  },

  _tone(freq, dur, type, gain, slideTo) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = type || 'square'; o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  },

  whoosh()   { this._noise(0.22, 'bandpass', 900, 0.10, 2600); },   // 投球离手风噪
  crack(q) {                                                        // 击球：噪声脆响+低频冲击，质量越高越脆
    const g = 0.18 + q * 0.22;
    this._noise(0.07, 'highpass', 2200, g);
    this._tone(140, 0.10, 'triangle', 0.25 + q * 0.2, 60);
  },
  whiff()    { this._noise(0.28, 'bandpass', 500, 0.12, 180); },    // 挥空：低沉扫过
  mitt()     { this._tone(190, 0.05, 'triangle', 0.20, 120); },     // 进手套闷响
  slap()     { this._noise(0.05, 'lowpass', 900, 0.22); this._tone(220, 0.05, 'triangle', 0.12, 140); }, // 投手拍手套进定式
  umpStrike(){ this._tone(660, 0.09, 'square', 0.10); this._tone(520, 0.12, 'square', 0.08); }, // 好球：两声
  umpBall()  { this._tone(330, 0.14, 'square', 0.08); },            // 坏球：一声低
  cheer(big) { this._noise(big ? 1.6 : 0.7, 'lowpass', big ? 1400 : 900, big ? 0.16 : 0.07, big ? 500 : 700); },

  /* 球种出手音 v1.6（听声辨球，8 种全谱系）：
   * 速球系=尖啸（四缝最亮、伸卡更低沉、卡特干脆短音）；滑球系=锐咻（横扫更长更滑）；
   * 曲球=闷转+低频噗；变速球=几乎无声；指叉=速球音+结尾骤降噗 */
  pitchRelease(type) {
    if (!this.ctx) return;
    switch (type) {
      case 'FB':  this._tone(1080, 0.06, 'square', 0.07, 720); break;
      case 'SNK': this._tone(860, 0.07, 'square', 0.07, 540); break;
      case 'FC':  this._tone(980, 0.05, 'square', 0.06, 820); break;
      case 'SL':  this._noise(0.10, 'bandpass', 1600, 0.10, 3200); this._tone(880, 0.05, 'square', 0.05); break;
      case 'SWP': this._noise(0.16, 'bandpass', 1200, 0.11, 2400); break;
      case 'CB':  this._noise(0.20, 'lowpass', 600, 0.10, 300); this._tone(150, 0.10, 'triangle', 0.12, 90); break;
      case 'CH':  this._noise(0.06, 'bandpass', 700, 0.05, 1200); break;
      case 'SPL': this._tone(1000, 0.05, 'square', 0.06, 760);
                  setTimeout(() => this._tone(160, 0.09, 'triangle', 0.12, 90), 120); break;
      default:    this._noise(0.10, 'bandpass', 900, 0.08, 1600);
    }
  },
};
