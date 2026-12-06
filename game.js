/**
 * Magma Heliostat (G0701)
 * ---------------------------------------------------------------------------
 * Level 1: Heliostat mirror alignment onto a moving solar collector.
 * Level 2: Adds cycling volcanic basalt vents (inactive safe / active hazard).
 */

"use strict";

// ============================================================================
// 1. CONFIGURATION & LEVEL DEFINITIONS
// ============================================================================

const CONFIG = {
  // Fixed logical resolution (16:9). Canvas scales smoothly to fit laptop screens.
  WIDTH: 1280,
  HEIGHT: 720,
  MAX_DELTA_TIME: 0.05,
  EMBER_COUNT: 32,

  // Solar aperture (top-left) and heliostat pedestal (lower-left)
  SUN_POS: { x: 170, y: 75 },
  MIRROR: {
    x: 360,
    y: 555,
    length: 128,
    minAngle: -0.26, // ~ -15 deg (sweeps beam left/high)
    maxAngle: 0.54,  // ~ +31 deg (sweeps beam right/low)
    startAngle: 0.22,
    rotateSpeed: 0.95, // radians per second
    interactRadius: 150, // generous radius around mount & pedestal
  },

  // Moving collector path across the upper-right volcanic chamber
  COLLECTOR: {
    startX: 560,
    endX: 1100,
    y: 215,
    radius: 32,
  },

  // Controllable 2D volcanic acolyte character
  PLAYER: {
    startX: 760,
    startY: 540,
    radius: 22,
    hitRadius: 16,   // tight collision radius for fair hazard detection
    maxSpeed: 280,   // pixels per second
    smoothing: 14,   // higher = snappier acceleration & braking
    boundPadding: { x: 34, top: 44, bottom: 42 },
  },

  // Basalt vent timing (used in Level 2)
  VENT: {
    radius: 40,
    hazardRadius: 34,
    inactiveDuration: 2.6, // seconds safe
    warningDuration: 0.75, // final portion of inactive state that telegraphs eruption
    activeDuration: 2.2,   // seconds erupting (dangerous)
  },

  COLORS: {
    skyTop: "#120c0e",
    skyBottom: "#241311",
    magmaGlow: "rgba(255, 87, 34, 0.26)",
    gridLine: "rgba(255, 170, 100, 0.06)",
    basaltDark: "#1c1315",
    basaltRim: "#3a2521",
    bronze: "#b87a3d",
    gold: "#ffd166",
    sunCore: "#fff4cc",
    ember: "#ff9800",
    magma: "#ff5722",
    textLight: "#f6ede4",
    textMuted: "#b8a398",
  },
};

const LEVELS = {
  1: {
    chamberLabel: "01",
    collectorSpeed: 115,
    chargeRate: 24,
    vents: [],
  },
  2: {
    chamberLabel: "02",
    collectorSpeed: 145,
    chargeRate: 20,
    // Staggered volcanic basalt vents across Chamber 02 (clear of player spawn & mount ring)
    vents: [
      { x: 548, y: 535, phaseOffset: 0.0 },
      { x: 492, y: 405, phaseOffset: 2.4 },
      { x: 705, y: 400, phaseOffset: 1.2 },
      { x: 910, y: 515, phaseOffset: 3.1 },
      { x: 215, y: 425, phaseOffset: 1.8 },
    ],
  },
};

// ============================================================================
// 2. DOM REFERENCES & CANVAS CONTEXT
// ============================================================================

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

const ui = {
  toggleBtn: document.getElementById("btn-toggle"),
  resetBtn: document.getElementById("btn-reset"),
  statusText: document.getElementById("status-text"),
  chamberVal: document.getElementById("hud-chamber"),
  chargeVal: document.getElementById("hud-charge"),
  mirrorsVal: document.getElementById("hud-mirrors"),
  completionOverlay: document.getElementById("level-complete-overlay"),
  completionEyebrow: document.getElementById("completion-eyebrow"),
  completionTitle: document.getElementById("completion-title"),
  completionMessage: document.getElementById("completion-message"),
  completionScore: document.getElementById("completion-score"),
  nextLevelBtn: document.getElementById("btn-next-level"),
  loseOverlay: document.getElementById("lose-overlay"),
  loseScore: document.getElementById("lose-score"),
  restartLevelBtn: document.getElementById("btn-restart-level"),
};

// ============================================================================
// 3. GAME STATE
// ============================================================================

const state = {
  level: 1,
  isRunning: true,
  elapsedTime: 0,
  lastFrameTime: 0,
  embers: [],

  keys: {
    left: false,  // A key (mirror left)
    right: false, // D key (mirror right)
  },

  playerKeys: {
    up: false,
    down: false,
    left: false,
    right: false,
  },

  player: {
    x: CONFIG.PLAYER.startX,
    y: CONFIG.PLAYER.startY,
    vx: 0,
    vy: 0,
    facingX: 0,
    facingY: -1,
    strideTime: 0,
    trailTimer: 0,
    trails: [],
  },

  mirror: {
    x: CONFIG.MIRROR.x,
    y: CONFIG.MIRROR.y,
    angle: CONFIG.MIRROR.startAngle,
    isPlayerNear: false,
    isInteracting: false,
  },

  collector: {
    x: CONFIG.COLLECTOR.startX,
    y: CONFIG.COLLECTOR.y,
    direction: 1, // 1 = moving right, -1 = moving left
    isIlluminated: false,
    hitPoint: null,
  },

  beam: {
    endX: CONFIG.MIRROR.x,
    endY: CONFIG.MIRROR.y,
  },

  vents: [],
  illumination: 0, // 0 to 100%
  isCharged: false,
  levelCompleted: false, // Prevents completion screen from triggering repeatedly
  hasLost: false,
};

/**
 * Generates ambient floating volcanic embers for atmosphere.
 */
function createEmbers(count) {
  const embers = [];
  for (let i = 0; i < count; i++) {
    embers.push({
      x: Math.random() * CONFIG.WIDTH,
      y: Math.random() * CONFIG.HEIGHT,
      radius: 1.2 + Math.random() * 2.4,
      speedY: 16 + Math.random() * 28,
      driftPhase: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.65,
    });
  }
  return embers;
}

/**
 * Builds cycling basalt vents for the active level.
 */
function createLevelVents(levelNumber) {
  const levelCfg = LEVELS[levelNumber] || LEVELS[1];
  return levelCfg.vents.map((ventDef) => ({
    x: ventDef.x,
    y: ventDef.y,
    radius: CONFIG.VENT.radius,
    hazardRadius: CONFIG.VENT.hazardRadius,
    cycleTime: ventDef.phaseOffset,
    isActive: false,
    isWarning: false,
    plumePhase: Math.random() * Math.PI * 2,
  }));
}

// ============================================================================
// 4. RESPONSIVE CANVAS SIZING
// ============================================================================

/**
 * Keeps the canvas sharp on high-DPI laptop screens while preserving the
 * logical 1280x720 coordinate system for all drawing and gameplay math.
 */
function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = CONFIG.WIDTH * dpr;
  canvas.height = CONFIG.HEIGHT * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// ============================================================================
// 5. OPTICS & GEOMETRY HELPERS
// ============================================================================

/**
 * Normalizes a 2D vector to unit length.
 */
function normalize(dx, dy) {
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/**
 * Computes the reflected beam direction from the mirror's surface normal.
 * Angle 0 is horizontal with normal pointing straight up (0, -1).
 */
function getReflectedDirection(mirrorAngle) {
  const incoming = normalize(
    state.mirror.x - CONFIG.SUN_POS.x,
    state.mirror.y - CONFIG.SUN_POS.y
  );

  // Mirror surface normal rotates clockwise with positive angle
  const nx = Math.sin(mirrorAngle);
  const ny = -Math.cos(mirrorAngle);

  // Standard reflection formula: R = I - 2 * (I · N) * N
  const dot = incoming.x * nx + incoming.y * ny;
  return {
    x: incoming.x - 2 * dot * nx,
    y: incoming.y - 2 * dot * ny,
  };
}

/**
 * Returns distance `t` along ray (ox, oy) + t*(dx, dy) where it hits a circle,
 * or null if the ray misses.
 */
function intersectRayCircle(ox, oy, dx, dy, cx, cy, radius) {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  const discriminant = b * b - 4 * c;

  if (discriminant < 0) return null;

  const sqrtDisc = Math.sqrt(discriminant);
  const t1 = (-b - sqrtDisc) / 2;
  const t2 = (-b + sqrtDisc) / 2;

  if (t1 > 0) return t1;
  if (t2 > 0) return t2;
  return null;
}

/**
 * Finds where a ray exits the 1280x720 canvas bounds.
 */
function getCanvasExitDistance(ox, oy, dx, dy) {
  let minT = Infinity;

  if (dx > 0.0001) minT = Math.min(minT, (CONFIG.WIDTH - ox) / dx);
  if (dx < -0.0001) minT = Math.min(minT, (0 - ox) / dx);
  if (dy > 0.0001) minT = Math.min(minT, (CONFIG.HEIGHT - oy) / dy);
  if (dy < -0.0001) minT = Math.min(minT, (0 - oy) / dy);

  return Number.isFinite(minT) ? Math.max(0, minT) : 1400;
}

/**
 * Updates the reflected sunlight ray and checks if it strikes the collector.
 */
function updateBeamAndHit() {
  const dir = getReflectedDirection(state.mirror.angle);
  const hitDist = intersectRayCircle(
    state.mirror.x,
    state.mirror.y,
    dir.x,
    dir.y,
    state.collector.x,
    state.collector.y,
    CONFIG.COLLECTOR.radius
  );

  if (hitDist !== null) {
    state.collector.isIlluminated = true;
    const hitX = state.mirror.x + dir.x * hitDist;
    const hitY = state.mirror.y + dir.y * hitDist;
    state.collector.hitPoint = { x: hitX, y: hitY };
    state.beam.endX = hitX;
    state.beam.endY = hitY;
  } else {
    state.collector.isIlluminated = false;
    state.collector.hitPoint = null;
    const exitDist = getCanvasExitDistance(state.mirror.x, state.mirror.y, dir.x, dir.y);
    state.beam.endX = state.mirror.x + dir.x * exitDist;
    state.beam.endY = state.mirror.y + dir.y * exitDist;
  }
}

// ============================================================================
// 6. UPDATE LOOP
// ============================================================================

function updateMirrorProximity() {
  const dx = state.player.x - state.mirror.x;
  const dy = state.player.y - (state.mirror.y + 10);
  const distance = Math.hypot(dx, dy);

  state.mirror.isPlayerNear = distance <= CONFIG.MIRROR.interactRadius;

  // Automatically disengage mirror control if the player moves away from the mount
  if (!state.mirror.isPlayerNear && state.mirror.isInteracting) {
    state.mirror.isInteracting = false;
    state.keys.left = false;
    state.keys.right = false;
  }
}

/**
 * Cycles basalt vents between inactive (safe) and active (dangerous) states.
 */
function updateVents(dt) {
  const totalCycle = CONFIG.VENT.inactiveDuration + CONFIG.VENT.activeDuration;
  const warningStart = CONFIG.VENT.inactiveDuration - CONFIG.VENT.warningDuration;

  for (const vent of state.vents) {
    vent.cycleTime = (vent.cycleTime + dt) % totalCycle;
    vent.isActive = vent.cycleTime >= CONFIG.VENT.inactiveDuration;
    vent.isWarning = !vent.isActive && vent.cycleTime >= warningStart;
  }
}

/**
 * Checks whether the player is touching any currently active basalt vent.
 */
function checkVentCollision() {
  for (const vent of state.vents) {
    if (!vent.isActive) continue;

    const distance = Math.hypot(state.player.x - vent.x, state.player.y - vent.y);
    if (distance <= CONFIG.PLAYER.hitRadius + vent.hazardRadius) {
      return vent;
    }
  }
  return null;
}

/**
 * Advances player movement, vents, mirror rotation, collector, and progress.
 * @param {number} dt - Time elapsed since previous frame in seconds.
 */
function update(dt) {
  state.elapsedTime += dt;
  const levelCfg = LEVELS[state.level] || LEVELS[1];

  // 1. Move 2D player character smoothly with Arrow keys and check mount proximity
  updatePlayer(dt);
  updateMirrorProximity();

  // 2. Update cycling basalt vents & check hazard collision (Level 2+)
  if (state.vents.length > 0) {
    updateVents(dt);
    const hitVent = checkVentCollision();
    if (hitVent) {
      triggerLose();
      return;
    }
  }

  // 3. Rotate mirror left (A) or right (D) ONLY while actively interacting near the mount
  if (state.mirror.isInteracting && state.mirror.isPlayerNear) {
    let rotateInput = 0;
    if (state.keys.left) rotateInput -= 1;
    if (state.keys.right) rotateInput += 1;

    if (rotateInput !== 0) {
      state.mirror.angle += rotateInput * CONFIG.MIRROR.rotateSpeed * dt;
      state.mirror.angle = Math.max(
        CONFIG.MIRROR.minAngle,
        Math.min(CONFIG.MIRROR.maxAngle, state.mirror.angle)
      );
    }
  }

  // 4. Move the collector back and forth along its defined path
  state.collector.x += state.collector.direction * levelCfg.collectorSpeed * dt;
  if (state.collector.x >= CONFIG.COLLECTOR.endX) {
    state.collector.x = CONFIG.COLLECTOR.endX;
    state.collector.direction = -1;
  } else if (state.collector.x <= CONFIG.COLLECTOR.startX) {
    state.collector.x = CONFIG.COLLECTOR.startX;
    state.collector.direction = 1;
  }

  // 5. Recalculate beam reflection & collector illumination
  updateBeamAndHit();

  // 6. Advance illumination progress while the collector receives sunlight
  if (state.collector.isIlluminated && !state.levelCompleted) {
    state.illumination = Math.min(
      100,
      state.illumination + levelCfg.chargeRate * dt
    );
    if (state.illumination >= 100) {
      completeCurrentLevel();
      return;
    }
  }

  // 7. Animate ambient rising volcanic embers
  for (const ember of state.embers) {
    ember.y -= ember.speedY * dt;
    ember.x += Math.sin(state.elapsedTime * 1.5 + ember.driftPhase) * 12 * dt;

    if (ember.y < -10) {
      ember.y = CONFIG.HEIGHT + 10;
      ember.x = Math.random() * CONFIG.WIDTH;
    }
  }

  syncUI();
}

/**
 * Advances smooth velocity-interpolated player movement and ember trail feedback.
 */
function updatePlayer(dt) {
  const p = state.player;
  let moveX = 0;
  let moveY = 0;

  if (state.playerKeys.left) moveX -= 1;
  if (state.playerKeys.right) moveX += 1;
  if (state.playerKeys.up) moveY -= 1;
  if (state.playerKeys.down) moveY += 1;

  // Normalize diagonal input so diagonal speed matches cardinal speed
  if (moveX !== 0 || moveY !== 0) {
    const len = Math.hypot(moveX, moveY);
    moveX /= len;
    moveY /= len;
    p.facingX = moveX;
    p.facingY = moveY;
  }

  const targetVx = moveX * CONFIG.PLAYER.maxSpeed;
  const targetVy = moveY * CONFIG.PLAYER.maxSpeed;
  const blend = 1 - Math.exp(-CONFIG.PLAYER.smoothing * dt);

  p.vx += (targetVx - p.vx) * blend;
  p.vy += (targetVy - p.vy) * blend;

  // Snap tiny residual drift to zero
  if (Math.abs(p.vx) < 0.5 && moveX === 0) p.vx = 0;
  if (Math.abs(p.vy) < 0.5 && moveY === 0) p.vy = 0;

  p.x += p.vx * dt;
  p.y += p.vy * dt;

  // Clamp player strictly within the playable canvas area
  const pad = CONFIG.PLAYER.boundPadding;
  const minX = pad.x;
  const maxX = CONFIG.WIDTH - pad.x;
  const minY = pad.top;
  const maxY = CONFIG.HEIGHT - pad.bottom;

  if (p.x < minX) {
    p.x = minX;
    p.vx = 0;
  } else if (p.x > maxX) {
    p.x = maxX;
    p.vx = 0;
  }

  if (p.y < minY) {
    p.y = minY;
    p.vy = 0;
  } else if (p.y > maxY) {
    p.y = maxY;
    p.vy = 0;
  }

  // Update stride animation and ember trail sparks when moving
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > 18) {
    p.strideTime += dt * (speed / 35);
    p.trailTimer += dt;
    if (p.trailTimer >= 0.055) {
      p.trailTimer = 0;
      p.trails.push({
        x: p.x + (Math.random() - 0.5) * 10,
        y: p.y + 18 + (Math.random() - 0.5) * 4,
        radius: 2 + Math.random() * 2,
        alpha: 0.75,
      });
    }
  }

  for (let i = p.trails.length - 1; i >= 0; i--) {
    const spark = p.trails[i];
    spark.alpha -= dt * 1.9;
    spark.y -= dt * 14;
    if (spark.alpha <= 0) {
      p.trails.splice(i, 1);
    }
  }
}

// ============================================================================
// 7. RENDERING PIPELINE
// ============================================================================

function render() {
  drawBackground();
  drawChamberGrid();
  drawVolcanicSilhouette();
  drawBasaltVents();
  drawCollectorTrack();
  drawSunlightBeams();
  drawSunSource();
  drawHeliostatMount();
  drawCollector();
  drawPlayer();
  drawEmbers();
  drawIlluminationProgress();
}

function drawBackground() {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, CONFIG.HEIGHT);
  skyGrad.addColorStop(0, CONFIG.COLORS.skyTop);
  skyGrad.addColorStop(1, CONFIG.COLORS.skyBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  // Warm magma caldera glow rising from the bottom center
  const glow = ctx.createRadialGradient(
    CONFIG.WIDTH * 0.5,
    CONFIG.HEIGHT * 0.98,
    40,
    CONFIG.WIDTH * 0.5,
    CONFIG.HEIGHT * 0.85,
    560
  );
  glow.addColorStop(0, CONFIG.COLORS.magmaGlow);
  glow.addColorStop(1, "rgba(255, 87, 34, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
}

function drawChamberGrid() {
  const spacing = 64;
  ctx.save();
  ctx.strokeStyle = CONFIG.COLORS.gridLine;
  ctx.lineWidth = 1;

  for (let x = spacing; x < CONFIG.WIDTH; x += spacing) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, CONFIG.HEIGHT);
    ctx.stroke();
  }

  for (let y = spacing; y < CONFIG.HEIGHT; y += spacing) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(CONFIG.WIDTH, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawVolcanicSilhouette() {
  ctx.save();
  ctx.fillStyle = "#170e10";
  ctx.beginPath();
  ctx.moveTo(0, CONFIG.HEIGHT);
  ctx.lineTo(0, 585);
  ctx.lineTo(220, 505);
  ctx.lineTo(440, 565);
  ctx.lineTo(660, 485);
  ctx.lineTo(880, 555);
  ctx.lineTo(1090, 490);
  ctx.lineTo(CONFIG.WIDTH, 560);
  ctx.lineTo(CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBasaltVents() {
  if (state.vents.length === 0) return;

  for (const vent of state.vents) {
    const { x, y, radius, isActive, isWarning, plumePhase } = vent;
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 11 + plumePhase);

    ctx.save();

    if (isActive) {
      // Intense outer heat & danger aura
      const aura = ctx.createRadialGradient(x, y, radius * 0.25, x, y, radius * 1.9 + pulse * 8);
      aura.addColorStop(0, "rgba(255, 232, 160, 0.92)");
      aura.addColorStop(0.4, "rgba(255, 87, 34, 0.65)");
      aura.addColorStop(1, "rgba(255, 40, 10, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(x, y, radius * 2.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (isWarning) {
      // Subtle pre-eruption telegraph glow (still safe)
      const warnGlow = ctx.createRadialGradient(x, y, 4, x, y, radius * 1.35);
      warnGlow.addColorStop(0, "rgba(255, 168, 40, 0.35)");
      warnGlow.addColorStop(1, "rgba(255, 87, 34, 0)");
      ctx.fillStyle = warnGlow;
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // Basalt stone crater base
    ctx.fillStyle = isActive ? "#3c1914" : "#211719";
    ctx.strokeStyle = isActive
      ? "#ff7043"
      : isWarning
        ? CONFIG.COLORS.ember
        : "#4a3531";
    ctx.lineWidth = isActive ? 3 : 2;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner fissure core
    if (isActive) {
      const magmaGrad = ctx.createRadialGradient(x, y, 2, x, y, radius * 0.72);
      magmaGrad.addColorStop(0, "#fff6d6");
      magmaGrad.addColorStop(0.45, "#ff9800");
      magmaGrad.addColorStop(1, "#d83214");
      ctx.fillStyle = magmaGrad;
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.72, 0, Math.PI * 2);
      ctx.fill();

      // Erupting magma sparks / plume rings
      for (let i = 0; i < 3; i++) {
        const sparkT = (state.elapsedTime * 1.8 + plumePhase + i * 0.33) % 1;
        const sparkY = y - sparkT * 36;
        const sparkX = x + Math.sin(sparkT * 9 + i * 2) * 10;
        ctx.globalAlpha = 1 - sparkT;
        ctx.fillStyle = "#ffd166";
        ctx.beginPath();
        ctx.arc(sparkX, sparkY, 4.5 * (1 - sparkT * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else {
      // Dormant cooled basalt interior with faint crack lines
      ctx.fillStyle = "#140d0f";
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.62, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isWarning
        ? `rgba(255, 168, 40, ${0.45 + pulse * 0.45})`
        : "rgba(184, 163, 152, 0.22)";
      ctx.lineWidth = isWarning ? 2.2 : 1.4;
      for (let a = 0; a < 3; a++) {
        const theta = plumePhase + a * ((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(theta) * (radius * 0.55), y + Math.sin(theta) * (radius * 0.55));
        ctx.stroke();
      }
    }

    // Crisp state label below vent
    ctx.textAlign = "center";
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isActive
      ? "#ffab91"
      : isWarning
        ? CONFIG.COLORS.gold
        : CONFIG.COLORS.textMuted;
    ctx.fillText(
      isActive ? "ACTIVE VENT" : isWarning ? "ERUPTING..." : "SAFE",
      x,
      y + radius + 15
    );

    ctx.restore();
  }
}

function drawCollectorTrack() {
  const { startX, endX, y } = CONFIG.COLLECTOR;
  ctx.save();

  // Outer carved stone rail
  ctx.strokeStyle = CONFIG.COLORS.basaltRim;
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(startX, y);
  ctx.lineTo(endX, y);
  ctx.stroke();

  // Inner ember guideline
  ctx.strokeStyle = "rgba(255, 152, 0, 0.25)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(startX, y);
  ctx.lineTo(endX, y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Path endpoint pylons
  for (const px of [startX, endX]) {
    ctx.fillStyle = CONFIG.COLORS.basaltDark;
    ctx.strokeStyle = CONFIG.COLORS.bronze;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawBeamSegment(x1, y1, x2, y2, isLit) {
  ctx.save();
  ctx.lineCap = "round";

  // Soft outer golden glow
  ctx.strokeStyle = isLit ? "rgba(255, 209, 102, 0.34)" : "rgba(255, 179, 71, 0.22)";
  ctx.lineWidth = isLit ? 22 : 16;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Mid amber beam
  ctx.strokeStyle = isLit ? "rgba(255, 224, 130, 0.78)" : "rgba(255, 209, 102, 0.62)";
  ctx.lineWidth = isLit ? 8 : 6;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Bright solar core
  ctx.strokeStyle = CONFIG.COLORS.sunCore;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.restore();
}

function drawSunlightBeams() {
  // Incoming solar shaft from aperture to mirror
  drawBeamSegment(
    CONFIG.SUN_POS.x,
    CONFIG.SUN_POS.y,
    state.mirror.x,
    state.mirror.y,
    false
  );

  // Reflected sunlight beam from mirror into the chamber
  drawBeamSegment(
    state.mirror.x,
    state.mirror.y,
    state.beam.endX,
    state.beam.endY,
    state.collector.isIlluminated
  );
}

function drawSunSource() {
  const { x, y } = CONFIG.SUN_POS;
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 2.5);

  ctx.save();
  const halo = ctx.createRadialGradient(x, y, 6, x, y, 56 + pulse * 8);
  halo.addColorStop(0, CONFIG.COLORS.sunCore);
  halo.addColorStop(0.45, CONFIG.COLORS.gold);
  halo.addColorStop(1, "rgba(255, 152, 0, 0)");

  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, 64, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = CONFIG.COLORS.sunCore;
  ctx.beginPath();
  ctx.arc(x, y, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHeliostatMount() {
  const { x, y, angle, isPlayerNear, isInteracting } = state.mirror;
  const halfLen = CONFIG.MIRROR.length / 2;
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 4.5);

  ctx.save();

  // Proximity / active interaction zone ring around the mount (always faintly visible)
  ctx.save();
  ctx.strokeStyle = isInteracting
    ? `rgba(255, 209, 102, ${0.62 + pulse * 0.32})`
    : isPlayerNear
      ? "rgba(255, 152, 0, 0.58)"
      : "rgba(255, 152, 0, 0.16)";
  ctx.fillStyle = isInteracting
    ? "rgba(255, 168, 40, 0.14)"
    : isPlayerNear
      ? "rgba(255, 152, 0, 0.06)"
      : "rgba(255, 152, 0, 0.015)";
  ctx.lineWidth = isInteracting ? 2.5 : 1.5;
  if (!isInteracting) {
    ctx.setLineDash([8, 6]);
  }
  ctx.beginPath();
  ctx.arc(x, y + 10, CONFIG.MIRROR.interactRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Visual energy tether between player and mirror pivot when actively interacting
  if (isInteracting) {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 209, 102, 0.48)";
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -state.elapsedTime * 28;
    ctx.beginPath();
    ctx.moveTo(state.player.x, state.player.y);
    ctx.lineTo(x, y + 4);
    ctx.stroke();
    ctx.restore();
  }

  // Basalt stone pedestal base
  ctx.fillStyle = isInteracting ? "#331f1c" : "#241819";
  ctx.strokeStyle = isInteracting
    ? CONFIG.COLORS.gold
    : isPlayerNear
      ? CONFIG.COLORS.ember
      : CONFIG.COLORS.basaltRim;
  ctx.lineWidth = isInteracting ? 2.5 : 2;
  ctx.beginPath();
  ctx.moveTo(x - 46, y + 66);
  ctx.lineTo(x - 28, y + 14);
  ctx.lineTo(x + 28, y + 14);
  ctx.lineTo(x + 46, y + 66);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Rotating mirror assembly
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Heavy bronze backing frame
  ctx.fillStyle = CONFIG.COLORS.bronze;
  ctx.strokeStyle = isInteracting ? CONFIG.COLORS.gold : "#4d2c16";
  ctx.lineWidth = isInteracting ? 2.5 : 2;
  ctx.beginPath();
  ctx.roundRect(-halfLen, -2, CONFIG.MIRROR.length, 13, 5);
  ctx.fill();
  ctx.stroke();

  // Reflective solar-crystal mirror surface (top edge)
  const mirrorGrad = ctx.createLinearGradient(-halfLen, 0, halfLen, 0);
  mirrorGrad.addColorStop(0, "#d8b467");
  mirrorGrad.addColorStop(0.5, "#fff6d6");
  mirrorGrad.addColorStop(1, "#d8b467");
  ctx.fillStyle = mirrorGrad;
  ctx.beginPath();
  ctx.roundRect(-halfLen + 4, -8, CONFIG.MIRROR.length - 8, 7, 3);
  ctx.fill();

  // Pivot hub
  ctx.fillStyle = isInteracting ? CONFIG.COLORS.sunCore : CONFIG.COLORS.gold;
  ctx.strokeStyle = "#3b2314";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 4, isInteracting ? 9.5 : 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Control / angle label beneath pedestal
  ctx.fillStyle = isInteracting ? CONFIG.COLORS.gold : CONFIG.COLORS.textMuted;
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "center";
  const deg = Math.round((angle * 180) / Math.PI);
  const label = isInteracting
    ? `HELIOSTAT ACTIVE (${deg >= 0 ? "+" : ""}${deg}°)  •  A / D`
    : `HELIOSTAT MOUNT (${deg >= 0 ? "+" : ""}${deg}°)`;
  ctx.fillText(label, x, y + 88);

  // Floating interaction hint / active badge near the mount
  if (isInteracting || isPlayerNear) {
    const promptText = isInteracting
      ? "ACTIVE  •  A / D: Rotate  •  E: Exit"
      : "E – Interact";
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    const textWidth = ctx.measureText(promptText).width;
    const pillW = textWidth + 28;
    const pillH = 28;
    const pillX = x - pillW / 2;
    const pillY = y - 78;

    ctx.fillStyle = isInteracting
      ? "rgba(44, 24, 14, 0.94)"
      : "rgba(22, 15, 17, 0.92)";
    ctx.strokeStyle = isInteracting ? CONFIG.COLORS.gold : CONFIG.COLORS.ember;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isInteracting ? CONFIG.COLORS.gold : CONFIG.COLORS.textLight;
    ctx.fillText(promptText, x, pillY + 18.5);
  }

  ctx.restore();
}

function drawCollector() {
  const { x, y, isIlluminated, hitPoint } = state.collector;
  const r = CONFIG.COLLECTOR.radius;
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 7);

  ctx.save();

  // Bright aura halo when receiving sunlight
  if (isIlluminated) {
    const aura = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 2.4 + pulse * 10);
    aura.addColorStop(0, "rgba(255, 244, 204, 0.85)");
    aura.addColorStop(0.45, "rgba(255, 168, 40, 0.45)");
    aura.addColorStop(1, "rgba(255, 87, 34, 0)");

    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer collector stone/bronze housing
  ctx.fillStyle = isIlluminated ? "#4b2814" : "#221618";
  ctx.strokeStyle = isIlluminated ? CONFIG.COLORS.gold : CONFIG.COLORS.basaltRim;
  ctx.lineWidth = isIlluminated ? 4 : 3;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner crystal core
  const coreGrad = ctx.createRadialGradient(x, y, 4, x, y, r - 6);
  if (isIlluminated) {
    coreGrad.addColorStop(0, "#ffffff");
    coreGrad.addColorStop(0.45, CONFIG.COLORS.gold);
    coreGrad.addColorStop(1, CONFIG.COLORS.magma);
  } else {
    coreGrad.addColorStop(0, "#6b3828");
    coreGrad.addColorStop(1, "#1e1214");
  }

  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(x, y, r - 8, 0, Math.PI * 2);
  ctx.fill();

  // Impact flare where the sunlight beam strikes the collector
  if (isIlluminated && hitPoint) {
    ctx.fillStyle = "rgba(255, 250, 220, 0.9)";
    ctx.beginPath();
    ctx.arc(hitPoint.x, hitPoint.y, 7 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Collector status label
  ctx.textAlign = "center";
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = isIlluminated ? CONFIG.COLORS.gold : CONFIG.COLORS.textMuted;
  ctx.fillText(
    isIlluminated ? "RECEIVING SUNLIGHT!" : "SOLAR COLLECTOR",
    x,
    y - r - 14
  );

  ctx.restore();
}

function drawPlayer() {
  const p = state.player;
  const speed = Math.hypot(p.vx, p.vy);
  const isMoving = speed > 18;
  const bob = isMoving ? Math.sin(p.strideTime * 2.4) * 2.6 : Math.sin(state.elapsedTime * 2.5) * 1.1;
  const lean = (p.vx / CONFIG.PLAYER.maxSpeed) * 0.12;

  ctx.save();

  // 1. Ember footstep trail particles behind the player
  for (const spark of p.trails) {
    ctx.globalAlpha = Math.max(0, spark.alpha);
    ctx.fillStyle = CONFIG.COLORS.gold;
    ctx.beginPath();
    ctx.arc(spark.x, spark.y, spark.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 2. Ground shadow & subtle movement ring
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 22, 16, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isMoving) {
    ctx.strokeStyle = "rgba(255, 168, 40, 0.42)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 22, 21, 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3. Character body (volcanic solar acolyte)
  ctx.translate(p.x, p.y + bob);
  ctx.rotate(lean);

  // Soft warm aura behind character
  const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
  aura.addColorStop(0, isMoving ? "rgba(255, 168, 40, 0.35)" : "rgba(255, 120, 40, 0.2)");
  aura.addColorStop(1, "rgba(255, 87, 34, 0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();

  // Obsidian volcanic cloak / mantle
  ctx.fillStyle = "#26191b";
  ctx.strokeStyle = CONFIG.COLORS.bronze;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-14, 18);
  ctx.quadraticCurveTo(-16, 2, -9, -6);
  ctx.lineTo(9, -6);
  ctx.quadraticCurveTo(16, 2, 14, 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing magma rune trim on chest
  ctx.strokeStyle = isMoving ? CONFIG.COLORS.gold : CONFIG.COLORS.ember;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -1);
  ctx.lineTo(0, 12);
  ctx.stroke();

  // Hooded helm
  ctx.fillStyle = "#312022";
  ctx.strokeStyle = CONFIG.COLORS.gold;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, -11, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Visor & glowing solar eyes oriented toward movement direction
  const eyeOffsetX = p.facingX * 3.5;
  const eyeOffsetY = p.facingY * 2;
  ctx.fillStyle = "#120a0b";
  ctx.beginPath();
  ctx.roundRect(-7 + eyeOffsetX * 0.4, -14 + eyeOffsetY * 0.4, 14, 6, 3);
  ctx.fill();

  ctx.fillStyle = CONFIG.COLORS.sunCore;
  ctx.beginPath();
  ctx.arc(-3 + eyeOffsetX * 0.7, -11 + eyeOffsetY * 0.6, 1.8, 0, Math.PI * 2);
  ctx.arc(3 + eyeOffsetX * 0.7, -11 + eyeOffsetY * 0.6, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawEmbers() {
  ctx.save();
  for (const ember of state.embers) {
    ctx.globalAlpha = ember.alpha;
    ctx.fillStyle = CONFIG.COLORS.ember;
    ctx.beginPath();
    ctx.arc(ember.x, ember.y, ember.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawIlluminationProgress() {
  const barWidth = 360;
  const barHeight = 16;
  const barX = CONFIG.WIDTH - barWidth - 36;
  const barY = 32;
  const ratio = state.illumination / 100;

  ctx.save();

  // Panel backdrop
  ctx.fillStyle = "rgba(22, 15, 17, 0.86)";
  ctx.strokeStyle = state.collector.isIlluminated
    ? "rgba(255, 209, 102, 0.7)"
    : "rgba(255, 138, 61, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(barX - 16, barY - 14, barWidth + 32, 62, 10);
  ctx.fill();
  ctx.stroke();

  // Label & percentage
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = CONFIG.COLORS.textLight;
  ctx.textAlign = "left";
  ctx.fillText(`CHAMBER 0${state.level}  •  ILLUMINATION`, barX, barY + 4);

  ctx.textAlign = "right";
  ctx.fillStyle = state.isCharged ? CONFIG.COLORS.gold : CONFIG.COLORS.ember;
  ctx.fillText(`${Math.round(state.illumination)}%`, barX + barWidth, barY + 4);

  // Progress bar track
  const trackY = barY + 14;
  ctx.fillStyle = "#100a0c";
  ctx.beginPath();
  ctx.roundRect(barX, trackY, barWidth, barHeight, 8);
  ctx.fill();

  // Progress bar fill
  if (ratio > 0) {
    const fillGrad = ctx.createLinearGradient(barX, trackY, barX + barWidth, trackY);
    fillGrad.addColorStop(0, CONFIG.COLORS.magma);
    fillGrad.addColorStop(0.6, CONFIG.COLORS.ember);
    fillGrad.addColorStop(1, CONFIG.COLORS.gold);

    ctx.fillStyle = fillGrad;
    ctx.beginPath();
    ctx.roundRect(barX, trackY, Math.max(12, barWidth * ratio), barHeight, 8);
    ctx.fill();
  }

  ctx.restore();
}

// ============================================================================
// 8. UI & INPUT CONTROLS
// ============================================================================

function clearAllInputs() {
  state.keys.left = false;
  state.keys.right = false;
  state.playerKeys.up = false;
  state.playerKeys.down = false;
  state.playerKeys.left = false;
  state.playerKeys.right = false;
}

function completeCurrentLevel() {
  // Guard ensures the completion screen never triggers repeatedly
  if (state.levelCompleted || state.hasLost) return;

  state.levelCompleted = true;
  state.isCharged = true;
  state.illumination = 100;
  state.isRunning = false;
  state.mirror.isInteracting = false;
  clearAllInputs();

  if (state.level === 1) {
    ui.completionEyebrow.textContent = "Chamber 01 Cleared";
    ui.completionTitle.textContent = "Level 1 Completed";
    ui.completionMessage.textContent =
      "Masterful alignment! You guided the solar beam onto the moving collector and energized the first volcanic core.";
    ui.nextLevelBtn.textContent = "Continue to Level 2";
  } else {
    ui.completionEyebrow.textContent = "Chamber 02 Cleared";
    ui.completionTitle.textContent = "Level 2 Completed";
    ui.completionMessage.textContent =
      "Well navigated! You braved the cycling basalt vents and fully illuminated the Chamber 02 collector.";
    ui.nextLevelBtn.textContent = "Replay from Level 1";
  }

  ui.completionScore.textContent = `${Math.round(state.illumination)}%`;
  ui.completionOverlay.hidden = false;
  syncUI();
}

function triggerLose() {
  if (state.hasLost || state.levelCompleted) return;

  state.hasLost = true;
  state.isRunning = false;
  state.mirror.isInteracting = false;
  clearAllInputs();

  ui.loseScore.textContent = `${Math.round(state.illumination)}%`;
  ui.loseOverlay.hidden = false;
  syncUI();
}

function handleCompletionAction() {
  if (state.level === 1) {
    startLevel(2);
  } else {
    startLevel(1);
  }
}

function syncUI() {
  const levelCfg = LEVELS[state.level] || LEVELS[1];
  const isModalOpen = state.levelCompleted || state.hasLost;

  ui.toggleBtn.textContent = state.isRunning ? "Pause" : "Start";
  ui.toggleBtn.disabled = isModalOpen;

  if (state.hasLost) {
    ui.statusText.textContent = "Scorched by an active basalt vent! Click Restart Level 2 or press R";
  } else if (state.levelCompleted) {
    ui.statusText.textContent =
      state.level === 1
        ? "Level 1 Completed! Continue to Level 2 or press R to replay"
        : "Level 2 Completed! Press R to replay or return to Level 1";
  } else if (!state.isRunning) {
    ui.statusText.textContent = "Paused — Press Space or Start to resume";
  } else if (state.collector.isIlluminated) {
    ui.statusText.textContent = state.mirror.isInteracting
      ? "Sunlight Aligned — Charging Collector! (E to exit mirror)"
      : "Sunlight Aligned — Charging Collector!";
  } else if (state.mirror.isInteracting) {
    ui.statusText.textContent = "Operating Mirror — Use A / D to rotate (Press E to exit)";
  } else if (state.mirror.isPlayerNear) {
    ui.statusText.textContent = "Near Heliostat Mount — Press E to operate mirror";
  } else {
    ui.statusText.textContent =
      state.level === 2
        ? "Level 2: Avoid active basalt vents and reach the Heliostat Mount"
        : "Use Arrow keys to approach the Heliostat Mount";
  }

  ui.chamberVal.textContent = levelCfg.chamberLabel;
  ui.chargeVal.textContent = `${Math.round(state.illumination)}%`;
  ui.mirrorsVal.textContent = "1 / 1";
}

function toggleRunState() {
  // Keep gameplay paused after level completion or loss
  if (state.levelCompleted || state.hasLost) return;
  state.isRunning = !state.isRunning;
  syncUI();
}

function toggleMirrorInteraction() {
  if (!state.isRunning || state.levelCompleted || state.hasLost) return;

  // Refresh proximity synchronously so E never misses on boundary frames
  updateMirrorProximity();

  if (state.mirror.isInteracting) {
    state.mirror.isInteracting = false;
    state.keys.left = false;
    state.keys.right = false;
  } else if (state.mirror.isPlayerNear) {
    state.mirror.isInteracting = true;
  }
  syncUI();
}

function startLevel(levelNumber) {
  state.level = LEVELS[levelNumber] ? levelNumber : 1;
  state.isRunning = true;
  state.elapsedTime = 0;
  state.mirror.angle = CONFIG.MIRROR.startAngle;
  state.mirror.isInteracting = false;
  state.collector.x = CONFIG.COLLECTOR.startX;
  state.collector.direction = 1;
  state.collector.isIlluminated = false;
  state.collector.hitPoint = null;
  state.illumination = 0;
  state.isCharged = false;
  state.levelCompleted = false;
  state.hasLost = false;
  state.vents = createLevelVents(state.level);
  state.embers = createEmbers(CONFIG.EMBER_COUNT);

  state.player.x = CONFIG.PLAYER.startX;
  state.player.y = CONFIG.PLAYER.startY;
  state.player.vx = 0;
  state.player.vy = 0;
  state.player.facingX = 0;
  state.player.facingY = -1;
  state.player.strideTime = 0;
  state.player.trailTimer = 0;
  state.player.trails = [];

  clearAllInputs();
  ui.completionOverlay.hidden = true;
  ui.loseOverlay.hidden = true;

  updateVents(0);
  updateMirrorProximity();
  updateBeamAndHit();
  syncUI();
}

function resetGame() {
  startLevel(state.level);
}

function isKey(event, code, lowerChar) {
  return event.code === code || (event.key && event.key.toLowerCase() === lowerChar);
}

function handleKeyChange(event, isPressed) {
  if (state.levelCompleted || state.hasLost) return;

  // A / D control heliostat mirror rotation (active only while interacting near mount)
  if (isKey(event, "KeyA", "a")) {
    state.keys.left = isPressed;
  } else if (isKey(event, "KeyD", "d")) {
    state.keys.right = isPressed;
  }

  // Arrow keys control 2D player movement
  if (event.code === "ArrowUp") {
    event.preventDefault();
    state.playerKeys.up = isPressed;
  } else if (event.code === "ArrowDown") {
    event.preventDefault();
    state.playerKeys.down = isPressed;
  } else if (event.code === "ArrowLeft") {
    event.preventDefault();
    state.playerKeys.left = isPressed;
  } else if (event.code === "ArrowRight") {
    event.preventDefault();
    state.playerKeys.right = isPressed;
  }
}

function bindEvents() {
  window.addEventListener("resize", resizeCanvas);

  // Clicking the canvas guarantees keyboard focus stays on the game
  canvas.addEventListener("pointerdown", () => {
    canvas.focus();
  });

  ui.toggleBtn.addEventListener("click", (event) => {
    toggleRunState();
    event.currentTarget.blur();
  });

  ui.resetBtn.addEventListener("click", (event) => {
    resetGame();
    event.currentTarget.blur();
  });

  ui.nextLevelBtn.addEventListener("click", (event) => {
    handleCompletionAction();
    event.currentTarget.blur();
  });

  ui.restartLevelBtn.addEventListener("click", (event) => {
    startLevel(state.level);
    event.currentTarget.blur();
  });

  document.addEventListener("keydown", (event) => {
    handleKeyChange(event, true);

    if (isKey(event, "KeyE", "e")) {
      event.preventDefault();
      if (!event.repeat) {
        toggleMirrorInteraction();
      }
    } else if (event.code === "Space") {
      event.preventDefault();
      toggleRunState();
    } else if (isKey(event, "KeyR", "r")) {
      resetGame();
    }
  });

  document.addEventListener("keyup", (event) => {
    handleKeyChange(event, false);
  });

  // Clear held keys if the window loses focus so neither mirror nor player gets stuck
  window.addEventListener("blur", clearAllInputs);
}

// ============================================================================
// 9. MAIN LOOP & INITIALIZATION
// ============================================================================

function gameLoop(timestamp) {
  if (!state.lastFrameTime) {
    state.lastFrameTime = timestamp;
  }

  const rawDt = (timestamp - state.lastFrameTime) / 1000;
  state.lastFrameTime = timestamp;
  const dt = Math.min(rawDt, CONFIG.MAX_DELTA_TIME);

  if (state.isRunning) {
    update(dt);
  }

  render();
  requestAnimationFrame(gameLoop);
}

function init() {
  bindEvents();
  resizeCanvas();
  startLevel(1);
  requestAnimationFrame(gameLoop);
}

init();
