// The gentle falling effect for a festive theme: snowflakes, confetti,
// hearts, petals, stars or sparkles on a canvas over the page. It ignores
// clicks, pauses while the tab is hidden, uses fewer particles on small
// screens, and draws in colours that show on BUYSELL's white pages.

const PALETTES = {
  snow: ['rgba(125,176,232,.85)', 'rgba(159,197,240,.8)', 'rgba(186,214,245,.9)'],
  confetti: ['#f5b301', '#e53e3e', '#2b6cb0', '#38a169', '#9f7aea', '#ed64a6'],
  'confetti-ng': ['#008751', '#00a862', '#0b6e3f', '#f5b301'],
  hearts: ['#e11d48', '#f43f5e', '#ec4899', '#fb7185'],
  petals: ['#f9a8d4', '#c4b5fd', '#fcd34d', '#86efac', '#93c5fd'],
  stars: ['#f5b301', '#fbbf24', '#fde68a'],
  sparkles: ['#fbbf24', '#f59e0b', '#fde68a'],
};

const random = (min, max) => min + Math.random() * (max - min);

function makeParticle(kind, width, height, anywhere) {
  const colors = PALETTES[kind] || PALETTES.snow;
  const big = kind === 'hearts' || kind === 'stars' || kind === 'petals';
  return {
    x: random(0, width),
    y: anywhere ? random(-height, height) : random(-60, -10),
    size: kind === 'snow' ? random(5, 11) : big ? random(7, 13) : random(5, 9),
    speed: kind === 'sparkles' || kind === 'stars' ? random(0.25, 0.6) : random(0.5, 1.3),
    sway: random(0.4, 1.2),
    phase: random(0, Math.PI * 2),
    rotation: random(0, Math.PI * 2),
    spin: random(-0.03, 0.03),
    color: colors[Math.floor(Math.random() * colors.length)],
    alpha: random(0.55, 0.95),
  };
}

function drawSnowflake(ctx, size) {
  ctx.lineWidth = Math.max(1, size / 7);
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 6; arm += 1) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -size / 2);
    ctx.moveTo(0, -size / 3.2);
    ctx.lineTo(-size / 7, -size / 2.4);
    ctx.moveTo(0, -size / 3.2);
    ctx.lineTo(size / 7, -size / 2.4);
    ctx.stroke();
  }
}

function drawHeart(ctx, size) {
  const s = size / 2;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.6);
  ctx.bezierCurveTo(-s * 1.2, -s * 0.2, -s * 0.6, -s * 1.1, 0, -s * 0.45);
  ctx.bezierCurveTo(s * 0.6, -s * 1.1, s * 1.2, -s * 0.2, 0, s * 0.6);
  ctx.fill();
}

function drawStar(ctx, size, points = 5, inner = 0.45) {
  const outer = size / 2;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : outer * inner;
    const angle = (Math.PI * i) / points - Math.PI / 2;
    ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  ctx.closePath();
  ctx.fill();
}

function drawParticle(ctx, kind, p, time) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rotation);
  ctx.globalAlpha = kind === 'stars' || kind === 'sparkles'
    ? p.alpha * (0.55 + 0.45 * Math.sin(time / 400 + p.phase))
    : p.alpha;
  ctx.fillStyle = p.color;
  ctx.strokeStyle = p.color;
  if (kind === 'snow') {
    drawSnowflake(ctx, p.size);
  } else if (kind === 'hearts') {
    drawHeart(ctx, p.size);
  } else if (kind === 'stars') {
    drawStar(ctx, p.size);
  } else if (kind === 'sparkles') {
    drawStar(ctx, p.size, 4, 0.28);
  } else if (kind === 'petals') {
    ctx.beginPath();
    ctx.ellipse(0, 0, p.size / 2, p.size / 4, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Confetti: a small strip that flips as it falls.
    const flip = Math.abs(Math.cos(time / 300 + p.phase));
    ctx.fillRect(-p.size / 2, (-p.size / 4) * flip, p.size, (p.size / 2) * flip + 1);
  }
  ctx.restore();
}

/** Starts the falling effect; returns a function that stops and removes it. */
export function startFestiveParticles(kind) {
  if (typeof window === 'undefined' || !kind || kind === 'none') return () => {};
  const canvas = document.createElement('canvas');
  canvas.className = 'festive-particles';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return () => {};
  }

  let width = 0;
  let height = 0;
  let particles = [];
  let frame = 0;
  let stopped = false;

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const count = Math.round(Math.min(42, Math.max(14, width / 34)));
    while (particles.length < count) particles.push(makeParticle(kind, width, height, true));
    particles.length = count;
  };

  const tick = (time) => {
    if (stopped) return;
    frame = requestAnimationFrame(tick);
    if (document.hidden) return;
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.y += p.speed;
      p.x += Math.sin(time / 1200 + p.phase) * p.sway * 0.35;
      p.rotation += p.spin;
      if (p.y > height + 20 || p.x < -30 || p.x > width + 30) particles[i] = makeParticle(kind, width, height, false);
      drawParticle(ctx, kind, p, time);
    }
  };

  resize();
  window.addEventListener('resize', resize);
  frame = requestAnimationFrame(tick);

  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    canvas.remove();
  };
}
