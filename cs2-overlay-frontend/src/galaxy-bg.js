// Scenes adapted from the supplied CS Tracker backgrounds. All coordinates are CSS pixels.
(() => {
  const TAU = Math.PI * 2;
  const rnd = i => {
    const x = Math.sin(i * 91.7 + 3.1) * 43758.5;
    return x - Math.floor(x);
  };
  const names = ['sakura', 'garden', 'aurora', 'mountains', 'lanterns', 'rain', 'galaxy-live'];

  function paint(c, mode, W, H, t) {
    const s = Math.min(W, H);
    const scale = Math.min(1, s / 460);
    function sky(a, b) {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    }
    function disc(x, y, r, color) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
    }
    function glow(x, y, r, color) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'transparent');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    function stars(n, height) {
      for (let i = 0; i < n; i++) {
        c.globalAlpha = .3 + .5 * Math.abs(Math.sin(t * .8 + i));
        disc((rnd(i) * W + t * 3 * rnd(i + 5)) % W, rnd(i + 1) * height, rnd(i + 2) * 1.3 + .3, '#dfe6ff');
      }
      c.globalAlpha = 1;
    }
    function ridge(base, amp, color, seed) {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(0, H);
      for (let x = 0; x <= W + 8; x += 8) {
        const f = x / scale;
        c.lineTo(x, base - amp * (.6 * Math.abs(Math.sin(f * .004 + seed)) +
          .3 * Math.sin(f * .011 + seed * 3) + .1 * Math.sin(f * .037 + seed)));
      }
      c.lineTo(W, H);
      c.fill();
    }
    function petals(n) {
      for (let i = 0; i < n; i++) {
        const d = (.45 + rnd(i)) * scale;
        const y = (rnd(i + 7) * H + t * 23 * d) % (H + 20) - 10;
        const x = (rnd(i + 9) * W + t * 14 * d + Math.sin(t * .65 + i) * 24 + 32) % (W + 20) - 10;
        c.save();
        c.translate(x, y);
        c.rotate(t * d + i);
        c.scale(d, d * (.3 + .7 * Math.abs(Math.cos(t * 1.1 + i))));
        c.fillStyle = i % 3 ? '#f3a9c4' : '#ffe3e8';
        c.globalAlpha = (.42 + .4 * rnd(i)) * (.42 + .58 * Math.abs(2 * x / W - 1));
        c.beginPath();
        c.moveTo(0, 5);
        c.bezierCurveTo(-6, 0, -3, -6, 0, -3);
        c.bezierCurveTo(3, -6, 6, 0, 0, 5);
        c.fill();
        c.restore();
      }
    }
    function blossom(x, y, r, seed) {
      c.save();
      c.translate(x, y);
      c.rotate(seed);
      c.fillStyle = ['#ce7696', '#eda5bb', '#ffcedd'][seed % 3];
      for (let i = 0; i < 5; i++) {
        c.rotate(TAU / 5);
        c.beginPath();
        c.ellipse(0, -r * .54, r * .34, r * .55, 0, 0, TAU);
        c.fill();
      }
      disc(0, 0, r * .22, '#ffe2b6');
      c.restore();
    }
    function branch(x, y, angle, len, width, depth, seed) {
      const a = angle + Math.sin(t * .5 + seed) * .012;
      const endX = x + Math.cos(a) * len, endY = y + Math.sin(a) * len;
      c.strokeStyle = '#251626';
      c.lineWidth = width;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo((x + endX) / 2, (y + endY) / 2 - len * .12, endX, endY);
      c.stroke();
      if (depth) {
        branch(endX, endY, angle - .49, len * .74, width * .59, depth - 1, seed * 2 + 1);
        branch(endX, endY, angle + .42, len * .70, width * .51, depth - 1, seed * 2 + 2);
      }
      if (depth < 2) for (let i = 0; i < 5; i++) {
        const k = seed * 23 + i;
        blossom(endX + (rnd(k) - .5) * len, endY + (rnd(k + 7) - .5) * len * .76,
          (4 + rnd(k + 4) * 5) * scale, k);
      }
    }

    c.save();
    switch (mode) {
      case 'galaxy-live': {
        sky('#05060a', '#07070d');
        for (let i = 0; i < 14; i++) {
          glow(W * i / 13, H * (1 - i / 13) + Math.sin(t * .1 + i) * 20,
            H * .22, i % 2 ? '#5a6cff18' : '#b58cff14');
        }
        stars(320, H);
        const p = (t % 7) / .9;
        if (p < 1) {
          const x = W * (.2 + .4 * p), y = H * (.1 + .25 * p);
          c.strokeStyle = '#fff';
          c.globalAlpha = 1 - p;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x - 70, y - 44);
          c.stroke();
        }
        break;
      }
      case 'sakura':
        sky('#0c0b1c', '#321b32');
        glow(W * .82, H * .18, s * .32, '#ffc8e536');
        stars(64, H * .62);
        disc(W * .82, H * .18, s * .052, '#f7e6e4');
        ridge(H * .94, H * .14, '#221426', 3);
        ridge(H * .99, H * .11, '#140c18', 2);
        branch(-8, H * .3, -.29, s * .146, s * .017, 4, 1);
        branch(W + 8, H * .76, -2.72, s * .122, s * .014, 4, 2);
        petals(Math.min(78, Math.round(W * H / 21000)));
        break;
      case 'garden': {
        sky('#101a2e', '#3b2b3f');
        glow(W * .14, H * .2, s * .24, '#ffe3b427');
        disc(W * .14, H * .2, s * .06, '#f1e3c6');
        ridge(H * .68, H * .2, '#1c2438', 1);
        ridge(H * .76, H * .08, '#131c26', 4);
        const x = W * .88, y = H * .76, u = s * .0022;
        c.fillStyle = '#0c1a24';
        c.fillRect(0, y, W, H - y);
        c.strokeStyle = '#9fc4d62a';
        for (let i = 0; i < 9; i++) {
          const r = (t * 14 + i * 31) % 90;
          c.globalAlpha = 1 - r / 90;
          c.beginPath();
          c.ellipse(W * rnd(i), H * (.8 + .18 * rnd(i + 3)), r * scale, r * .22 * scale, 0, 0, TAU);
          c.stroke();
        }
        c.globalAlpha = 1;
        for (let i = 0; i < 6; i++) {
          const a = t * (.18 + .1 * rnd(i)) + i * 2;
          c.save();
          c.translate(W * (i % 2 ? .86 : .12) + Math.cos(a) * W * .09, H * (.87 + Math.sin(a) * .05));
          c.rotate(Math.atan2(Math.cos(a) * H * .05, -Math.sin(a) * W * .09));
          c.scale(scale, scale);
          c.fillStyle = i % 3 ? '#e8742f' : '#e9e2d8';
          c.beginPath();
          c.ellipse(0, 0, 17, 5, 0, 0, TAU);
          c.moveTo(-14, 0);
          const tail = Math.sin(t * 6 + i) * 3;
          c.lineTo(-27, tail - 6);
          c.lineTo(-27, tail + 6);
          c.fill();
          c.restore();
        }
        c.save();
        c.translate(x, y);
        c.scale(u, u);
        c.fillStyle = '#a8382f';
        c.fillRect(-55, -120, 11, 125);
        c.fillRect(44, -120, 11, 125);
        c.fillRect(-68, -98, 136, 8);
        c.beginPath();
        c.moveTo(-85, -132);
        c.quadraticCurveTo(0, -112, 85, -132);
        c.lineTo(78, -115);
        c.quadraticCurveTo(0, -100, -78, -115);
        c.fill();
        c.restore();
        c.save();
        c.translate(W * .07, y);
        c.scale(u, u);
        glow(0, -40, 80, '#ffb45555');
        c.fillStyle = '#3a414d';
        c.fillRect(-5, -28, 10, 32);
        c.fillRect(-18, -55, 36, 28);
        c.fillStyle = '#ffc978';
        c.fillRect(-8, -49, 16, 15);
        c.fillStyle = '#3a414d';
        c.beginPath();
        c.moveTo(-30, -54);
        c.lineTo(0, -76);
        c.lineTo(30, -54);
        c.fill();
        c.restore();
        petals(30);
        break;
      }
      case 'aurora':
        sky('#030712', '#0a1822');
        stars(140, H * .75);
        c.globalCompositeOperation = 'lighter';
        for (const [k, color] of ['#3dffb02e', '#35c8ff24', '#9a6bff20'].entries()) {
          for (let x = 0; x < W; x += 5) {
            const y = H * (.2 + .11 * k + Math.sin(x * .004 + t * .25 + k * 2) * .09);
            const h = H * .22 * (.6 + .4 * Math.sin(x * .023 + t * .6 + k));
            const g = c.createLinearGradient(0, y - h, 0, y + 20);
            g.addColorStop(0, 'transparent');
            g.addColorStop(.85, color);
            g.addColorStop(1, 'transparent');
            c.fillStyle = g;
            c.fillRect(x, y - h, 5, h + 20);
          }
        }
        c.globalCompositeOperation = 'source-over';
        ridge(H * .95, H * .2, '#04080e', 5);
        break;
      case 'mountains':
        sky('#1b2230', '#596477');
        disc(W * .78, H * .24, s * .07, '#c8553d');
        ['#475266', '#364154', '#283142', '#1a212f', '#0e131d'].forEach((col, i) => {
          ridge(H * (.55 + i * .11), H * .2, col, i * 1.7 + .5);
          glow((W * rnd(i) + t * 9 * (i + 1)) % (W * 1.6) - W * .3, H * (.57 + i * .11), W * .28, '#aab6c81f');
        });
        break;
      case 'lanterns':
        sky('#080b1c', '#241a33');
        stars(90, H);
        for (let i = 0; i < 28; i++) {
          const d = .35 + rnd(i) * .9, x = rnd(i + 4) * W + Math.sin(t * .5 + i) * 18;
          const y = H + 60 - ((rnd(i + 8) * H + t * 18 * d) % (H + 120)), w = 18 * d * scale;
          glow(x, y, w * 3, '#ff9d3d38');
          c.fillStyle = '#f29a45';
          c.beginPath();
          c.moveTo(x - w * .45, y - w);
          c.lineTo(x + w * .45, y - w);
          c.lineTo(x + w * .65, y + w * .4);
          c.lineTo(x - w * .65, y + w * .4);
          c.fill();
          disc(x, y + w * .25, w * .22, '#fff0b8');
        }
        break;
      case 'rain':
        sky('#070a14', '#17182b');
        for (let i = 0, x = 0; x < W; i++) {
          const w = (45 + rnd(i) * 70) * scale, h = H * (.15 + rnd(i + 2) * .4);
          c.fillStyle = '#0b0e18';
          c.fillRect(x, H - h, w - 4, h);
          for (let yy = H - h + 10; yy < H; yy += 18 * scale) {
            for (let xx = x + 8; xx < x + w - 14 * scale; xx += 14 * scale) {
              if (rnd(xx * 7 + yy) > .82) {
                c.fillStyle = rnd(xx + yy) > .5 ? '#4fd6e8aa' : '#ff6fa899';
                c.fillRect(xx, yy, 5 * scale, 8 * scale);
              }
            }
          }
          x += w;
        }
        c.strokeStyle = '#a9c2ff40';
        c.beginPath();
        for (let i = 0; i < 220; i++) {
          const y = (rnd(i) * H + t * 520 * scale * (.6 + rnd(i + 1))) % H;
          const x = rnd(i + 2) * (W + 200) - y * .15;
          c.moveTo(x, y);
          c.lineTo(x - 3 * scale, y + 18 * scale);
        }
        c.stroke();
        break;
    }
    c.restore();
  }

  class SceneBackground {
    static modes = names;
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.reduce = matchMedia('(prefers-reduced-motion: reduce)');
      this.elapsed = 0;
      this.resize = new ResizeObserver(() => this.draw(true));
      this.tick = now => {
        if (now - this.last >= 32) {
          this.elapsed += Math.min(now - this.last, 80) * this.speed / 1000;
          this.last = now;
          this.draw();
        }
        this.frame = requestAnimationFrame(this.tick);
      };
      this.schedule = () => {
        cancelAnimationFrame(this.frame);
        this.last = performance.now();
        const animate = this.motion === 'animated' || (this.motion !== 'still' && !this.reduce.matches);
        if (this.speed && animate) this.frame = requestAnimationFrame(this.tick);
      };
    }
    draw(resize = false) {
      if (!this.running) return;
      const {clientWidth:w, clientHeight:h} = this.canvas;
      if (!w || !h) return;
      if (resize) {
        const dpr = Math.min(1.5, window.devicePixelRatio || 1);
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      paint(this.ctx, this.mode, w, h, this.elapsed);
    }
    start({mode, speed, motion}) {
      this.running = true;
      this.mode = mode;
      this.motion = motion;
      this.speed = speed;
      this.elapsed = 0;
      this.resize.observe(this.canvas);
      this.reduce.addEventListener('change', this.schedule);
      this.draw(true);
      this.schedule();
    }
    updateOptions({speed, motion}) {
      if (this.speed === speed && this.motion === motion) return;
      this.motion = motion;
      this.speed = speed;
      this.schedule();
    }
    stop() {
      this.running = false;
      cancelAnimationFrame(this.frame);
      this.resize.disconnect();
      this.reduce.removeEventListener('change', this.schedule);
    }
  }
  window.SceneBackground = SceneBackground;
})();
