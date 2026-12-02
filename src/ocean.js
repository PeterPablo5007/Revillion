import { TIERS } from './game.js';

const TWO_PI = Math.PI * 2;
const MILESTONES = TIERS.slice(1).map(tier => tier.points * 10);

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

export class Ocean {
  constructor(canvas, prefersReducedMotion) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.reduce = prefersReducedMotion;
    this.depth = 0;
    this.palette = '#73cbf5';
    this.tween = null;
    this.burst = null;
    this.lastFrame = 0;
    const rand = random(1389);
    this.drift = Array.from({ length: 150 }, () => [rand(), rand(), rand(), rand(), rand()]);
    this.resize();
    addEventListener('resize', () => this.resize(), { passive: true });
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  resize() {
    this.w = innerWidth;
    this.h = innerHeight;
    const density = Math.min(devicePixelRatio || 1, this.w > 1400 ? 1.35 : 1.6);
    this.canvas.width = Math.round(this.w * density);
    this.canvas.height = Math.round(this.h * density);
    this.ctx.setTransform(density, 0, 0, density, 0, 0);
    this.surface = this.makeSurface();
    this.draw(performance.now());
  }

  setDepth(depth, tier = 0) {
    this.tween = null;
    this.burst = null;
    this.depth = depth;
    this.palette = tier ? TIERS[tier].color : '#73cbf5';
    this.draw(performance.now());
  }

  descend({ base, tier, update, complete }) {
    this.tween = {
      base, tier, update, complete,
      start: performance.now(), duration: this.reduce() ? 190 : TIERS[tier].time, passed: 0
    };
    this.burst = null;
  }

  frame(now) {
    const tween = this.tween;
    if (tween) {
      const { base, tier, update, complete, start, duration } = tween;
      const elapsed = Math.min(1, Math.max(0, (now - start) / duration));
      const p = this.reduce() && elapsed < 1 ? 0 : elapsed;
      const eased = p * p * (3 - 2 * p);
      const distance = p === 1 ? TIERS[tier].points * 10 : Math.min(.998, Math.max(0, eased)) * TIERS[tier].points * 10;
      this.depth = base + distance;
      const threshold = MILESTONES.findLastIndex(m => distance >= m) + 1;
      if (threshold > tween.passed && threshold < tier) {
        tween.passed = threshold;
        this.palette = TIERS[threshold].color;
      }
      update(distance, tween.passed, p);
      if (p === 1) {
        this.palette = TIERS[tier].color;
        this.burst = { tier, start: now };
        this.tween = null;
        complete();
      }
      this.draw(now);
      this.lastFrame = now;
    } else if (!this.reduce() && now - this.lastFrame >= 1000 / 60) {
      this.draw(now);
      this.lastFrame = now;
    }
    requestAnimationFrame(this.frame);
  }

  makeSurface() {
    const mask = document.createElement('canvas');
    const w = mask.width = Math.min(1000, this.w);
    const h = mask.height = 320;
    const ctx = mask.getContext('2d');
    const rand = random(946);
    for (let row = 1; row < 33; row++) {
      const height = Math.pow(row / 33, 2.1) * h;
      for (let j = 0; j < 43; j++) {
        const x = rand() * w;
        const len = 8 + rand() * (20 + height * .27);
        const y = height + rand() * (3 + height * .08);
        const amplitude = 1 + rand() * (1 + height * .04);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.bezierCurveTo(x + len * .22, y - amplitude * 2, x + len * .57, y + amplitude, x + len, y - amplitude * .5);
        ctx.lineWidth = rand() * (1.8 + height * .012) + .35;
        ctx.strokeStyle = 'rgba(149,228,249,' + (rand() * .44) + ')';
        ctx.stroke();
        if (j % 5 === 0) {
          ctx.beginPath();
          ctx.moveTo(x + len * .14, y + 2);
          ctx.quadraticCurveTo(x + len * .3, y + 11, x + len * .54, y + 5);
          ctx.strokeStyle = '#a3e5f119';
          ctx.stroke();
        }
      }
    }
    ctx.globalCompositeOperation = 'destination-in';
    const fade = ctx.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, '#fff');
    fade.addColorStop(.34, '#eee');
    fade.addColorStop(.78, '#8886');
    fade.addColorStop(1, '#0000');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, h);
    return mask;
  }

  draw(now) {
    const { ctx, w, h, depth } = this;
    if (!w || !h) return;
    const mid = this.reduce() ? 0 : (now / 1000) % 3600;
    const deep = Math.min(1, depth / 4400);
    const plunge = this.tween && !this.reduce() ? 1 : 0;
    const camera = depth * .24;
    const background = ctx.createLinearGradient(0, 0, 0, h);
    background.addColorStop(0, 'hsl(' + (202 + deep * 25) + ', 71%, ' + (27 - deep * 17) + '%)');
    background.addColorStop(.39, 'hsl(' + (209 + deep * 14) + ', 77%, ' + (18 - deep * 9) + '%)');
    background.addColorStop(1, '#020916');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
    const lightX = w * .38;
    const topY = Math.max(-h, -camera * .5);
    const halo = ctx.createRadialGradient(lightX, topY, 1, lightX, topY, Math.max(w * .68, h * .7));
    halo.addColorStop(0, 'rgba(117,233,250,' + (.68 - deep * .52) + ')');
    halo.addColorStop(.43, 'rgba(40,139,191,' + (.27 - deep * .12) + ')');
    halo.addColorStop(1, 'rgba(0,33,71,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    if (depth < 1600) {
      ctx.globalAlpha = Math.max(0, .86 - depth / 1860);
      ctx.drawImage(this.surface, 0, -camera * .49 + Math.sin(mid * .55) * 2, w, Math.min(h * .32, 245));
      ctx.globalAlpha = 1;
    }

    const rays = ctx.createLinearGradient(0, 0, 0, h * .82);
    rays.addColorStop(0, 'rgba(174,242,255,' + (.20 - deep * .145) + ')');
    rays.addColorStop(.48, 'rgba(106,211,242,' + (.082 - deep * .052) + ')');
    rays.addColorStop(1, 'rgba(67,184,238,0)');
    ctx.fillStyle = rays;
    for (let i = 0; i < 9; i++) {
      const x = w * (.12 + i * .089) + Math.sin(mid * .4 + i * 2) * 19;
      const drift = w * (-.21 + i * .075);
      const breadth = w * (.012 + (i % 3) * .006);
      ctx.beginPath();
      ctx.moveTo(x - breadth, topY - 30);
      ctx.lineTo(x + breadth, topY - 30);
      ctx.lineTo(x + drift + breadth * 4, h * .82);
      ctx.lineTo(x + drift - breadth * 3, h * .82);
      ctx.closePath();
      ctx.fill();
    }

    const edge = ctx.createRadialGradient(w * .5, h * .4, Math.min(w, h) * .20, w * .5, h * .44, Math.max(w, h) * .69);
    edge.addColorStop(0, '#02091600');
    edge.addColorStop(1, '#010714aa');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, w, h);

    this.school(mid, camera, .17, .38, 1);
    this.school(mid, camera, .74, .26, -1);
    this.ridge(h * .89, 196, '#07172ab7', .045);
    this.ridge(h * 1.05, 197, '#040c1b', .12);

    const tint = ctx.createRadialGradient(w * .5, h * .64, 0, w * .5, h * .64, Math.min(w, h) * .64);
    tint.addColorStop(0, this.palette + (plunge ? '40' : '21'));
    tint.addColorStop(1, this.palette + '00');
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, w, h);
    this.jelly(w * .13, h * .64, Math.min(w, 1200) * .024, mid, camera, 0);
    this.jelly(w * .86, h * .57, Math.min(w, 1200) * .038, mid, camera, 3);
    this.jelly(w * .93, h * .76, Math.min(w, 1200) * .014, mid, camera, 9);
    this.particles(mid, camera, plunge);
    if (this.burst && !this.reduce() && this.burst.tier) this.drawBurst(now);
  }

  ridge(level, seed, color, parallax) {
    const { ctx, w, h } = this;
    const rand = random(seed);
    const shift = (this.depth * parallax) % (h * .25);
    const count = 35;
    ctx.beginPath();
    ctx.moveTo(0, h + 20);
    for (let i = 0; i <= count; i++) {
      const step = i / count;
      const slope = Math.pow(Math.abs(step - .5) * 2, 2.6);
      const y = level - shift - h * slope * .18 - rand() * (h * (.02 + slope * .05));
      ctx.lineTo(step * w, y);
    }
    ctx.lineTo(w, h + 20);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  school(t, camera, px, py, direction) {
    const { ctx, w, h } = this;
    const rand = random(px * 1000);
    for (let i = 0; i < 16; i++) {
      const x = (w + (px + rand() * .142) * w + t * 5 * direction) % w;
      const y = (((py + rand() * .079) * h - camera * .34 + h * 9) % h);
      const s = 2 + rand() * Math.min(6, w / 150);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(direction, 1);
      ctx.fillStyle = '#06192c83';
      ctx.beginPath();
      ctx.moveTo(-s, 0);
      ctx.quadraticCurveTo(1, -s * .7, s, 0);
      ctx.quadraticCurveTo(0, s * .72, -s, 0);
      ctx.lineTo(-s * 1.5, s * .5);
      ctx.lineTo(-s * 1.55, -s * .48);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  jelly(x, y, size, time, camera, phase) {
    const { ctx, h } = this;
    if (size < 8) return;
    const pulse = Math.sin(time * 1.25 + phase);
    const width = size * (1 + pulse * .11);
    const offset = (camera * (.49 + phase * .017)) % (h * 1.4);
    const height = (((y - offset + h * 3.1) % (h * 1.4)) - h * .3);
    ctx.save();
    ctx.translate(x + Math.sin(time * .45 + phase) * 12, height + pulse * 5);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 2.7);
    glow.addColorStop(0, this.palette + '37');
    glow.addColorStop(1, this.palette + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(-size * 3, -size * 3, size * 6, size * 6);
    ctx.lineWidth = .9;
    ctx.strokeStyle = this.palette + '54';
    for (let i = -3; i <= 3; i++) {
      const start = i * width * .21;
      const sway = Math.sin(time * 1.27 + i + phase) * size * .4;
      ctx.beginPath();
      ctx.moveTo(start, 0);
      ctx.bezierCurveTo(start - sway, size * .7, start + sway, size * 1.4, start + sway * .37, size * (1.65 + (i + 3) % 3 * .37));
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-width, 0);
    ctx.bezierCurveTo(-width, -size * 1.4, width, -size * 1.4, width, 0);
    ctx.quadraticCurveTo(0, size * .4, -width, 0);
    ctx.fillStyle = this.palette + '38';
    ctx.fill();
    ctx.strokeStyle = this.palette + '8c';
    ctx.stroke();
    ctx.restore();
  }

  particles(t, camera, plunge) {
    const { ctx, w, h } = this;
    const color = this.palette;
    for (const [x, y, z, speed, feature] of this.drift) {
      const px = (x * w + Math.sin(t * .53 + z * 18) * (5 + z * 19) + w) % w;
      const py = (y * h - t * (2 + speed * 14) - camera * (.3 + z) + h * 1000) % h;
      const size = z * 1.9 + .35;
      ctx.globalAlpha = .14 + feature * .52;
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.beginPath();
      if (feature > .88 && z > .46) {
        ctx.lineWidth = .75;
        ctx.arc(px, py, size * 1.48, 0, TWO_PI);
        ctx.stroke();
      } else if (plunge && z > .62) {
        ctx.fillRect(px, py, size * .7, size * (3 + speed * 7));
      } else {
        ctx.arc(px, py, size * .65, 0, TWO_PI);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawBurst(now) {
    const { ctx, w, h, burst } = this;
    const p = (now - burst.start) / (burst.tier === 5 ? 1700 : 850);
    if (p > 1) { this.burst = null; return; }
    const rand = random(1119);
    ctx.fillStyle = TIERS[burst.tier].color;
    const count = [0, 15, 22, 34, 50, 100][burst.tier];
    for (let i = 0; i < count; i++) {
      const angle = rand() * TWO_PI;
      const distance = Math.min(w, h) * (rand() * .66 + .1) * (1 - (1 - p) ** 2);
      const size = (1 + rand() * 3.6) * (1 - p * .67);
      ctx.globalAlpha = (1 - p) ** 1.35;
      ctx.fillRect(w * .5 + Math.cos(angle) * distance, h * .49 + Math.sin(angle) * distance, size, size * (burst.tier === 5 ? 2 : 1));
    }
    ctx.globalAlpha = 1;
  }
}
