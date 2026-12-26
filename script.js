/* ==========================================================
   TiimlineFX — Interactive Engine & Live Running PC Backdrop
   ========================================================== */

(function () {
  'use strict';

  const GOLD = { r: 227, g: 194, b: 126 };    // #E3C27E
  const IVORY = { r: 242, g: 237, b: 230 };   // #F2EDE6
  const SUCCESS = { r: 127, g: 191, b: 142 }; // #7FBF8E

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let paused = prefersReduced;

  /* ---------------- DOM References ---------------- */
  const pcStage = document.querySelector('.pc-stage');
  const pcImage = document.getElementById('pc-image');
  const pcCanvas = document.getElementById('pc-canvas');
  const pcGlass = document.getElementById('pc-glass');
  const ctx = pcCanvas.getContext('2d');

  const headerTc = document.getElementById('header-tc');
  const playheadFill = document.getElementById('playhead-fill');
  const processProgress = document.getElementById('process-progress');
  const processSection = document.getElementById('process');

  const hudRpm = document.getElementById('hud-rpm');
  const hudGpu = document.getElementById('hud-gpu');
  const hudTemp = document.getElementById('hud-temp');
  const rigDot = document.getElementById('rig-dot');
  const glassToggle = document.getElementById('glass-toggle');
  const motionToggle = document.getElementById('motion-toggle');

  /* ---------------- Layout Sync for Pixel-Exact Alignment ---------------- */
  const IMG_W = 1344;
  const IMG_H = 756;
  const IMG_ASPECT = IMG_W / IMG_H;

  let stageW = 1280;
  let stageH = 720;
  let drawRect = { x: 0, y: 0, w: stageW, h: stageH };
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function layoutStage() {
    // Use actual .pc-stage box (excludes scrollbar!) so canvas and photo never drift
    stageW = Math.max(1, pcStage.clientWidth || window.innerWidth);
    stageH = Math.max(1, pcStage.clientHeight || window.innerHeight);
    const viewAspect = stageW / stageH;

    // Cover behavior with slight focus shift on portrait mobile so CPU/GPU/fans stay centered
    const isPortrait = viewAspect < 0.85;
    const focusX = isPortrait ? 0.44 : 0.50;
    const focusY = isPortrait ? 0.46 : 0.50;

    let w, h, x, y;
    if (viewAspect > IMG_ASPECT) {
      w = stageW;
      h = stageW / IMG_ASPECT;
      x = 0;
      y = (stageH - h) * focusY;
    } else {
      h = stageH;
      w = stageH * IMG_ASPECT;
      x = (stageW - w) * focusX;
      y = 0;
    }

    drawRect = { x, y, w, h };

    dpr = Math.min(window.devicePixelRatio || 1, 2);
    pcCanvas.width = Math.round(stageW * dpr);
    pcCanvas.height = Math.round(stageH * dpr);
    pcCanvas.style.width = `${stageW}px`;
    pcCanvas.style.height = `${stageH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function px(nx) { return drawRect.x + nx * drawRect.w; }
  function py(ny) { return drawRect.y + ny * drawRect.h; }
  function sw(nr) { return nr * drawRect.w; }
  function sh(nr) { return nr * drawRect.h; }

  /* ---------------- Exact Hardware Component Map (verified on pc_coord_grid.png) ---------------- */
  const FANS = [
    // Top 3 AIO Radiator Exhaust Fans (horizontal ellipses viewed from below)
    { id: 'top1', cx: 0.319, cy: 0.180, rx: 0.075, ry: 0.024, blades: 9, dir: 1,  phase: 0.0, alpha: 0.62 },
    { id: 'top2', cx: 0.480, cy: 0.180, rx: 0.074, ry: 0.024, blades: 9, dir: 1,  phase: 1.1, alpha: 0.62 },
    { id: 'top3', cx: 0.639, cy: 0.180, rx: 0.074, ry: 0.024, blades: 9, dir: 1,  phase: 2.3, alpha: 0.62 },
    // Rear Left Exhaust Fan
    { id: 'rear', cx: 0.229, cy: 0.365, rx: 0.027, ry: 0.148, blades: 9, dir: -1, phase: 0.5, alpha: 0.72 },
    // Front Right 3 Intake Fans (calibrated flush to physical intake rings)
    { id: 'fr1',  cx: 0.758, cy: 0.298, rx: 0.028, ry: 0.146, blades: 9, dir: 1,  phase: 0.7, alpha: 0.56 },
    { id: 'fr2',  cx: 0.758, cy: 0.604, rx: 0.028, ry: 0.146, blades: 9, dir: 1,  phase: 1.9, alpha: 0.64 },
    // Bottom front fan clipped cleanly at PSU shroud line (y <= 0.946)
    { id: 'fr3',  cx: 0.757, cy: 0.904, rx: 0.028, ry: 0.140, blades: 9, dir: 1,  phase: 3.1, alpha: 0.62, maxClipY: 0.946 }
  ];

  const PUMP = { cx: 0.402, cy: 0.422, rx: 0.032, ry: 0.0568 };

  // Twin braided liquid cooling tubes (smooth multi-segment polylines for coolant pulses)
  const UPPER_TUBE = [
    [0.436, 0.392], [0.452, 0.335], [0.474, 0.292], [0.515, 0.260],
    [0.570, 0.266], [0.635, 0.278], [0.692, 0.256], [0.728, 0.212], [0.742, 0.155]
  ];
  const LOWER_TUBE = [
    [0.436, 0.432], [0.458, 0.365], [0.484, 0.312], [0.524, 0.278],
    [0.578, 0.283], [0.642, 0.295], [0.699, 0.274], [0.735, 0.228], [0.748, 0.175]
  ];

  // Braided 24-pin ATX motherboard power cable
  const ATX_CABLE = [
    [0.524, 0.360], [0.556, 0.392], [0.568, 0.435], [0.560, 0.478], [0.538, 0.506]
  ];

  // Two vertical DDR RAM sticks
  const RAM_STICKS = [
    { x: 0.491, y1: 0.352, y2: 0.504, offset: 0.0 },
    { x: 0.508, y1: 0.352, y2: 0.504, offset: 1.4 }
  ];

  // Motherboard diagnostic / activity LEDs
  const LEDS = [
    { x: 0.520, y: 0.810, color: SUCCESS, size: 2.2, mode: 'power' },   // Power good
    { x: 0.348, y: 0.542, color: GOLD,    size: 1.9, mode: 'nvme' },    // M.2 NVMe activity
    { x: 0.376, y: 0.298, color: GOLD,    size: 1.5, mode: 'vrm', p: 0.0 },
    { x: 0.388, y: 0.298, color: GOLD,    size: 1.5, mode: 'vrm', p: 1.0 },
    { x: 0.400, y: 0.298, color: GOLD,    size: 1.5, mode: 'vrm', p: 2.0 },
    { x: 0.522, y: 0.778, color: IVORY,   size: 1.4, mode: 'cmos' }
  ];

  // Subtle internal chassis airflow particles sweeping intake -> exhaust
  const AIRFLOW = Array.from({ length: 34 }, (_, i) => ({
    x: 0.24 + Math.random() * 0.50,
    y: 0.20 + Math.random() * 0.68,
    speed: 0.08 + Math.random() * 0.14,
    len: 0.018 + Math.random() * 0.032,
    alpha: 0.06 + Math.random() * 0.11,
    kind: i % 3 === 0 ? 'top' : 'rear'
  }));

  /* ---------------- Path Sampling Utility ---------------- */
  function samplePolyline(pts, t) {
    const segs = pts.length - 1;
    const clamped = Math.max(0, Math.min(1, t));
    const f = clamped * segs;
    const i = Math.min(segs - 1, Math.floor(f));
    const lt = f - i;
    const a = pts[i];
    const b = pts[i + 1];
    return [a[0] + (b[0] - a[0]) * lt, a[1] + (b[1] - a[1]) * lt];
  }

  /* ---------------- Scroll & Velocity Telemetry ---------------- */
  let lastScrollY = window.scrollY;
  let scrollProgress = 0;
  let scrollVelocity = 0;
  let smoothVelocity = 0;
  let fanAngle = 0;
  let coolantPhase = 0;
  let lastTime = performance.now();
  let lastHudUpdate = 0;

  function formatTimecode(progress) {
    // Map scroll 0..1 to 00:00:00:00 .. 00:01:30:00 at 24 fps
    const totalFrames = Math.round(progress * 90 * 24);
    const ff = totalFrames % 24;
    const totalSec = Math.floor(totalFrames / 24);
    const ss = totalSec % 60;
    const mm = Math.floor(totalSec / 60) % 60;
    const hh = Math.floor(totalSec / 3600);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
  }

  function updateScrollUI() {
    const doc = document.documentElement;
    const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
    scrollProgress = Math.max(0, Math.min(1, window.scrollY / maxScroll));

    if (playheadFill) {
      playheadFill.style.width = `${(scrollProgress * 100).toFixed(2)}%`;
      playheadFill.classList.toggle('is-active', scrollProgress > 0.008);
    }
    if (headerTc) {
      headerTc.textContent = formatTimecode(scrollProgress);
    }

    if (processSection && processProgress) {
      const rect = processSection.getBoundingClientRect();
      const vp = window.innerHeight;
      const p = Math.max(0, Math.min(1, (vp * 0.78 - rect.top) / (rect.height + vp * 0.2)));
      processProgress.style.width = `${Math.round(p * 100)}%`;
    }
  }

  /* ---------------- Canvas Component Renderers ---------------- */
  function drawFan(fan, angle, loadFactor) {
    const cx = px(fan.cx);
    const cy = py(fan.cy);
    const rx = sw(fan.rx);
    const ry = sh(fan.ry);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();

    if (fan.maxClipY !== undefined) {
      ctx.beginPath();
      ctx.rect(cx - rx - 4, cy - ry - 4, (rx + 4) * 2, py(fan.maxClipY) - (cy - ry - 4));
      ctx.clip();
    }

    // Transform unit circle into perspective fan ellipse
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);

    // Subtle spinning radial rotor blur (soft warm ivory/gold glint inside smoked fan frame)
    const speedGlow = 0.08 + loadFactor * 0.16;
    const count = fan.blades;
    const dir = fan.dir;
    const base = angle * dir + fan.phase;

    for (let i = 0; i < count; i++) {
      const a0 = base + (i * Math.PI * 2) / count;
      const sweep = 0.34 + loadFactor * 0.18;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 0.96, a0, a0 + sweep);
      ctx.closePath();

      // Alternate dark blade sheen and soft warm reflected edge for unmistakable realistic rotation
      ctx.fillStyle = i % 2 === 0
        ? `rgba(${GOLD.r}, ${GOLD.g}, ${GOLD.b}, ${(fan.alpha * (0.14 + speedGlow * 0.65)).toFixed(3)})`
        : `rgba(${IVORY.r}, ${IVORY.g}, ${IVORY.b}, ${(fan.alpha * 0.08).toFixed(3)})`;
      ctx.fill();

      // Crisp leading edge gleam
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * 0.24, Math.sin(a0) * 0.24);
      ctx.lineTo(Math.cos(a0) * 0.94, Math.sin(a0) * 0.94);
      ctx.lineWidth = 0.025;
      ctx.strokeStyle = `rgba(${GOLD.r}, ${GOLD.g}, ${GOLD.b}, ${(fan.alpha * (0.28 + loadFactor * 0.32)).toFixed(3)})`;
      ctx.stroke();
    }

    // Inner hub ring sheen
    ctx.beginPath();
    ctx.arc(0, 0, 0.22, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${GOLD.r}, ${GOLD.g}, ${GOLD.b}, ${(0.22 + loadFactor * 0.25).toFixed(3)})`;
    ctx.lineWidth = 0.035;
    ctx.stroke();

    // Outer diffuser glow breathing subtly with load
    ctx.beginPath();
    ctx.arc(0, 0, 0.97, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${GOLD.r}, ${GOLD.g}, ${GOLD.b}, ${(0.18 + loadFactor * 0.28).toFixed(3)})`;
    ctx.lineWidth = 0.045;
    ctx.stroke();

    ctx.restore();
  }

  function drawPump(t, loadFactor) {
    const cx = px(PUMP.cx);
    const cy = py(PUMP.cy);
    const rx = sw(PUMP.rx);
    const ry = sh(PUMP.ry);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);

    // Rotating infinity-mirror concentric rings pulsing deeper into the pump
    const rings = 5;
    for (let i = 0; i < rings; i++) {
      const cycle = ((t * (0.35 + loadFactor * 0.7) + i / rings) % 1);
      const r = 0.24 + cycle * 0.72;
      const alpha = Math.sin(cycle * Math.PI) * (0.28 + loadFactor * 0.26);

      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${GOLD.r}, ${GOLD.g}, ${GOLD.b}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 0.025 + cycle * 0.015;
      ctx.stroke();
    }

    // Orbiting dual arc shimmer inside infinity block
    const arcAngle = t * (1.8 + loadFactor * 4.2);
    ctx.beginPath();
    ctx.arc(0, 0, 0.88, arcAngle, arcAngle + 1.15);
    ctx.strokeStyle = `rgba(${IVORY.r}, ${IVORY.g}, ${IVORY.b}, ${(0.35 + loadFactor * 0.35).toFixed(3)})`;
    ctx.lineWidth = 0.05;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 0.88, arcAngle + Math.PI, arcAngle + Math.PI + 0.85);
    ctx.strokeStyle = `rgba(${GOLD.r}, ${GOLD.g}, ${GOLD.b}, ${(0.30 + loadFactor * 0.38).toFixed(3)})`;
    ctx.lineWidth = 0.045;
    ctx.stroke();

    ctx.restore();
  }

  function drawTubeFlow(pts, phase, reverse, color, loadFactor) {
    const pulses = 3;
    const width = Math.max(1.8, sw(0.0042));

    ctx.save();
    ctx.lineCap = 'round';

    for (let p = 0; p < pulses; p++) {
      let head = (phase + p / pulses) % 1;
      if (reverse) head = 1 - head;
      const span = 0.14;
      const steps = 10;

      for (let s = 0; s < steps; s++) {
        const f0 = s / steps;
        const f1 = (s + 1) / steps;
        const t0 = head - (reverse ? -1 : 1) * f0 * span;
        const t1 = head - (reverse ? -1 : 1) * f1 * span;
        if (t0 < 0 || t0 > 1 || t1 < 0 || t1 > 1) continue;

        const a = samplePolyline(pts, t0);
        const b = samplePolyline(pts, t1);
        const alpha = (1 - f0) * (0.28 + loadFactor * 0.34);

        ctx.beginPath();
        ctx.moveTo(px(a[0]), py(a[1]));
        ctx.lineTo(px(b[0]), py(b[1]));
        ctx.strokeStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = width * (1 - f0 * 0.45);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawRamAndCable(t, loadFactor) {
    ctx.save();
    // Vertical breathing gold telemetry bars on both DDR RAM sticks
    RAM_STICKS.forEach((stick) => {
      const x = px(stick.x);
      const y1 = py(stick.y1);
      const y2 = py(stick.y2);
      const wave = 0.5 + 0.5 * Math.sin(t * (1.8 + loadFactor * 4.5) + stick.offset);

      ctx.strokeStyle = `rgba(${GOLD.r}, ${GOLD.g}, ${GOLD.b}, ${(0.18 + wave * 0.34 + loadFactor * 0.16).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.6, sw(0.0022));
      ctx.beginPath();
      ctx.moveTo(x, y1);
      ctx.lineTo(x, y2);
      ctx.stroke();

      // Traveling read/write data glint along each DIMM
      const ptY = y1 + (y2 - y1) * ((t * (0.55 + loadFactor * 1.4) + stick.offset * 0.35) % 1);
      ctx.fillStyle = `rgba(${IVORY.r}, ${IVORY.g}, ${IVORY.b}, ${(0.45 + loadFactor * 0.35).toFixed(3)})`;
      ctx.fillRect(x - 1.5, ptY - 6, 3, 12);
    });

    // Subtle current shimmer pulsing down the 24-pin braided ATX cable
    drawTubeFlow(ATX_CABLE, (t * (0.3 + loadFactor * 0.8)) % 1, false, GOLD, loadFactor * 0.6);
    ctx.restore();
  }

  function drawGpuActivity(t, loadFactor) {
    // Subtle warm glow across the MSI GEFORCE RTX aluminum heatsink fin array & badge
    const x1 = px(0.275);
    const x2 = px(0.460);
    const yBadge = py(0.673);
    const pulse = 0.5 + 0.5 * Math.sin(t * (1.6 + loadFactor * 5.0));

    ctx.save();
    // Illuminated GPU edge scan line
    const scanX = x1 + (x2 - x1) * ((t * (0.28 + loadFactor * 0.9)) % 1);
    ctx.strokeStyle = `rgba(${GOLD.r}, ${GOLD.g}, ${GOLD.b}, ${(0.14 + pulse * 0.18 + loadFactor * 0.24).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.2, sh(0.0025));
    ctx.beginPath();
    ctx.moveTo(x1, py(0.654));
    ctx.lineTo(x2, py(0.654));
    ctx.stroke();

    // Soft bright tick sliding across heatsink edge under active load
    ctx.strokeStyle = `rgba(${IVORY.r}, ${IVORY.g}, ${IVORY.b}, ${(0.28 + loadFactor * 0.42).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.8, sh(0.0032));
    ctx.beginPath();
    ctx.moveTo(Math.max(x1, scanX - sw(0.015)), py(0.654));
    ctx.lineTo(Math.min(x2, scanX + sw(0.015)), py(0.654));
    ctx.stroke();

    // Very faint ambient reflection beneath badge
    const glowGrad = ctx.createRadialGradient(
      px(0.382), yBadge, 2,
      px(0.382), yBadge, sw(0.085)
    );
    glowGrad.addColorStop(0, `rgba(${GOLD.r}, ${GOLD.g}, ${GOLD.b}, ${(0.08 + pulse * 0.05 + loadFactor * 0.10).toFixed(3)})`);
    glowGrad.addColorStop(1, 'rgba(227, 194, 126, 0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(px(0.25), py(0.61), sw(0.26), sh(0.13));

    ctx.restore();
  }

  function drawLeds(t, loadFactor) {
    ctx.save();
    LEDS.forEach((led) => {
      let intensity = 0.4;
      if (led.mode === 'power') {
        intensity = 0.65 + 0.3 * Math.sin(t * 1.4);
      } else if (led.mode === 'nvme') {
        // Authentic intermittent NVMe read/write blink
        const n = Math.sin(t * (11 + loadFactor * 22)) * Math.sin(t * 3.7);
        intensity = n > 0.35 ? 0.95 : 0.12;
      } else if (led.mode === 'vrm') {
        intensity = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * (3.2 + loadFactor * 6) + led.p));
      } else {
        intensity = 0.22 + 0.12 * Math.sin(t * 0.9);
      }

      const x = px(led.x);
      const y = py(led.y);
      const r = led.size * (0.9 + loadFactor * 0.25);

      ctx.beginPath();
      ctx.arc(x, y, r * 2.8, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${led.color.r}, ${led.color.g}, ${led.color.b}, ${(intensity * 0.24).toFixed(3)})`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${led.color.r}, ${led.color.g}, ${led.color.b}, ${intensity.toFixed(3)})`;
      ctx.fill();
    });
    ctx.restore();
  }

  function drawAirflow(dt, loadFactor) {
    ctx.save();
    ctx.lineCap = 'round';
    const mult = 0.65 + loadFactor * 2.2;

    AIRFLOW.forEach((p) => {
      p.x -= p.speed * mult * dt;
      if (p.kind === 'top') {
        p.y -= p.speed * 0.55 * mult * dt;
      } else {
        p.y += (0.36 - p.y) * dt * 0.35 * mult;
      }

      if (p.x < 0.235 || p.y < 0.19) {
        p.x = 0.72 + Math.random() * 0.03;
        p.y = 0.22 + Math.random() * 0.64;
      }

      const dx = p.len * (0.8 + loadFactor * 0.85);
      const dy = p.kind === 'top' ? -dx * 0.38 : (p.y - 0.36) * 0.025;
      const alpha = p.alpha * (0.7 + loadFactor * 0.9);

      ctx.beginPath();
      ctx.moveTo(px(p.x), py(p.y));
      ctx.lineTo(px(p.x + dx), py(p.y + dy));
      ctx.strokeStyle = `rgba(${IVORY.r}, ${IVORY.g}, ${IVORY.b}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    ctx.restore();
  }

  /* ---------------- Main Animation Loop ---------------- */
  function renderFrame(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    // Measure live scroll velocity
    const curY = window.scrollY;
    const rawVel = Math.abs(curY - lastScrollY) / Math.max(dt, 0.008);
    lastScrollY = curY;

    scrollVelocity = Math.min(1, rawVel / 1800);
    smoothVelocity += (scrollVelocity - smoothVelocity) * Math.min(1, dt * 6);

    // Combine scroll position load + live scroll velocity spike
    const loadFactor = Math.min(1, 0.12 + scrollProgress * 0.28 + smoothVelocity * 0.85);
    const t = now / 1000;

    if (!paused) {
      fanAngle += dt * (4.2 + loadFactor * 16.5);
      coolantPhase = (coolantPhase + dt * (0.28 + loadFactor * 0.92)) % 1;
    }

    ctx.clearRect(0, 0, stageW, stageH);

    // Draw the real PC chassis photo inside the SAME canvas coordinate space
    // so hardware animations lock pixel-perfectly on EVERY desktop & phone aspect ratio.
    if (pcImage && pcImage.complete && pcImage.naturalWidth > 0) {
      if (!pcImage.classList.contains('is-drawn-on-canvas')) {
        pcImage.classList.add('is-drawn-on-canvas');
      }
      ctx.drawImage(pcImage, drawRect.x, drawRect.y, drawRect.w, drawRect.h);
    }

    // Draw all animated real PC hardware components in physical depth order
    drawAirflow(paused ? 0 : dt, loadFactor);
    FANS.forEach((fan) => drawFan(fan, fanAngle, loadFactor));
    drawPump(paused ? 0 : t, loadFactor);
    drawRamAndCable(paused ? 0 : t, loadFactor);
    drawTubeFlow(UPPER_TUBE, coolantPhase, false, GOLD, loadFactor);
    drawTubeFlow(LOWER_TUBE, coolantPhase, true, IVORY, loadFactor);
    drawGpuActivity(paused ? 0 : t, loadFactor);
    drawLeds(paused ? 0 : t, loadFactor);

    // Update corner telemetry smoothly (~8 times/sec)
    if (now - lastHudUpdate > 120) {
      lastHudUpdate = now;
      if (hudRpm) hudRpm.textContent = String(Math.round(880 + loadFactor * 1120));
      if (hudGpu) hudGpu.textContent = String(Math.round(14 + loadFactor * 74));
      if (hudTemp) hudTemp.textContent = String(Math.round(38 + loadFactor * 26));
    }

    requestAnimationFrame(renderFrame);
  }

  /* ---------------- Controls: Glass Opacity & Motion Pause ---------------- */
  const glassModes = ['smoked', 'subtle', 'clear'];
  const glassLabels = { smoked: 'Glass: Smoked', subtle: 'Glass: Subtle', clear: 'Glass: Clear' };
  let glassIndex = 0;

  if (glassToggle && pcGlass) {
    glassToggle.addEventListener('click', () => {
      glassIndex = (glassIndex + 1) % glassModes.length;
      const mode = glassModes[glassIndex];
      pcGlass.setAttribute('data-mode', mode);
      glassToggle.textContent = glassLabels[mode];
    });
  }

  function syncPauseUI() {
    if (motionToggle) {
      motionToggle.setAttribute('aria-pressed', String(paused));
      motionToggle.textContent = paused ? 'Run' : 'Pause';
    }
    if (rigDot) {
      rigDot.classList.toggle('is-paused', paused);
    }
  }

  if (motionToggle) {
    motionToggle.addEventListener('click', () => {
      paused = !paused;
      syncPauseUI();
    });
  }
  syncPauseUI();

  /* ---------------- Mobile Navigation Drawer ---------------- */
  const menuToggle = document.getElementById('menu-toggle');
  const siteNav = document.getElementById('site-nav');

  if (menuToggle && siteNav) {
    menuToggle.addEventListener('click', () => {
      const open = menuToggle.getAttribute('aria-expanded') === 'true';
      menuToggle.setAttribute('aria-expanded', String(!open));
      siteNav.classList.toggle('is-open', !open);
    });

    siteNav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        menuToggle.setAttribute('aria-expanded', 'false');
        siteNav.classList.remove('is-open');
      });
    });
  }

  /* ---------------- Lazy YouTube Click-to-Play Facades ---------------- */
  document.querySelectorAll('.video-facade').forEach((facade) => {
    const btn = facade.querySelector('.video-play-btn');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const videoId = facade.getAttribute('data-yt-id');
      const title = facade.getAttribute('data-yt-title') || 'YouTube video player';
      if (!videoId) return;

      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`;
      iframe.title = title;
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;

      facade.innerHTML = '';
      facade.appendChild(iframe);
    });
  });

  /* ---------------- Work Category Filter ---------------- */
  const filterButtons = document.querySelectorAll('.filter-btn');
  const workCards = document.querySelectorAll('.work-card');

  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const filter = button.getAttribute('data-filter');

      filterButtons.forEach((b) => {
        const active = b === button;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });

      workCards.forEach((card) => {
        const cat = card.getAttribute('data-category');
        const show = filter === 'all' || cat === filter;
        card.classList.toggle('is-hidden', !show);
      });
    });
  });

  /* ---------------- Contact Form Validation ---------------- */
  const form = document.getElementById('contact-form');
  const statusEl = document.getElementById('form-status');

  if (form && statusEl) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      let valid = true;

      const fields = [
        { id: 'name', errId: 'err-name', msg: 'Please enter your name.' },
        { id: 'email', errId: 'err-email', msg: 'Please enter a valid email address.', email: true },
        { id: 'service', errId: 'err-service', msg: 'Please choose a service.' },
        { id: 'message', errId: 'err-message', msg: 'Please tell us briefly about your project.' }
      ];

      fields.forEach((f) => {
        const input = document.getElementById(f.id);
        const err = document.getElementById(f.errId);
        if (!input || !err) return;

        const val = input.value.trim();
        const bad = !val || (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val));
        input.classList.toggle('is-invalid', bad);
        err.textContent = bad ? f.msg : '';
        if (bad) valid = false;
      });

      if (!valid) {
        statusEl.className = 'form-status is-error';
        statusEl.textContent = 'Please check the highlighted fields above.';
        return;
      }

      statusEl.className = 'form-status is-success';
      statusEl.textContent = 'Inquiry validated! Connect Formspree, Web3Forms, or Netlify Forms to deliver submissions directly to your inbox.';
      form.reset();
    });
  }

  /* ---------------- Boot ---------------- */
  layoutStage();
  updateScrollUI();
  window.addEventListener('resize', layoutStage, { passive: true });
  window.addEventListener('scroll', updateScrollUI, { passive: true });
  requestAnimationFrame(renderFrame);
})();
