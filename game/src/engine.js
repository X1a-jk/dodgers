/* ============================================================
 * engine.js — 游戏循环（rAF + 固定 dt）+ 键盘输入
 * ============================================================ */
'use strict';

const Engine = {
  keys: {},          // 按住状态
  pressed: {},       // 本帧按下（消费后清除）
  raf: 0, last: 0, acc: 0,
  STEP: 1000 / 60,   // 固定 60Hz 逻辑步
  update: null, render: null,

  start(update, render) {
    this.update = update; this.render = render;
    this.last = performance.now();
    const loop = (now) => {
      this.raf = requestAnimationFrame(loop);
      this.acc += Math.min(now - this.last, 100);   // 防切后台大跳
      this.last = now;
      while (this.acc >= this.STEP) {
        this.update(this.STEP);
        this.pressed = {};                          // 每逻辑帧清边沿触发
        this.acc -= this.STEP;
      }
      this.render();
    };
    this.raf = requestAnimationFrame(loop);
  },
};

/* 键盘：记录按住 + 边沿触发；屏蔽方向键/空格滚动 */
window.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
  if (!e.repeat) Engine.pressed[e.key] = true;
  Engine.keys[e.key] = true;
  AudioSys.unlock();                                // 首次任意按键解锁音频
});
window.addEventListener('keyup', (e) => { Engine.keys[e.key] = false; });
