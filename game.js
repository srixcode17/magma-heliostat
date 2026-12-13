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
  EMBER_COUNT: 40,
  MAX_SPARKS: 64,

  // Solar aperture (top-left) and heliostat pedestal (lower-left)
  SUN_POS: { x: 170, y: 75 },
  MIRROR: {
    x: 360,
    y: 555,
    length: 128,
    minAngle: -0.26, // ~ -15 deg (sweeps beam left/high)
    maxAngle: 0.54,  // ~ +31 deg (sweeps beam right/low)
    startAngle: -0.18,
    rotateSpeed: 0.95, // radians per second
    precisionMultiplier: 0.38, // Shift-held fine-aim multiplier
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
    maxSpeed: 295,   // pixels per second
    smoothing: 16,   // higher = snappier acceleration & braking
    moveThreshold: 18,
    strideDivisor: 35,
    trailInterval: 0.055,
    trailFadeRate: 1.9,
    trailRiseSpeed: 14,
    interactBufferWindow: 0.16,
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

  // 3-second delayed shadow hazard (Level 2 only)
  SHADOW: {
    delaySeconds: 3.0,
    hitRadius: 12,
    trailInterval: 0.05,
    trailLifetime: 0.7,
    warnMaxDistance: 220,
    approachingDistance: 140,
    criticalDistance: 80,
  },

  HUD: {
    barWidth: 360,
    barHeight: 16,
    marginRight: 36,
    topY: 32,
  },

  COLORS: {
    obsidian: "#050814",
    navy: "#0a1124",
    slate: "#11162a",
    cyan: "#00f0ff",
    cyanSoft: "#67e8f9",
    sky: "#38bdf8",
    purple: "#c026d3",
    purpleBright: "#e879f9",
    magmaGlow: "rgba(255, 87, 34, 0.26)",
    gridLine: "rgba(0, 240, 255, 0.045)",
    basaltDark: "#1c1315",
    basaltRim: "#3a2521",
    bronze: "#b87a3d",
    gold: "#ffd166",
    sunCore: "#fff4cc",
    ember: "#ff9800",
    magma: "#ff5722",
    textLight: "#eef6ff",
    textMuted: "#9fb7d3",
  },
};

const LEVELS = {
  1: {
    chamberLabel: "01",
    collectorSpeed: 115,
    chargeRate: 24,
    interactRadius: 150,
    disengageRadius: 150,
    shadowEnabled: false,
    vents: [],
  },
  2: {
    chamberLabel: "02",
    collectorSpeed: 125,
    chargeRate: 45,
    interactRadius: 185,
    disengageRadius: 290,
    shadowEnabled: true,
    // Staggered volcanic basalt vents across Chamber 02 (clear of player spawn & mount ring)
    vents: [
      { x: 665, y: 560, phaseOffset: 0.0 },
      { x: 515, y: 350, phaseOffset: 2.4 },
      { x: 705, y: 400, phaseOffset: 1.2 },
      { x: 910, y: 515, phaseOffset: 3.1 },
      { x: 140, y: 340, phaseOffset: 1.8 },
    ],
  },
};

const STAR_THRESHOLDS = {
  1: { threeStarMaxTime: 14.0, twoStarMaxTime: 24.0 },
  2: { threeStarMaxTime: 16.0, twoStarMaxTime: 28.0 },
};

// ============================================================================
// 2. DOM REFERENCES & CANVAS CONTEXT
// ============================================================================

const hasDocument = typeof document !== "undefined";
const canvas = hasDocument ? document.getElementById("game-canvas") : null;
const ctx = canvas && typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;

const ui = hasDocument ? {
  muteBtn: document.getElementById("btn-mute"),
  toggleBtn: document.getElementById("btn-toggle"),
  resetBtn: document.getElementById("btn-reset"),
  menuOverlay: document.getElementById("main-menu-overlay"),
  playC1Btn: document.getElementById("btn-play-c1"),
  playC2Btn: document.getElementById("btn-play-c2"),
  pauseOverlay: document.getElementById("pause-overlay"),
  pauseEyebrow: document.getElementById("pause-eyebrow"),
  resumeBtn: document.getElementById("btn-resume"),
  pauseRestartBtn: document.getElementById("btn-pause-restart"),
  pauseMenuBtn: document.getElementById("btn-pause-menu"),
  victoryMenuBtn: document.getElementById("btn-victory-menu"),
  loseMenuBtn: document.getElementById("btn-lose-menu"),
  statusText: document.getElementById("status-text"),
  chamberVal: document.getElementById("hud-chamber"),
  chargeVal: document.getElementById("hud-charge"),
  timeVal: document.getElementById("hud-time"),
  paceVal: document.getElementById("hud-pace"),
  mirrorsVal: document.getElementById("hud-mirrors"),
  completionOverlay: document.getElementById("level-complete-overlay"),
  completionCard: document.getElementById("completion-card"),
  completionEyebrow: document.getElementById("completion-eyebrow"),
  completionTitle: document.getElementById("completion-title"),
  completionRating: document.getElementById("completion-rating"),
  completionStarEls: Array.from(document.querySelectorAll("#completion-stars .rating-star")),
  completionRatingText: document.getElementById("completion-rating-text"),
  completionMessage: document.getElementById("completion-message"),
  completionScoreBox: document.getElementById("completion-score-box"),
  completionScore: document.getElementById("completion-score"),
  completionStatsGrid: document.getElementById("completion-stats-grid"),
  statChambers: document.getElementById("stat-chambers"),
  statCharge: document.getElementById("stat-charge"),
  statTime: document.getElementById("stat-time"),
  statHazards: document.getElementById("stat-hazards"),
  nextLevelBtn: document.getElementById("btn-next-level"),
  loseOverlay: document.getElementById("lose-overlay"),
  loseCard: document.getElementById("lose-card"),
  loseCrest: document.getElementById("lose-crest"),
  loseEyebrow: document.getElementById("lose-eyebrow"),
  loseTitle: document.getElementById("lose-title"),
  loseMessage: document.getElementById("lose-message"),
  loseScore: document.getElementById("lose-score"),
  restartLevelBtn: document.getElementById("btn-restart-level"),
} : {};

// ============================================================================
// 3. GAME STATE
// ============================================================================

const INPUT_BINDINGS = {
  moveUp: ["ArrowUp", "KeyW"],
  moveDown: ["ArrowDown", "KeyS"],
  moveLeft: ["ArrowLeft"],
  moveRight: ["ArrowRight"],
  rotateLeft: ["KeyA"],
  rotateRight: ["KeyD"],
  interact: ["KeyE"],
  pause: ["Space", "Escape"],
  reset: ["KeyR"],
  mute: ["KeyM"],
};

const state = {
  mode: "playing", // "playing" | "paused" | "completed" | "lost"
  level: 1,
  isRunning: true,
  elapsedTime: 0,
  lastFrameTime: 0,
  embers: [],
  sparks: [],

  keys: {
    left: false,  // A key (mirror left)
    right: false, // D key (mirror right)
    precision: false, // Shift key (fine-aim rotation)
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
    interactBufferTimer: 0,
  },

  mirror: {
    x: CONFIG.MIRROR.x,
    y: CONFIG.MIRROR.y,
    angle: CONFIG.MIRROR.startAngle,
    isPlayerNear: false,
    isInteracting: false,
    isAtLimit: false,
    activationPulse: 0,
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
    railCrossX: CONFIG.MIRROR.x,
    aimDelta: Infinity,
  },

  vents: [],
  shadow: {
    enabled: false,
    isActive: false,
    x: CONFIG.PLAYER.startX,
    y: CONFIG.PLAYER.startY,
    facingX: 0,
    facingY: -1,
    strideTime: 0,
    trailTimer: 0,
    history: [], // { time, x, y, facingX, facingY }
    trail: [],   // fading purple neon afterimages
  },
  illumination: 0, // 0 to 100%
  isCharged: false,
  levelCompleted: false, // Prevents completion screen from triggering repeatedly
  levelStars: { 1: 0, 2: 0 }, // Independent 1-3 star rating per level
  bestStars: { 1: 0, 2: 0 },  // Best earned stars preserved across level resets
  hasLost: false,
  loseReason: null, // "vent" | "shadow"
  effects: {
    shakeTrauma: 0,
    shakeTime: 0,
    fadeAlpha: 0,
    flashAlpha: 0,
    flashColor: "#ffd166",
  },
};

/**
 * Generates ambient floating volcanic embers for atmosphere.
 */
function createEmbers(count) {
  const embers = [];
  for (let i = 0; i < count; i++) {
    const layer = i % 3; // 0 = far, 1 = mid, 2 = near
    const depthScale = 0.7 + layer * 0.35;
    embers.push({
      x: Math.random() * CONFIG.WIDTH,
      y: Math.random() * CONFIG.HEIGHT,
      radius: (1.0 + Math.random() * 1.8) * depthScale,
      speedY: (14 + Math.random() * 22) * depthScale,
      driftPhase: Math.random() * Math.PI * 2,
      driftAmp: 8 + layer * 5,
      alpha: 0.22 + Math.random() * 0.55,
      layer,
    });
  }
  return embers;
}

function spawnSparkBurst(x, y, color, count = 8, speed = 110) {
  for (let i = 0; i < count; i++) {
    if (state.sparks.length >= CONFIG.MAX_SPARKS) {
      state.sparks.shift();
    }
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
    const spd = speed * (0.45 + Math.random() * 0.75);
    state.sparks.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      radius: 1.8 + Math.random() * 2.2,
      life: 0.35 + Math.random() * 0.3,
      maxLife: 0.65,
      color,
    });
  }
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
    phaseProgress: 0,
    remainingTime: CONFIG.VENT.inactiveDuration,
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
const bgCache = {
  canvas: null,
  level: null,
};

function invalidateStaticBgCache() {
  bgCache.level = null;
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = CONFIG.WIDTH * dpr;
  canvas.height = CONFIG.HEIGHT * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  invalidateStaticBgCache();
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
  return normalize(
    incoming.x - 2 * dot * nx,
    incoming.y - 2 * dot * ny
  );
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
  const wasIlluminated = state.collector.isIlluminated;
  const dir = getReflectedDirection(state.mirror.angle);
  if (dir.y < -0.0001) {
    const tRail = (CONFIG.COLLECTOR.y - state.mirror.y) / dir.y;
    state.beam.railCrossX = state.mirror.x + dir.x * tRail;
    state.beam.aimDelta = state.beam.railCrossX - state.collector.x;
  } else {
    state.beam.railCrossX = state.mirror.x;
    state.beam.aimDelta = Infinity;
  }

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
    if (!wasIlluminated && state.isRunning) {
      spawnSparkBurst(hitX, hitY, "#ffd166", 10, 130);
      playSfx("lock");
    }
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

function getMirrorInteractRadius() {
  return (LEVELS[state.level] || LEVELS[1]).interactRadius || CONFIG.MIRROR.interactRadius;
}

function getMirrorDisengageRadius() {
  const levelCfg = LEVELS[state.level] || LEVELS[1];
  return levelCfg.disengageRadius || getMirrorInteractRadius();
}

function updateMirrorProximity() {
  const dx = state.player.x - state.mirror.x;
  const dy = state.player.y - (state.mirror.y + 10);
  const distance = Math.hypot(dx, dy);

  state.mirror.isPlayerNear = distance <= getMirrorInteractRadius();

  // Automatically disengage mirror control only when the player moves past the disengage radius
  if (state.mirror.isInteracting && distance > getMirrorDisengageRadius()) {
    state.mirror.isInteracting = false;
    state.keys.left = false;
    state.keys.right = false;
  }

  // Consume buffered interact press as soon as the player enters range
  if (state.player.interactBufferTimer > 0) {
    if (state.mirror.isPlayerNear && !state.mirror.isInteracting) {
      state.mirror.isInteracting = true;
      state.mirror.activationPulse = 1;
      spawnSparkBurst(state.mirror.x, state.mirror.y, "#00f0ff", 10, 95);
      playSfx("engage");
      state.player.interactBufferTimer = 0;
    }
  }
}

/**
 * Cycles basalt vents between inactive (safe) and active (dangerous) states.
 */
function updateVents(dt) {
  const { inactiveDuration, warningDuration, activeDuration } = CONFIG.VENT;
  const totalCycle = inactiveDuration + activeDuration;
  const warningStart = inactiveDuration - warningDuration;

  for (const vent of state.vents) {
    vent.cycleTime = (vent.cycleTime + dt) % totalCycle;
    vent.isActive = vent.cycleTime >= inactiveDuration;
    vent.isWarning = !vent.isActive && vent.cycleTime >= warningStart;
    if (vent.isActive) {
      const elapsedInActive = vent.cycleTime - inactiveDuration;
      vent.phaseProgress = Math.max(0, Math.min(1, 1 - elapsedInActive / activeDuration));
      vent.remainingTime = Math.max(0, activeDuration - elapsedInActive);
    } else {
      vent.phaseProgress = Math.max(0, Math.min(1, vent.cycleTime / inactiveDuration));
      vent.remainingTime = Math.max(0, inactiveDuration - vent.cycleTime);
    }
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
 * Records the player's position & timestamp continuously and interpolates
 * the cyberpunk shadow echo exactly 3.0 seconds behind (Level 2 only).
 */
function updateShadow(dt) {
  const s = state.shadow;
  if (!s.enabled) return;

  // Record current player state with simulation timestamp
  s.history.push({
    time: state.elapsedTime,
    x: state.player.x,
    y: state.player.y,
    facingX: state.player.facingX,
    facingY: state.player.facingY,
  });

  // Age existing purple trail afterimages
  for (let i = s.trail.length - 1; i >= 0; i--) {
    s.trail[i].alpha -= dt / CONFIG.SHADOW.trailLifetime;
    if (s.trail[i].alpha <= 0) {
      s.trail.splice(i, 1);
    }
  }

  // Wait until 3.0 seconds of path history have elapsed before activating hazard
  const targetTime = state.elapsedTime - CONFIG.SHADOW.delaySeconds;
  if (targetTime < 0) {
    s.isActive = false;
    return;
  }

  // Drop samples older than needed while keeping one bracket sample <= targetTime
  while (s.history.length > 2 && s.history[1].time <= targetTime) {
    s.history.shift();
  }

  const prevSample = s.history[0];
  const nextSample = s.history[1] || prevSample;
  const span = nextSample.time - prevSample.time;
  const t = span > 0 ? Math.max(0, Math.min(1, (targetTime - prevSample.time) / span)) : 0;

  const prevX = s.x;
  const prevY = s.y;

  s.isActive = true;
  s.x = prevSample.x + (nextSample.x - prevSample.x) * t;
  s.y = prevSample.y + (nextSample.y - prevSample.y) * t;
  s.facingX = prevSample.facingX + (nextSample.facingX - prevSample.facingX) * t;
  s.facingY = prevSample.facingY + (nextSample.facingY - prevSample.facingY) * t;

  const movedDist = Math.hypot(s.x - prevX, s.y - prevY);
  if (movedDist > 0.2) {
    s.strideTime += (movedDist / 35);
    s.trailTimer += dt;
    if (s.trailTimer >= CONFIG.SHADOW.trailInterval) {
      s.trailTimer = 0;
      s.trail.push({
        x: s.x,
        y: s.y,
        alpha: 0.72,
      });
    }
  }
}

/**
 * Checks collision between the active 3-second delayed shadow and the player.
 */
function checkShadowCollision() {
  const s = state.shadow;
  if (!s.enabled || !s.isActive) return false;
  // Brief 0.25s materialization grace so the shadow is visible before its hitbox engages
  if (state.elapsedTime < CONFIG.SHADOW.delaySeconds + 0.25) return false;

  const distance = Math.hypot(state.player.x - s.x, state.player.y - s.y);
  return distance <= CONFIG.PLAYER.hitRadius + CONFIG.SHADOW.hitRadius;
}

/**
 * Computes visual-only shadow proximity metrics for the Level 2 warning HUD/aura.
 * Thresholds: safe (>220px), caution (140-220px), approaching (80-140px), critical (<=80px).
 */
function getShadowProximityInfo() {
  const s = state.shadow;
  if (!s.enabled || !s.isActive) {
    return { active: false, stage: "safe", distance: Infinity, danger: 0, angle: 0 };
  }

  const dx = s.x - state.player.x;
  const dy = s.y - state.player.y;
  const distance = Math.hypot(dx, dy);
  const angle = distance > 0.0001 ? Math.atan2(dy, dx) : 0;

  const warnMax = CONFIG.SHADOW.warnMaxDistance;
  const catchRadius = CONFIG.PLAYER.hitRadius + CONFIG.SHADOW.hitRadius;
  const span = Math.max(1, warnMax - catchRadius);
  const danger = distance <= warnMax
    ? Math.max(0, Math.min(1, (warnMax - distance) / span))
    : 0;

  let stage = "safe";
  if (distance <= CONFIG.SHADOW.criticalDistance) {
    stage = "critical";
  } else if (distance <= CONFIG.SHADOW.approachingDistance) {
    stage = "approaching";
  } else if (distance <= warnMax) {
    stage = "caution";
  }

  return { active: true, stage, distance, danger, angle };
}

function updateMirrorRotation(dt) {
  if (state.mirror.activationPulse > 0) {
    state.mirror.activationPulse = Math.max(0, state.mirror.activationPulse - dt * 2.6);
  }
  if (!state.mirror.isInteracting) {
    state.mirror.isAtLimit = false;
    return;
  }

  let rotateInput = 0;
  if (state.keys.left) rotateInput -= 1;
  if (state.keys.right) rotateInput += 1;

  if (rotateInput !== 0) {
    const speedMult = state.keys.precision ? CONFIG.MIRROR.precisionMultiplier : 1;
    const rawAngle = state.mirror.angle + rotateInput * CONFIG.MIRROR.rotateSpeed * speedMult * dt;
    const clampedAngle = Math.max(
      CONFIG.MIRROR.minAngle,
      Math.min(CONFIG.MIRROR.maxAngle, rawAngle)
    );
    state.mirror.isAtLimit = rawAngle !== clampedAngle;
    state.mirror.angle = clampedAngle;
  } else {
    state.mirror.isAtLimit = false;
  }
}

function updateCollector(dt, levelCfg) {
  state.collector.x += state.collector.direction * levelCfg.collectorSpeed * dt;
  if (state.collector.x >= CONFIG.COLLECTOR.endX) {
    state.collector.x = CONFIG.COLLECTOR.endX;
    state.collector.direction = -1;
  } else if (state.collector.x <= CONFIG.COLLECTOR.startX) {
    state.collector.x = CONFIG.COLLECTOR.startX;
    state.collector.direction = 1;
  }
}

function updateEmbers(dt) {
  for (const ember of state.embers) {
    ember.y -= ember.speedY * dt;
    ember.x += Math.sin(state.elapsedTime * 1.5 + ember.driftPhase) * (ember.driftAmp || 12) * dt;

    if (ember.y < -10) {
      ember.y = CONFIG.HEIGHT + 10;
      ember.x = Math.random() * CONFIG.WIDTH;
    }
  }

  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const sp = state.sparks[i];
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vx *= 0.94;
    sp.vy *= 0.94;
    sp.life -= dt;
    if (sp.life <= 0) {
      state.sparks[i] = state.sparks[state.sparks.length - 1];
      state.sparks.pop();
    }
  }
}

/**
 * Advances player movement, vents, shadow hazard, mirror rotation, collector, and progress.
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
      triggerLose("vent");
      return;
    }
  }

  // 2b. Update 3-second delayed shadow hazard & check collision (Level 2 only)
  if (state.shadow.enabled) {
    updateShadow(dt);
    if (checkShadowCollision()) {
      triggerLose("shadow");
      return;
    }
  }

  // 3. Rotate mirror left (A) or right (D) ONLY while actively interacting within the disengage radius
  updateMirrorRotation(dt);

  // 4. Move the collector back and forth along its defined path
  updateCollector(dt, levelCfg);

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
  updateEmbers(dt);

  syncUI();
}

/**
 * Advances smooth velocity-interpolated player movement and ember trail feedback.
 */
function updatePlayer(dt) {
  const p = state.player;
  if (p.interactBufferTimer > 0) {
    p.interactBufferTimer = Math.max(0, p.interactBufferTimer - dt);
  }

  let moveX = 0;
  let moveY = 0;

  if (state.playerKeys.left || (!state.mirror.isInteracting && state.keys.left)) moveX -= 1;
  if (state.playerKeys.right || (!state.mirror.isInteracting && state.keys.right)) moveX += 1;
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
  if (speed > CONFIG.PLAYER.moveThreshold) {
    p.strideTime += dt * (speed / CONFIG.PLAYER.strideDivisor);
    p.trailTimer += dt;
    if (p.trailTimer >= CONFIG.PLAYER.trailInterval) {
      p.trailTimer = 0;
      if (p.trails.length >= 32) {
        p.trails.shift();
      }
      p.trails.push({
        x: p.x + (Math.random() - 0.5) * 10,
        y: p.y + 18 + (Math.random() - 0.5) * 4,
        radius: 2 + Math.random() * 2,
        alpha: 0.75,
      });
    }
  }

  let writeIdx = 0;
  for (let i = 0; i < p.trails.length; i++) {
    const spark = p.trails[i];
    spark.alpha -= dt * CONFIG.PLAYER.trailFadeRate;
    spark.y -= dt * CONFIG.PLAYER.trailRiseSpeed;
    if (spark.alpha > 0) {
      p.trails[writeIdx++] = spark;
    }
  }
  p.trails.length = writeIdx;
}

// ============================================================================
// 7. RENDERING PIPELINE
// ============================================================================

function addScreenShake(trauma) {
  if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  state.effects.shakeTrauma = Math.min(1, state.effects.shakeTrauma + trauma);
}

function updateEffects(dt) {
  const fx = state.effects;
  if (fx.shakeTrauma > 0) {
    fx.shakeTrauma = Math.max(0, fx.shakeTrauma - dt * 1.8);
    fx.shakeTime += dt * 32;
  }
  if (fx.fadeAlpha > 0) {
    fx.fadeAlpha = Math.max(0, fx.fadeAlpha - dt * 2.4);
  }
  if (fx.flashAlpha > 0) {
    fx.flashAlpha = Math.max(0, fx.flashAlpha - dt * 2.8);
  }
}

function ensureStaticBgCache() {
  if (!hasDocument) return null;
  if (bgCache.canvas && bgCache.level === state.level) {
    return bgCache.canvas;
  }

  if (!bgCache.canvas) {
    bgCache.canvas = document.createElement("canvas");
    bgCache.canvas.width = CONFIG.WIDTH;
    bgCache.canvas.height = CONFIG.HEIGHT;
  }
  const cacheCtx = bgCache.canvas.getContext("2d");
  if (!cacheCtx) return null;

  drawBackground(cacheCtx);
  drawChamberGrid(cacheCtx);
  bgCache.level = state.level;
  return bgCache.canvas;
}

function render() {
  const fx = state.effects;
  const shake = fx.shakeTrauma * fx.shakeTrauma;
  const offsetX = shake > 0 ? Math.sin(fx.shakeTime * 1.7) * 10 * shake : 0;
  const offsetY = shake > 0 ? Math.cos(fx.shakeTime * 2.3) * 7 * shake : 0;

  ctx.save();
  if (shake > 0) {
    ctx.translate(offsetX, offsetY);
  }

  const cachedBg = ensureStaticBgCache();
  if (cachedBg) {
    ctx.drawImage(cachedBg, 0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  } else {
    drawBackground(ctx);
    drawChamberGrid(ctx);
  }
  drawVolcanicSilhouette();
  drawBasaltVents();
  drawCollectorTrack();
  drawSunlightBeams();
  drawSunSource();
  drawHeliostatMount();
  drawCollector();
  drawShadowHazard();
  drawPlayer();
  drawEmbers();
  drawIlluminationProgress();

  ctx.restore();

  if (fx.flashAlpha > 0) {
    ctx.save();
    ctx.globalAlpha = fx.flashAlpha;
    ctx.fillStyle = fx.flashColor;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
    ctx.restore();
  }

  if (fx.fadeAlpha > 0) {
    ctx.save();
    ctx.globalAlpha = fx.fadeAlpha;
    ctx.fillStyle = "#050814";
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
    ctx.restore();
  }
}

function drawBackground(targetCtx = ctx) {
  // Deep midnight-navy to dark-slate cyber-facility sky gradient
  const skyGrad = targetCtx.createLinearGradient(0, 0, 0, CONFIG.HEIGHT);
  skyGrad.addColorStop(0, "#050814");
  skyGrad.addColorStop(0.48, "#0a1124");
  skyGrad.addColorStop(0.82, "#11162a");
  skyGrad.addColorStop(1, "#1c1220");
  targetCtx.fillStyle = skyGrad;
  targetCtx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  // Cool neon cyan ambient wash around upper-left solar intake & upper facility ceiling
  const cyanAmbient = targetCtx.createRadialGradient(200, 90, 20, 240, 120, 520);
  cyanAmbient.addColorStop(0, "rgba(0, 240, 255, 0.10)");
  cyanAmbient.addColorStop(0.55, "rgba(14, 165, 233, 0.04)");
  cyanAmbient.addColorStop(1, "rgba(0, 240, 255, 0)");
  targetCtx.fillStyle = cyanAmbient;
  targetCtx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  // Subtle electric-purple atmospheric depth wash in upper-right sector
  const purpleAmbient = targetCtx.createRadialGradient(1060, 150, 20, 1020, 180, 480);
  purpleAmbient.addColorStop(0, "rgba(192, 38, 211, 0.11)");
  purpleAmbient.addColorStop(0.6, "rgba(126, 34, 206, 0.04)");
  purpleAmbient.addColorStop(1, "rgba(126, 34, 206, 0)");
  targetCtx.fillStyle = purpleAmbient;
  targetCtx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  // Warm lava-orange caldera underglow rising from the lower volcanic trench
  const magmaGlow = targetCtx.createRadialGradient(
    CONFIG.WIDTH * 0.5,
    CONFIG.HEIGHT * 1.02,
    50,
    CONFIG.WIDTH * 0.5,
    CONFIG.HEIGHT * 0.88,
    620
  );
  magmaGlow.addColorStop(0, "rgba(255, 87, 34, 0.30)");
  magmaGlow.addColorStop(0.45, "rgba(255, 152, 0, 0.11)");
  magmaGlow.addColorStop(1, "rgba(255, 87, 34, 0)");
  targetCtx.fillStyle = magmaGlow;
  targetCtx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  // Subtle radial edge vignette for depth & focus
  const vignette = targetCtx.createRadialGradient(
    CONFIG.WIDTH * 0.5,
    CONFIG.HEIGHT * 0.5,
    CONFIG.WIDTH * 0.28,
    CONFIG.WIDTH * 0.5,
    CONFIG.HEIGHT * 0.5,
    CONFIG.WIDTH * 0.68
  );
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(3, 5, 12, 0.52)");
  targetCtx.fillStyle = vignette;
  targetCtx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
}

function drawChamberGrid(targetCtx = ctx) {
  const spacing = 64;
  targetCtx.save();

  // Minor 64px cyan holographic grid lines
  targetCtx.strokeStyle = "rgba(0, 240, 255, 0.045)";
  targetCtx.lineWidth = 1;
  for (let x = spacing; x < CONFIG.WIDTH; x += spacing) {
    targetCtx.beginPath();
    targetCtx.moveTo(x, 0);
    targetCtx.lineTo(x, CONFIG.HEIGHT);
    targetCtx.stroke();
  }
  for (let y = spacing; y < CONFIG.HEIGHT; y += spacing) {
    targetCtx.beginPath();
    targetCtx.moveTo(0, y);
    targetCtx.lineTo(CONFIG.WIDTH, y);
    targetCtx.stroke();
  }

  // Major 128px calibration grid lines & "+" intersection crosshairs
  targetCtx.strokeStyle = "rgba(0, 240, 255, 0.085)";
  for (let x = spacing * 2; x < CONFIG.WIDTH; x += spacing * 2) {
    targetCtx.beginPath();
    targetCtx.moveTo(x, 0);
    targetCtx.lineTo(x, CONFIG.HEIGHT);
    targetCtx.stroke();
  }
  for (let y = spacing * 2; y < CONFIG.HEIGHT; y += spacing * 2) {
    targetCtx.beginPath();
    targetCtx.moveTo(0, y);
    targetCtx.lineTo(CONFIG.WIDTH, y);
    targetCtx.stroke();
  }

  targetCtx.strokeStyle = "rgba(0, 240, 255, 0.22)";
  for (let x = spacing * 2; x < CONFIG.WIDTH; x += spacing * 2) {
    for (let y = spacing * 2; y < CONFIG.HEIGHT; y += spacing * 2) {
      targetCtx.beginPath();
      targetCtx.moveTo(x - 4, y);
      targetCtx.lineTo(x + 4, y);
      targetCtx.moveTo(x, y - 4);
      targetCtx.lineTo(x, y + 4);
      targetCtx.stroke();
    }
  }

  // Perimeter calibration frame ticks & corner L-brackets
  targetCtx.strokeStyle = "rgba(0, 240, 255, 0.18)";
  targetCtx.lineWidth = 1.5;
  const inset = 18;
  const bracket = 22;
  const corners = [
    [inset, inset, 1, 1],
    [CONFIG.WIDTH - inset, inset, -1, 1],
    [inset, CONFIG.HEIGHT - inset, 1, -1],
    [CONFIG.WIDTH - inset, CONFIG.HEIGHT - inset, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    targetCtx.beginPath();
    targetCtx.moveTo(cx + sx * bracket, cy);
    targetCtx.lineTo(cx, cy);
    targetCtx.lineTo(cx, cy + sy * bracket);
    targetCtx.stroke();
  }

  // Subtle sector telemetry label in lower-left calibration corner
  targetCtx.fillStyle = "rgba(0, 240, 255, 0.28)";
  targetCtx.font = '600 10px "Segoe UI", system-ui, sans-serif';
  targetCtx.textAlign = "left";
  targetCtx.fillText(`FACILITY SECTOR G-0701 // CHAMBER 0${state.level}`, 28, CONFIG.HEIGHT - 24);

  targetCtx.restore();
}

function drawVolcanicSilhouette() {
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 2.2);
  ctx.save();

  // 1. Far volcanic mountain range (midnight slate)
  ctx.fillStyle = "#091022";
  ctx.beginPath();
  ctx.moveTo(0, CONFIG.HEIGHT);
  ctx.lineTo(0, 470);
  ctx.lineTo(145, 395);
  ctx.lineTo(310, 445);
  ctx.lineTo(495, 345);
  ctx.lineTo(680, 430);
  ctx.lineTo(860, 355);
  ctx.lineTo(1065, 425);
  ctx.lineTo(1280, 365);
  ctx.lineTo(CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.closePath();
  ctx.fill();

  // 1b. Mid-ground ancient basalt pillars & geothermal arch supports
  const pillars = [
    { x: 265, topY: 365, w: 34, h: 195 },
    { x: 465, topY: 332, w: 40, h: 215 },
    { x: 760, topY: 342, w: 38, h: 205 },
    { x: 965, topY: 355, w: 36, h: 195 },
  ];
  for (const pil of pillars) {
    ctx.fillStyle = "#0a1122";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pil.x - pil.w * 0.5, pil.topY + pil.h);
    ctx.lineTo(pil.x - pil.w * 0.38, pil.topY);
    ctx.lineTo(pil.x + pil.w * 0.38, pil.topY);
    ctx.lineTo(pil.x + pil.w * 0.5, pil.topY + pil.h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle warm geothermal rune slit down the pillar center
    ctx.strokeStyle = `rgba(255, 168, 60, ${0.14 + pulse * 0.12})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pil.x, pil.topY + 18);
    ctx.lineTo(pil.x, pil.topY + 76);
    ctx.stroke();
  }

  // 2. Futuristic research structures & geothermal cooling towers on the far ridge
  // Left cooling tower silhouette
  ctx.fillStyle = "#0d162c";
  ctx.strokeStyle = "rgba(0, 240, 255, 0.22)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(76, 485);
  ctx.quadraticCurveTo(96, 415, 92, 352);
  ctx.lineTo(148, 352);
  ctx.quadraticCurveTo(144, 415, 164, 485);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing cyan thermal vent ring on left cooling tower
  ctx.strokeStyle = `rgba(0, 240, 255, ${0.4 + pulse * 0.35})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(94, 354);
  ctx.lineTo(146, 354);
  ctx.stroke();

  // Right twin research spire & cooling tower cluster
  ctx.fillStyle = "#0d162c";
  ctx.strokeStyle = "rgba(0, 240, 255, 0.20)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(1082, 495);
  ctx.quadraticCurveTo(1100, 425, 1096, 362);
  ctx.lineTo(1148, 362);
  ctx.quadraticCurveTo(1144, 425, 1162, 495);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = `rgba(217, 70, 239, ${0.38 + pulse * 0.3})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(1098, 364);
  ctx.lineTo(1146, 364);
  ctx.stroke();

  // Central sensor mast / relay tower & structural facility block
  ctx.fillStyle = "#0b1326";
  ctx.fillRect(622, 368, 36, 95);
  ctx.strokeStyle = "rgba(0, 240, 255, 0.25)";
  ctx.strokeRect(622, 368, 36, 95);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(640, 368);
  ctx.lineTo(640, 315);
  ctx.moveTo(860, 355);
  ctx.lineTo(860, 308);
  ctx.stroke();

  // Blinking facility beacon LEDs
  const beaconAlpha = 0.35 + 0.65 * Math.abs(Math.sin(state.elapsedTime * 3));
  ctx.fillStyle = `rgba(0, 240, 255, ${beaconAlpha})`;
  ctx.beginPath();
  ctx.arc(640, 313, 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(255, 87, 34, ${beaconAlpha})`;
  ctx.beginPath();
  ctx.arc(860, 306, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // 3. Foreground obsidian-slate volcanic ridge (translucent over bottom deck for grid depth)
  const ridgeGrad = ctx.createLinearGradient(0, 465, 0, CONFIG.HEIGHT);
  ridgeGrad.addColorStop(0, "rgba(13, 19, 36, 0.92)");
  ridgeGrad.addColorStop(1, "rgba(16, 12, 24, 0.78)");
  ctx.fillStyle = ridgeGrad;
  ctx.beginPath();
  ctx.moveTo(0, CONFIG.HEIGHT);
  ctx.lineTo(0, 565);
  ctx.lineTo(190, 490);
  ctx.lineTo(385, 545);
  ctx.lineTo(595, 470);
  ctx.lineTo(815, 538);
  ctx.lineTo(1035, 476);
  ctx.lineTo(CONFIG.WIDTH, 545);
  ctx.lineTo(CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.closePath();
  ctx.fill();

  // Subtle neon rim highlight along foreground volcanic ridge edge
  ctx.strokeStyle = "rgba(0, 240, 255, 0.14)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, 565);
  ctx.lineTo(190, 490);
  ctx.lineTo(385, 545);
  ctx.lineTo(595, 470);
  ctx.lineTo(815, 538);
  ctx.lineTo(1035, 476);
  ctx.lineTo(CONFIG.WIDTH, 545);
  ctx.stroke();

  // 4. Glowing volcanic lava cracks embedded in the ridge slopes
  const lavaCracks = [
    [
      [190, 492],
      [172, 535],
      [195, 578],
      [166, 628],
    ],
    [
      [595, 472],
      [614, 520],
      [588, 566],
      [618, 616],
    ],
    [
      [1035, 478],
      [1018, 528],
      [1042, 575],
      [1025, 624],
    ],
  ];

  const crackPulse = 0.65 + 0.35 * Math.sin(state.elapsedTime * 3.2);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const pts of lavaCracks) {
    // Outer lava heat bloom
    ctx.strokeStyle = `rgba(255, 87, 34, ${0.34 * crackPulse})`;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();

    // Inner bright molten gold-orange vein
    ctx.strokeStyle = `rgba(255, 195, 90, ${0.72 * crackPulse})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  // 5. Animated molten magma trench along the lower caldera rim
  const magmaTopY = CONFIG.HEIGHT - 22;
  const magmaGrad = ctx.createLinearGradient(0, magmaTopY, 0, CONFIG.HEIGHT);
  magmaGrad.addColorStop(0, "rgba(255, 87, 34, 0.20)");
  magmaGrad.addColorStop(0.45, "rgba(255, 120, 20, 0.44)");
  magmaGrad.addColorStop(1, "rgba(255, 196, 70, 0.58)");
  ctx.fillStyle = magmaGrad;
  ctx.beginPath();
  ctx.moveTo(0, CONFIG.HEIGHT);
  for (let x = 0; x <= CONFIG.WIDTH; x += 64) {
    const wave = Math.sin(x * 0.014 + state.elapsedTime * 2.1) * 4;
    ctx.lineTo(x, magmaTopY + wave);
  }
  ctx.lineTo(CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = `rgba(255, 209, 102, ${(0.35 + 0.25 * crackPulse).toFixed(3)})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let x = 0; x <= CONFIG.WIDTH; x += 64) {
    const wave = Math.sin(x * 0.014 + state.elapsedTime * 2.1) * 4;
    if (x === 0) ctx.moveTo(x, magmaTopY + wave);
    else ctx.lineTo(x, magmaTopY + wave);
  }
  ctx.stroke();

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

    // Radial cycle countdown ring around vent perimeter
    if (vent.phaseProgress > 0) {
      ctx.strokeStyle = isActive
        ? "rgba(255, 112, 67, 0.85)"
        : isWarning
          ? `rgba(255, 209, 102, ${(0.6 + pulse * 0.35).toFixed(3)})`
          : "rgba(56, 189, 248, 0.36)";
      ctx.lineWidth = isActive || isWarning ? 2.5 : 1.6;
      ctx.beginPath();
      ctx.arc(
        x,
        y,
        radius + 6,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * vent.phaseProgress
      );
      ctx.stroke();
    }

    // Crisp state label below vent
    ctx.textAlign = "center";
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isActive
      ? "#ffab91"
      : isWarning
        ? CONFIG.COLORS.gold
        : CONFIG.COLORS.textMuted;
    const remText = Number.isFinite(vent.remainingTime) ? ` ${vent.remainingTime.toFixed(1)}s` : "";
    ctx.fillText(
      isActive ? `ACTIVE${remText}` : isWarning ? `ERUPTING${remText}` : `SAFE${remText}`,
      x,
      y + radius + 18
    );

    ctx.restore();
  }
}

function drawCollectorTrack() {
  const { startX, endX, y } = CONFIG.COLLECTOR;
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 3.5);
  const isLit = state.collector.isIlluminated;

  ctx.save();

  // Subtle recessed facility shadow beneath the maglev rail
  ctx.strokeStyle = "rgba(3, 6, 16, 0.72)";
  ctx.lineWidth = 18;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(startX, y);
  ctx.lineTo(endX, y);
  ctx.stroke();

  // Outer dark titanium maglev housing
  const railGrad = ctx.createLinearGradient(0, y - 7, 0, y + 7);
  railGrad.addColorStop(0, "#1c2b4a");
  railGrad.addColorStop(0.5, "#0a1124");
  railGrad.addColorStop(1, "#16223d");
  ctx.strokeStyle = railGrad;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(startX, y);
  ctx.lineTo(endX, y);
  ctx.stroke();

  // Metallic upper & lower guide rails
  ctx.strokeStyle = "rgba(148, 163, 184, 0.34)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(startX + 12, y - 5.5);
  ctx.lineTo(endX - 12, y - 5.5);
  ctx.moveTo(startX + 12, y + 5.5);
  ctx.lineTo(endX - 12, y + 5.5);
  ctx.stroke();

  // Calibration tick notches along the research rail
  ctx.strokeStyle = "rgba(0, 240, 255, 0.24)";
  ctx.lineWidth = 1;
  for (let tx = startX + 30; tx < endX - 20; tx += 45) {
    ctx.beginPath();
    ctx.moveTo(tx, y - 4);
    ctx.lineTo(tx, y + 4);
    ctx.stroke();
  }

  // Central neon-cyan energy conduit (shifts brighter & animated when illuminated)
  ctx.strokeStyle = isLit
    ? `rgba(255, 209, 102, ${0.45 + pulse * 0.35})`
    : "rgba(0, 240, 255, 0.36)";
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 8]);
  ctx.lineDashOffset = -state.elapsedTime * (isLit ? 46 : 18);
  ctx.beginPath();
  ctx.moveTo(startX + 12, y);
  ctx.lineTo(endX - 12, y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Endpoint cybernetic docking pylons
  for (const px of [startX, endX]) {
    ctx.fillStyle = "#080f20";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px - 11, y - 13, 22, 26, 5);
    ctx.fill();
    ctx.stroke();

    // Inner purple & cyan docking core
    ctx.strokeStyle = "rgba(192, 38, 211, 0.55)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, y, 6.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isLit ? "#ffd166" : "#00f0ff";
    ctx.beginPath();
    ctx.arc(px, y, 3, 0, Math.PI * 2);
    ctx.fill();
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

  // Flowing photonic energy pulses along the beam
  const pulseCount = isLit ? 4 : 2;
  const speed = isLit ? 1.55 : 0.75;
  for (let i = 0; i < pulseCount; i++) {
    const t = (state.elapsedTime * speed + i / pulseCount) % 1;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    ctx.fillStyle = isLit ? "rgba(255, 250, 224, 0.9)" : "rgba(255, 224, 130, 0.65)";
    ctx.beginPath();
    ctx.arc(px, py, isLit ? 4.2 : 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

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

  // Subtle aim-point reticle on the collector rail while operating the mirror
  if (state.mirror.isInteracting && !state.collector.isIlluminated && Number.isFinite(state.beam.aimDelta)) {
    const crossX = state.beam.railCrossX;
    if (crossX >= CONFIG.COLLECTOR.startX - 40 && crossX <= CONFIG.COLLECTOR.endX + 40) {
      const isClose = Math.abs(state.beam.aimDelta) <= CONFIG.COLLECTOR.radius * 2.1;
      ctx.save();
      ctx.strokeStyle = isClose ? "rgba(255, 209, 102, 0.75)" : "rgba(0, 240, 255, 0.42)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(crossX, CONFIG.COLLECTOR.y, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }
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

  // Rotating ancient solar aperture ring & rays
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(state.elapsedTime * 0.45);
  ctx.strokeStyle = "rgba(255, 209, 102, 0.42)";
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
    ctx.lineTo(Math.cos(a) * (30 + pulse * 5), Math.sin(a) * (30 + pulse * 5));
    ctx.stroke();
  }
  ctx.restore();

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
  const ringY = y + 10;

  ctx.save();

  const interactRadius = isInteracting
    ? getMirrorDisengageRadius()
    : getMirrorInteractRadius();

  // 1. Segmented cyan / solar-gold cyber-reticle interaction zone ring
  ctx.save();
  ctx.strokeStyle = isInteracting
    ? `rgba(255, 209, 102, ${0.65 + pulse * 0.30})`
    : isPlayerNear
      ? "rgba(0, 240, 255, 0.65)"
      : "rgba(0, 240, 255, 0.18)";
  ctx.fillStyle = isInteracting
    ? "rgba(255, 209, 102, 0.08)"
    : isPlayerNear
      ? "rgba(0, 240, 255, 0.05)"
      : "rgba(0, 240, 255, 0.015)";
  ctx.lineWidth = isInteracting ? 2.2 : 1.4;
  ctx.setLineDash(isInteracting ? [24, 10] : [10, 8]);
  ctx.lineDashOffset = isInteracting ? -state.elapsedTime * 20 : 0;
  ctx.beginPath();
  ctx.arc(x, ringY, interactRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  // Cardinal calibration ticks on the interaction perimeter
  ctx.strokeStyle = isInteracting
    ? "rgba(0, 240, 255, 0.85)"
    : isPlayerNear
      ? "rgba(103, 232, 249, 0.72)"
      : "rgba(0, 240, 255, 0.25)";
  ctx.lineWidth = 2;
  const r = interactRadius;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 6), ringY + Math.sin(a) * (r - 6));
    ctx.lineTo(x + Math.cos(a) * (r + 5), ringY + Math.sin(a) * (r + 5));
    ctx.stroke();
  }
  ctx.restore();

  // 1b. Expanding activation pulse ring on mirror engage
  if (state.mirror.activationPulse > 0) {
    const p = state.mirror.activationPulse;
    const burstR = 45 + (1 - p) * 95;
    ctx.strokeStyle = `rgba(0, 240, 255, ${(p * 0.8).toFixed(3)})`;
    ctx.lineWidth = 2.5 * p;
    ctx.beginPath();
    ctx.arc(x, y, burstR, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 2. Glowing neon-cyan optical control tether when interaction is active
  if (isInteracting) {
    ctx.save();
    ctx.strokeStyle = "rgba(0, 240, 255, 0.26)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(state.player.x, state.player.y);
    ctx.lineTo(x, y + 4);
    ctx.stroke();

    ctx.strokeStyle = "#67e8f9";
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -state.elapsedTime * 34;
    ctx.beginPath();
    ctx.moveTo(state.player.x, state.player.y);
    ctx.lineTo(x, y + 4);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Hydraulic metallic pedestal base (obsidian-navy & brushed alloy)
  const pedGrad = ctx.createLinearGradient(x - 46, y + 14, x + 46, y + 66);
  pedGrad.addColorStop(0, "#152340");
  pedGrad.addColorStop(0.5, "#0a1124");
  pedGrad.addColorStop(1, "#070c1a");

  // Lower anchor plate
  ctx.fillStyle = "#080e1d";
  ctx.strokeStyle = isInteracting ? "#ffd166" : "rgba(0, 240, 255, 0.4)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - 52, y + 58, 104, 11, 3);
  ctx.fill();
  ctx.stroke();

  // Main angled chassis
  ctx.fillStyle = pedGrad;
  ctx.strokeStyle = isInteracting
    ? "#ffd166"
    : isPlayerNear
      ? "#00f0ff"
      : "rgba(56, 189, 248, 0.45)";
  ctx.lineWidth = isInteracting ? 2.2 : 1.8;
  ctx.beginPath();
  ctx.moveTo(x - 44, y + 60);
  ctx.lineTo(x - 27, y + 14);
  ctx.lineTo(x + 27, y + 14);
  ctx.lineTo(x + 44, y + 60);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Twin hydraulic support pistons & cyan/purple status core on pedestal
  ctx.strokeStyle = "rgba(148, 163, 184, 0.42)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x - 28, y + 56);
  ctx.lineTo(x - 18, y + 20);
  ctx.moveTo(x + 28, y + 56);
  ctx.lineTo(x + 18, y + 20);
  ctx.stroke();

  ctx.fillStyle = isInteracting ? "#ffd166" : isPlayerNear ? "#00f0ff" : "#c026d3";
  ctx.beginPath();
  ctx.roundRect(x - 10, y + 34, 20, 6, 3);
  ctx.fill();

  // 4. Rotating futuristic optical mirror assembly
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Titanium emitter cradle & neon edge trim
  const frameGrad = ctx.createLinearGradient(-halfLen, 0, halfLen, 0);
  frameGrad.addColorStop(0, "#101a33");
  frameGrad.addColorStop(0.5, "#233559");
  frameGrad.addColorStop(1, "#101a33");
  ctx.fillStyle = frameGrad;
  ctx.strokeStyle = isInteracting ? "#ffd166" : "#00f0ff";
  ctx.lineWidth = isInteracting ? 2.2 : 1.7;
  ctx.beginPath();
  ctx.roundRect(-halfLen, -2, CONFIG.MIRROR.length, 14, 4);
  ctx.fill();
  ctx.stroke();

  // Side emitter clamp fins (electric purple & alloy)
  ctx.fillStyle = "#1e293b";
  ctx.strokeStyle = isInteracting ? "#00f0ff" : "#c026d3";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-halfLen - 4, -5, 10, 18, 2);
  ctx.roundRect(halfLen - 6, -5, 10, 18, 2);
  ctx.fill();
  ctx.stroke();

  // High-specular optical solar-deflector face (top reflective edge)
  const mirrorGrad = ctx.createLinearGradient(-halfLen, 0, halfLen, 0);
  mirrorGrad.addColorStop(0, "#38bdf8");
  mirrorGrad.addColorStop(0.28, "#e0f2fe");
  mirrorGrad.addColorStop(0.5, "#fffbeb");
  mirrorGrad.addColorStop(0.72, "#ffd166");
  mirrorGrad.addColorStop(1, "#38bdf8");
  ctx.fillStyle = mirrorGrad;
  ctx.beginPath();
  ctx.roundRect(-halfLen + 6, -8, CONFIG.MIRROR.length - 12, 7, 3);
  ctx.fill();

  // Central optical gimbal hub
  const hubGlow = ctx.createRadialGradient(0, 4, 2, 0, 4, 16);
  hubGlow.addColorStop(0, isInteracting ? "rgba(255, 209, 102, 0.9)" : "rgba(0, 240, 255, 0.7)");
  hubGlow.addColorStop(1, "rgba(0, 240, 255, 0)");
  ctx.fillStyle = hubGlow;
  ctx.beginPath();
  ctx.arc(0, 4, 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#081022";
  ctx.strokeStyle = isInteracting ? "#ffd166" : "#00f0ff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 4, isInteracting ? 10 : 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isInteracting ? "#fffbeb" : "#67e8f9";
  ctx.beginPath();
  ctx.arc(0, 4, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 5. Sweep-range arc & telemetry label beneath pedestal
  if (isInteracting) {
    const arcR = halfLen + 18;
    const baseA = -Math.PI / 2;
    ctx.save();
    ctx.strokeStyle = state.mirror.isAtLimit
      ? "rgba(255, 87, 34, 0.75)"
      : "rgba(0, 240, 255, 0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, arcR, baseA + CONFIG.MIRROR.minAngle, baseA + CONFIG.MIRROR.maxAngle);
    ctx.stroke();

    // Current mirror normal tick on sweep arc
    const needleA = baseA + angle;
    ctx.strokeStyle = state.keys.precision ? "#67e8f9" : "#ffd166";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(needleA) * (arcR - 5), y + Math.sin(needleA) * (arcR - 5));
    ctx.lineTo(x + Math.cos(needleA) * (arcR + 5), y + Math.sin(needleA) * (arcR + 5));
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = isInteracting ? "#ffd166" : "#9fb7d3";
  ctx.font = '600 12px "Cascadia Mono", "Consolas", "Segoe UI", monospace';
  ctx.textAlign = "center";
  const deg = Math.round((angle * 180) / Math.PI);
  const fineTag = isInteracting && state.keys.precision ? " • FINE" : "";
  const limitTag = isInteracting && state.mirror.isAtLimit ? " [LIMIT]" : "";
  const label = isInteracting
    ? `HELIOSTAT ACTIVE (${deg >= 0 ? "+" : ""}${deg}°${fineTag}${limitTag})`
    : `HELIOSTAT MOUNT (${deg >= 0 ? "+" : ""}${deg}°)`;
  ctx.fillText(label, x, y + 90);

  // 6. Floating cyberpunk interaction prompt pill
  if (isInteracting || isPlayerNear) {
    const promptText = isInteracting
      ? "ACTIVE • A/D: Rotate • Shift: Fine • E: Exit"
      : "E / Click – Interact";
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    const textWidth = ctx.measureText(promptText).width;
    const pillW = textWidth + 30;
    const pillH = 28;
    const pillX = x - pillW / 2;
    const pillY = y - 78;

    ctx.fillStyle = isInteracting
      ? "rgba(10, 17, 36, 0.95)"
      : "rgba(6, 12, 26, 0.94)";
    ctx.strokeStyle = isInteracting ? "#ffd166" : "#00f0ff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isInteracting ? "#ffd166" : "#eef6ff";
    ctx.fillText(promptText, x, pillY + 18.5);
  }

  ctx.restore();
}

function drawCollector() {
  const { x, y, isIlluminated, hitPoint } = state.collector;
  const r = CONFIG.COLLECTOR.radius;
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 7);

  ctx.save();

  // 1. Bright solar-gold & lava-orange aura halo when illuminated
  if (isIlluminated) {
    const aura = ctx.createRadialGradient(x, y, r * 0.35, x, y, r * 2.5 + pulse * 10);
    aura.addColorStop(0, "rgba(255, 244, 204, 0.88)");
    aura.addColorStop(0.42, "rgba(255, 180, 48, 0.48)");
    aura.addColorStop(0.72, "rgba(255, 87, 34, 0.22)");
    aura.addColorStop(1, "rgba(255, 87, 34, 0)");

    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Rotating outer telemetry stabilizer arcs (fast gold when illuminated, slow cyan standby)
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(state.elapsedTime * (isIlluminated ? 2.4 : 0.6));
  ctx.strokeStyle = isIlluminated ? "#ffd166" : "rgba(0, 240, 255, 0.48)";
  ctx.lineWidth = isIlluminated ? 2.6 : 1.6;
  for (let i = 0; i < 4; i++) {
    const startA = i * (Math.PI / 2) + 0.22;
    ctx.beginPath();
    ctx.arc(0, 0, r + 6, startA, startA + Math.PI / 2 - 0.44);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Four metallic geothermal containment clamps around the housing
  ctx.save();
  ctx.translate(x, y);
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2 + Math.PI / 4);
    ctx.fillStyle = "#16233d";
    ctx.strokeStyle = isIlluminated ? "#ffd166" : "#38bdf8";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-4, -r - 4, 8, 9, 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // 4. Outer dark titanium & midnight-navy collector housing
  const shellGrad = ctx.createRadialGradient(x - 6, y - 6, 4, x, y, r);
  shellGrad.addColorStop(0, isIlluminated ? "#3c2918" : "#1a2847");
  shellGrad.addColorStop(1, isIlluminated ? "#1f1210" : "#080f20");
  ctx.fillStyle = shellGrad;
  ctx.strokeStyle = isIlluminated ? "#ffd166" : "#00f0ff";
  ctx.lineWidth = isIlluminated ? 3.2 : 2.2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner electric-purple / cyan containment collar
  ctx.strokeStyle = isIlluminated ? "rgba(255, 152, 0, 0.75)" : "rgba(192, 38, 211, 0.55)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x, y, r - 6, 0, Math.PI * 2);
  ctx.stroke();

  // 5. Inner energy containment crystal core
  const coreGrad = ctx.createRadialGradient(x, y, 2, x, y, r - 9);
  if (isIlluminated) {
    coreGrad.addColorStop(0, "#ffffff");
    coreGrad.addColorStop(0.45, "#ffd166");
    coreGrad.addColorStop(0.82, "#ff5722");
    coreGrad.addColorStop(1, "#7c1d0c");
  } else {
    coreGrad.addColorStop(0, "#38bdf8");
    coreGrad.addColorStop(0.4, "#0f2744");
    coreGrad.addColorStop(1, "#050914");
  }

  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(x, y, r - 9, 0, Math.PI * 2);
  ctx.fill();

  // 5b. Radial illumination charge arc around collector core
  if (state.illumination > 0) {
    const chargeRatio = Math.min(1, state.illumination / 100);
    ctx.strokeStyle = isIlluminated ? "#fff4cc" : "#ffd166";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(
      x,
      y,
      r - 3,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * chargeRatio
    );
    ctx.stroke();
  }

  // 6. Impact flare where the sunlight beam strikes the collector
  if (isIlluminated && hitPoint) {
    const flareR = 7 + pulse * 3.5;
    ctx.fillStyle = "rgba(255, 250, 224, 0.95)";
    ctx.beginPath();
    ctx.arc(hitPoint.x, hitPoint.y, flareR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(0, 240, 255, 0.7)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(hitPoint.x, hitPoint.y, flareR + 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 7. High-contrast status label above collector
  ctx.textAlign = "center";
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = isIlluminated ? "#ffd166" : "#9fb7d3";
  const levelCfg = LEVELS[state.level] || LEVELS[1];
  ctx.fillText(
    isIlluminated ? `LOCKED • +${levelCfg.chargeRate}%/s` : "SOLAR COLLECTOR",
    x,
    y - r - 16
  );

  ctx.restore();
}

/**
 * Shared futuristic explorer armor silhouette used by both the player (titanium + cyan)
 * and the 3-second delayed shadow hazard (void + electric purple neon).
 */
function drawExplorerArmor(palette, facingX, facingY, isMoving, pulse, strideTime) {
  const legSwing = isMoving ? Math.sin(strideTime * 2.4) * 3 : 0;

  // Soft back aura
  const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 36 + (isMoving ? 4 : 0));
  aura.addColorStop(0, palette.auraInner);
  aura.addColorStop(0.55, palette.auraMid);
  aura.addColorStop(1, palette.auraOuter);
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 40, 0, Math.PI * 2);
  ctx.fill();

  // Articulated armored greaves / boots
  ctx.fillStyle = palette.armorDark;
  ctx.strokeStyle = palette.seamColor;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-8, 12 + legSwing * 0.4, 6, 8, 2);
  ctx.roundRect(2, 12 - legSwing * 0.4, 6, 8, 2);
  ctx.fill();
  ctx.stroke();

  // Main beveled titanium torso & flared armored coat/pauldrons
  const armorGrad = ctx.createLinearGradient(-16, -6, 16, 16);
  armorGrad.addColorStop(0, palette.armorLight);
  armorGrad.addColorStop(0.5, palette.armorMid);
  armorGrad.addColorStop(1, palette.armorDark);

  ctx.fillStyle = armorGrad;
  ctx.beginPath();
  ctx.moveTo(-11, 15);
  ctx.lineTo(-14, 3);
  ctx.lineTo(-16, -3);
  ctx.lineTo(-9, -7);
  ctx.lineTo(9, -7);
  ctx.lineTo(16, -3);
  ctx.lineTo(14, 3);
  ctx.lineTo(11, 15);
  ctx.closePath();

  if (palette.outerGlowStroke) {
    ctx.strokeStyle = palette.outerGlowStroke;
    ctx.lineWidth = 5.5;
    ctx.stroke();
  }
  ctx.fill();

  // Crisp neon armor outline
  ctx.strokeStyle = palette.outlineColor;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Neon armor seam lines (shoulder plates & waist trim)
  ctx.strokeStyle = palette.seamColor;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-14, -1);
  ctx.lineTo(-6, 3);
  ctx.lineTo(-8, 13);
  ctx.moveTo(14, -1);
  ctx.lineTo(6, 3);
  ctx.lineTo(8, 13);
  ctx.moveTo(-9, 10);
  ctx.lineTo(9, 10);
  ctx.stroke();

  // Glowing chest power core
  const coreRadius = 3.6 + pulse * 0.8;
  const coreGlow = ctx.createRadialGradient(0, 3, 0.5, 0, 3, 9 + pulse * 2);
  coreGlow.addColorStop(0, palette.coreBright);
  coreGlow.addColorStop(0.45, palette.seamColor);
  coreGlow.addColorStop(1, palette.auraOuter);
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(0, 3, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.coreBright;
  ctx.beginPath();
  ctx.arc(0, 3, coreRadius, 0, Math.PI * 2);
  ctx.fill();

  // Futuristic tech helmet
  ctx.fillStyle = palette.armorLight;
  ctx.beginPath();
  ctx.arc(0, -12, 11.5, 0, Math.PI * 2);
  if (palette.outerGlowStroke) {
    ctx.strokeStyle = palette.outerGlowStroke;
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  ctx.fill();
  ctx.strokeStyle = palette.outlineColor;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Curved glowing visor oriented subtly toward facing direction
  const vx = facingX * 3.2;
  const vy = facingY * 1.8;

  // Recessed dark visor housing
  ctx.fillStyle = "#05070d";
  ctx.beginPath();
  ctx.moveTo(-8 + vx * 0.45, -13 + vy * 0.45);
  ctx.quadraticCurveTo(vx * 0.5, -16.5 + vy * 0.45, 8 + vx * 0.45, -13 + vy * 0.45);
  ctx.quadraticCurveTo(vx * 0.5, -8.5 + vy * 0.45, -8 + vx * 0.45, -13 + vy * 0.45);
  ctx.closePath();
  ctx.fill();

  // Outer neon visor bloom
  ctx.lineCap = "round";
  ctx.strokeStyle = palette.visorGlow;
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(-6.5 + vx * 0.65, -12.5 + vy * 0.65);
  ctx.quadraticCurveTo(vx * 0.75, -10.2 + vy * 0.65, 6.5 + vx * 0.65, -12.5 + vy * 0.65);
  ctx.stroke();

  // Bright inner curved visor slit
  ctx.strokeStyle = palette.visorCore;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6 + vx * 0.65, -12.5 + vy * 0.65);
  ctx.quadraticCurveTo(vx * 0.75, -10.2 + vy * 0.65, 6 + vx * 0.65, -12.5 + vy * 0.65);
  ctx.stroke();
}

function drawShadowHazard() {
  const s = state.shadow;
  if (!s.enabled) return;

  ctx.save();

  // Before 3.0s elapses, show a cyberpunk purple summoning ring at the origin point
  if (!s.isActive) {
    const remaining = Math.max(0, CONFIG.SHADOW.delaySeconds - state.elapsedTime);
    const progress = Math.min(1, state.elapsedTime / CONFIG.SHADOW.delaySeconds);
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 8);

    ctx.strokeStyle = `rgba(217, 70, 239, ${0.35 + pulse * 0.35})`;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(s.x, s.y, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Countdown progress arc
    ctx.strokeStyle = "#e879f9";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 29, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = "#f0abfc";
    ctx.fillText(`SHADOW IN ${remaining.toFixed(1)}s`, s.x, s.y + 44);

    ctx.restore();
    return;
  }

  // 0. Subtle dotted path preview showing where the shadow echo will travel next
  if (s.history.length > 4) {
    ctx.strokeStyle = "rgba(217, 70, 239, 0.22)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    const step = Math.max(1, Math.floor(s.history.length / 18));
    for (let i = 1; i < s.history.length; i += step) {
      ctx.lineTo(s.history[i].x, s.history[i].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 1. Fading cyberpunk purple neon afterimage trail behind the shadow
  for (const node of s.trail) {
    const alpha = Math.max(0, node.alpha);

    ctx.globalAlpha = alpha * 0.32;
    ctx.fillStyle = "#7e22ce";
    ctx.beginPath();
    ctx.ellipse(node.x, node.y + 3, 14, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = alpha * 0.72;
    ctx.strokeStyle = "#e879f9";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(node.x, node.y - 12, 10, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // 2. Ground neon ring beneath shadow
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 7);
  ctx.fillStyle = "rgba(24, 6, 40, 0.58)";
  ctx.beginPath();
  ctx.ellipse(s.x, s.y + 22, 17, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(217, 70, 239, ${0.55 + pulse * 0.35})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(s.x, s.y + 22, 22, 8.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Matching armored shadow silhouette with dark purple neon outlines & visor
  const bob = Math.sin(s.strideTime * 2.4) * 2.4;
  ctx.translate(s.x, s.y + bob);

  drawExplorerArmor(
    {
      armorLight: "#120621",
      armorMid: "#0b0414",
      armorDark: "#06020b",
      outlineColor: "#e879f9",
      outerGlowStroke: "rgba(192, 38, 211, 0.45)",
      seamColor: "#c026d3",
      coreBright: "#f5d0fe",
      visorGlow: "rgba(217, 70, 239, 0.85)",
      visorCore: "#fae8ff",
      auraInner: "rgba(192, 38, 211, 0.46)",
      auraMid: "rgba(147, 51, 234, 0.24)",
      auraOuter: "rgba(88, 28, 135, 0)",
    },
    s.facingX,
    s.facingY,
    true,
    pulse,
    s.strideTime
  );

  // Label above shadow
  ctx.textAlign = "center";
  ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = "#f0abfc";
  ctx.fillText("3s SHADOW", 0, -30);

  ctx.restore();
}

function drawPlayerShadowWarning(p, prox) {
  if (!prox.active || prox.stage === "safe") return;

  const pulseFreq = prox.stage === "critical" ? 12 : prox.stage === "approaching" ? 7 : 4;
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * pulseFreq);
  const d = prox.danger;

  // Graduated electric-purple warning aura behind the explorer
  const auraRadius = 40 + d * 18 + pulse * 4;
  const aura = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, auraRadius);
  aura.addColorStop(0, `rgba(192, 38, 211, ${(0.16 + d * 0.28).toFixed(3)})`);
  aura.addColorStop(0.6, `rgba(217, 70, 239, ${(0.08 + d * 0.16).toFixed(3)})`);
  aura.addColorStop(1, "rgba(168, 85, 247, 0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(p.x, p.y, auraRadius, 0, Math.PI * 2);
  ctx.fill();

  // Outer perimeter pulse ring(s) around player
  const baseAlpha = 0.28 + d * 0.52 + pulse * 0.14;
  ctx.strokeStyle = `rgba(232, 121, 249, ${Math.min(0.95, baseAlpha).toFixed(3)})`;
  ctx.lineWidth = prox.stage === "critical" ? 2.4 : 1.6;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 28 + pulse * 2.5, 0, Math.PI * 2);
  ctx.stroke();

  if (prox.stage === "critical") {
    ctx.strokeStyle = `rgba(245, 208, 254, ${(0.45 + pulse * 0.4).toFixed(3)})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 35 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Directional chevron orbiting outside the player pointing toward the shadow
  const chevronRadius = prox.stage === "critical" ? 41 : 37;
  const tipX = p.x + Math.cos(prox.angle) * (chevronRadius + 6);
  const tipY = p.y + Math.sin(prox.angle) * (chevronRadius + 6);
  const wingSpread = 0.34;
  const leftX = p.x + Math.cos(prox.angle - wingSpread) * (chevronRadius - 3);
  const leftY = p.y + Math.sin(prox.angle - wingSpread) * (chevronRadius - 3);
  const rightX = p.x + Math.cos(prox.angle + wingSpread) * (chevronRadius - 3);
  const rightY = p.y + Math.sin(prox.angle + wingSpread) * (chevronRadius - 3);

  ctx.strokeStyle = prox.stage === "critical" ? "#fae8ff" : "#e879f9";
  ctx.lineWidth = prox.stage === "critical" ? 3 : 2.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(leftX, leftY);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(rightX, rightY);
  ctx.stroke();
}

function drawPlayer() {
  const p = state.player;
  const speed = Math.hypot(p.vx, p.vy);
  const isMoving = speed > 18;
  const bob = isMoving ? Math.sin(p.strideTime * 2.4) * 2.4 : Math.sin(state.elapsedTime * 2.5) * 1.0;
  const lean = (p.vx / CONFIG.PLAYER.maxSpeed) * 0.12;
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * (isMoving ? 8 : 3.5));
  const shadowProx = getShadowProximityInfo();

  ctx.save();

  // 0. Behind-armor shadow proximity warning aura & directional chevron (Level 2 only)
  drawPlayerShadowWarning(p, shadowProx);

  // 1. Glowing cyan energy particle trail behind moving explorer
  for (const spark of p.trails) {
    const alpha = Math.max(0, spark.alpha);
    ctx.globalAlpha = alpha * 0.35;
    ctx.fillStyle = "#00f0ff";
    ctx.beginPath();
    ctx.arc(spark.x, spark.y, spark.radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = alpha * 0.92;
    ctx.fillStyle = "#cffafe";
    ctx.beginPath();
    ctx.arc(spark.x, spark.y, spark.radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 2. Ground contact shadow & neon cyan movement pulse ring
  ctx.fillStyle = "rgba(4, 8, 16, 0.52)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 22, 16, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isMoving
    ? `rgba(0, 240, 255, ${0.55 + pulse * 0.35})`
    : "rgba(0, 240, 255, 0.24)";
  ctx.lineWidth = isMoving ? 2.2 : 1.3;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 22, isMoving ? 22 + pulse * 2 : 19, isMoving ? 8.5 : 7, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (isMoving) {
    ctx.strokeStyle = "rgba(103, 232, 249, 0.28)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 22, 27 + pulse * 3, 10.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3. Futuristic explorer armor (dark titanium + neon cyan seams, core & curved visor)
  ctx.translate(p.x, p.y + bob);
  ctx.rotate(lean);

  drawExplorerArmor(
    {
      armorLight: "#273549",
      armorMid: "#172030",
      armorDark: "#0b111e",
      outlineColor: "#38bdf8",
      outerGlowStroke: isMoving ? "rgba(0, 240, 255, 0.28)" : "rgba(0, 240, 255, 0.14)",
      seamColor: "#00f0ff",
      coreBright: "#ecfeff",
      visorGlow: "rgba(0, 240, 255, 0.85)",
      visorCore: "#e0f2fe",
      auraInner: isMoving ? "rgba(0, 240, 255, 0.34)" : "rgba(0, 240, 255, 0.18)",
      auraMid: "rgba(14, 165, 233, 0.14)",
      auraOuter: "rgba(0, 240, 255, 0)",
    },
    p.facingX,
    p.facingY,
    isMoving,
    pulse,
    p.strideTime
  );

  ctx.restore();
}

function drawEmbers() {
  ctx.save();
  for (const ember of state.embers) {
    const flicker = 0.72 + 0.28 * Math.sin(state.elapsedTime * 5 + ember.driftPhase);
    const alpha = ember.alpha * flicker;

    // Distribute atmospheric particles across lava orange/gold, neon cyan, and electric purple
    let glowColor = "rgba(255, 87, 34, 0.35)";
    let coreColor = "#ffd166";
    if (ember.driftPhase >= 5.2) {
      glowColor = "rgba(217, 70, 239, 0.32)";
      coreColor = "#f5d0fe";
    } else if (ember.driftPhase >= 3.7) {
      glowColor = "rgba(0, 240, 255, 0.30)";
      coreColor = "#cffafe";
    }

    ctx.globalAlpha = alpha * 0.6;
    ctx.fillStyle = glowColor;
    ctx.beginPath();
    ctx.arc(ember.x, ember.y, ember.radius * 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = alpha;
    ctx.fillStyle = coreColor;
    ctx.beginPath();
    ctx.arc(ember.x, ember.y, ember.radius * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const sp of state.sparks) {
    const alpha = Math.max(0, Math.min(1, sp.life / sp.maxLife));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.radius * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawIlluminationProgress() {
  const barWidth = CONFIG.HUD.barWidth;
  const barHeight = CONFIG.HUD.barHeight;
  const barX = CONFIG.WIDTH - barWidth - CONFIG.HUD.marginRight;
  const barY = CONFIG.HUD.topY;
  const ratio = state.illumination / 100;
  const isLit = state.collector.isIlluminated;
  const panelX = barX - 18;
  const panelY = barY - 14;
  const panelW = barWidth + 36;
  const panelH = 64;
  const shadowProx = getShadowProximityInfo();
  const isShadowAlert = shadowProx.stage === "approaching" || shadowProx.stage === "critical";
  const alertPulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * (shadowProx.stage === "critical" ? 12 : 7));

  ctx.save();

  // Cyberpunk obsidian-navy glass panel matching top HUD bar
  const panelGrad = ctx.createLinearGradient(panelX, panelY, panelX, panelY + panelH);
  panelGrad.addColorStop(0, "rgba(14, 23, 46, 0.92)");
  panelGrad.addColorStop(1, "rgba(6, 10, 22, 0.94)");
  ctx.fillStyle = panelGrad;
  ctx.strokeStyle = isShadowAlert
    ? `rgba(232, 121, 249, ${(0.55 + alertPulse * 0.4).toFixed(3)})`
    : isLit
      ? "rgba(255, 209, 102, 0.78)"
      : "rgba(0, 240, 255, 0.36)";
  ctx.lineWidth = isShadowAlert ? 2 : 1.5;
  ctx.beginPath();
  ctx.roundRect(panelX, panelY, panelW, panelH, 10);
  ctx.fill();
  ctx.stroke();

  // Neon corner accents
  ctx.strokeStyle = isShadowAlert ? "#e879f9" : isLit ? "#ffd166" : "#00f0ff";
  ctx.lineWidth = 2;
  const corner = 10;
  ctx.beginPath();
  ctx.moveTo(panelX, panelY + corner);
  ctx.lineTo(panelX, panelY + 2);
  ctx.lineTo(panelX + corner, panelY + 2);
  ctx.moveTo(panelX + panelW - corner, panelY + panelH - 2);
  ctx.lineTo(panelX + panelW, panelY + panelH - 2);
  ctx.lineTo(panelX + panelW, panelY + panelH - corner);
  ctx.stroke();

  // Status beacon dot + chamber telemetry label
  ctx.fillStyle = isLit ? "#ffd166" : "#00f0ff";
  ctx.beginPath();
  ctx.arc(barX + 4, barY - 0.5, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = "#eef6ff";
  ctx.textAlign = "left";
  ctx.fillText(`CHAMBER 0${state.level}  •  ILLUMINATION`, barX + 14, barY + 4);

  ctx.font = '700 14px "Cascadia Mono", "Consolas", monospace';
  ctx.textAlign = "right";
  ctx.fillStyle = state.isCharged || isLit ? "#ffd166" : "#67e8f9";
  ctx.fillText(`${Math.round(state.illumination)}%`, barX + barWidth, barY + 4);

  // Recessed telemetry bar track
  const trackY = barY + 15;
  ctx.fillStyle = "rgba(4, 7, 16, 0.92)";
  ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(barX, trackY, barWidth, barHeight, 6);
  ctx.fill();
  ctx.stroke();

  // Progress bar fill (lava-orange -> solar-gold -> glowing tip)
  if (ratio > 0) {
    const fillW = Math.max(10, barWidth * ratio);
    const fillGrad = ctx.createLinearGradient(barX, trackY, barX + barWidth, trackY);
    fillGrad.addColorStop(0, "#ff5722");
    fillGrad.addColorStop(0.55, "#ff9800");
    fillGrad.addColorStop(1, "#ffd166");

    ctx.fillStyle = fillGrad;
    ctx.beginPath();
    ctx.roundRect(barX, trackY, fillW, barHeight, 6);
    ctx.fill();

    // Bright cyan-white leading energy edge
    ctx.fillStyle = isLit ? "#ffffff" : "#67e8f9";
    ctx.fillRect(barX + fillW - 3, trackY + 2, 3, barHeight - 4);
  }

  // Subtle 10% calibration notch dividers across the gauge
  ctx.strokeStyle = "rgba(5, 8, 20, 0.55)";
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 10; i++) {
    const notchX = barX + (barWidth * i) / 10;
    ctx.beginPath();
    ctx.moveTo(notchX, trackY + 2);
    ctx.lineTo(notchX, trackY + barHeight - 2);
    ctx.stroke();
  }

  // Gaze-level shadow warning strip directly below Core Charge / Illumination HUD
  if (isShadowAlert) {
    const alertY = panelY + panelH + 8;
    const alertH = 26;
    const isCritical = shadowProx.stage === "critical";

    ctx.fillStyle = isCritical
      ? `rgba(46, 16, 101, ${(0.86 + alertPulse * 0.12).toFixed(3)})`
      : "rgba(24, 10, 48, 0.88)";
    ctx.strokeStyle = isCritical ? "#f0abfc" : "rgba(217, 70, 239, 0.72)";
    ctx.lineWidth = isCritical ? 1.8 : 1.3;
    ctx.beginPath();
    ctx.roundRect(panelX, alertY, panelW, alertH, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isCritical ? "#fae8ff" : "#e879f9";
    ctx.font = '700 11px "Cascadia Mono", "Consolas", "Segoe UI", monospace';
    ctx.textAlign = "center";
    const alertLabel = isCritical
      ? "SHADOW CRITICAL — MOVE NOW!"
      : `SHADOW APPROACHING (${Math.round(shadowProx.distance)}px)`;
    ctx.fillText(alertLabel, panelX + panelW / 2, alertY + 17);
  }

  ctx.restore();
}

// ============================================================================
// 8. UI & INPUT CONTROLS
// ============================================================================

function clearAllInputs() {
  state.keys.left = false;
  state.keys.right = false;
  state.keys.precision = false;
  state.playerKeys.up = false;
  state.playerKeys.down = false;
  state.playerKeys.left = false;
  state.playerKeys.right = false;
}

function formatCompletionDuration(seconds) {
  const safeSeconds = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  if (safeSeconds < 60) {
    return `${safeSeconds.toFixed(1)}s`;
  }
  const mins = Math.floor(safeSeconds / 60);
  const rem = (safeSeconds % 60).toFixed(1).padStart(4, "0");
  return `${mins}m ${rem}s`;
}

function getCurrentProjectedStars(levelNumber, elapsedTime) {
  const thresholds = STAR_THRESHOLDS[levelNumber] || STAR_THRESHOLDS[1];
  const safeTime = Math.max(0, Number.isFinite(elapsedTime) ? elapsedTime : 0);
  if (safeTime <= thresholds.threeStarMaxTime) return 3;
  if (safeTime <= thresholds.twoStarMaxTime) return 2;
  return 1;
}

/**
 * Calculates an independent 1-3 star rating for a single completed level
 * using objective completion, completion time, and average charge rate.
 */
function calculateLevelStars(levelNumber, elapsedTime, illumination) {
  if (!Number.isFinite(illumination) || illumination < 100) return 0;

  const thresholds = STAR_THRESHOLDS[levelNumber] || STAR_THRESHOLDS[1];
  const safeTime = Math.max(0.1, Number.isFinite(elapsedTime) ? elapsedTime : 0);
  const avgChargeRate = illumination / safeTime;
  const minThreeStarRate = 100 / thresholds.threeStarMaxTime;
  const minTwoStarRate = 100 / thresholds.twoStarMaxTime;

  if (safeTime <= thresholds.threeStarMaxTime && avgChargeRate >= minThreeStarRate) {
    return 3;
  }
  if (safeTime <= thresholds.twoStarMaxTime && avgChargeRate >= minTwoStarRate) {
    return 2;
  }
  return 1;
}

function renderCompletionStars(stars, chamberLabel) {
  const earnedCount = Math.max(1, Math.min(3, Math.round(stars)));
  ui.completionRating.setAttribute(
    "aria-label",
    `Chamber ${chamberLabel} rating: ${earnedCount} out of 3 stars`
  );
  ui.completionRatingText.textContent = `Chamber ${chamberLabel} Rating • ${earnedCount} / 3 Stars`;

  ui.completionStarEls.forEach((starEl, index) => {
    starEl.classList.toggle("is-earned", index < earnedCount);
  });
}

function completeCurrentLevel() {
  // Guard ensures the completion screen never triggers repeatedly
  if (state.levelCompleted || state.hasLost) return;

  state.mode = "completed";
  state.levelCompleted = true;
  state.isCharged = true;
  state.illumination = 100;
  state.isRunning = false;
  state.mirror.isInteracting = false;
  state.effects.flashColor = "#ffd166";
  state.effects.flashAlpha = 0.28;
  addScreenShake(0.35);
  clearAllInputs();

  const levelCfg = LEVELS[state.level] || LEVELS[1];
  const isFinalLevel = state.level === 2;
  const chargeText = `${Math.round(state.illumination)}%`;
  const earnedStars = calculateLevelStars(state.level, state.elapsedTime, state.illumination);
  state.levelStars[state.level] = earnedStars;
  state.bestStars[state.level] = Math.max(state.bestStars[state.level] || 0, earnedStars);

  ui.completionOverlay.classList.toggle("completion-overlay-final", isFinalLevel);
  ui.completionCard.classList.toggle("completion-card-final", isFinalLevel);
  ui.completionCard.classList.toggle("completion-card-chamber1", !isFinalLevel);
  ui.completionScoreBox.hidden = isFinalLevel;
  ui.completionStatsGrid.hidden = !isFinalLevel;

  renderCompletionStars(earnedStars, levelCfg.chamberLabel);

  if (!isFinalLevel) {
    ui.completionEyebrow.textContent = "Sector G-0701 • Chamber 01";
    ui.completionTitle.textContent = "CHAMBER 01 — STABILIZED";
    ui.completionMessage.textContent =
      "Solar beam locked onto the moving collector. Geothermal core energized and ready for Sector 02.";
    ui.nextLevelBtn.textContent = "Continue to Level 2";
  } else {
    const totalChambers = Object.keys(LEVELS).length;
    ui.completionEyebrow.textContent = "Sector G-0701 • Final Victory";
    ui.completionTitle.textContent = "MISSION COMPLETED";
    ui.completionMessage.textContent =
      "All volcanic chambers stabilized! You navigated the cycling basalt vents and outmaneuvered your 3-second shadow echo.";
    ui.statChambers.textContent = `${state.level} / ${totalChambers}`;
    ui.statCharge.textContent = chargeText;
    ui.statTime.textContent = formatCompletionDuration(state.elapsedTime);
    ui.statHazards.textContent = `${state.vents.length} Vents • ${CONFIG.SHADOW.delaySeconds.toFixed(1)}s Shadow`;
    ui.nextLevelBtn.textContent = "Restart Game";
  }

  ui.completionScore.textContent = chargeText;
  ui.completionOverlay.hidden = false;
  syncUI();
  if (ui.nextLevelBtn) {
    ui.nextLevelBtn.focus();
  }

  if (isFinalLevel) {
    ui.completionOverlay.dataset.victoryTrack = "final";
    playFinalVictoryMusic();
  } else {
    ui.completionOverlay.dataset.victoryTrack = "chamber1";
    playChamber1VictoryMusic();
  }
}

function isShadowLossCheck(reason) {
  return reason === "shadow";
}

function triggerLose(reason) {
  if (state.hasLost || state.levelCompleted) return;

  stopFinalVictoryMusic();
  playSfx("lose");
  state.mode = "lost";
  state.hasLost = true;
  state.loseReason = reason === "shadow" ? "shadow" : "vent";
  state.isRunning = false;
  state.mirror.isInteracting = false;
  state.effects.flashColor = isShadowLossCheck(reason) ? "#c026d3" : "#ff5722";
  state.effects.flashAlpha = 0.34;
  addScreenShake(0.65);
  clearAllInputs();

  const isShadowLoss = state.loseReason === "shadow";
  ui.loseCard.classList.toggle("completion-card-shadow", isShadowLoss);
  ui.loseCard.classList.toggle("completion-card-danger", !isShadowLoss);
  ui.loseCrest.classList.toggle("completion-crest-shadow", isShadowLoss);
  ui.loseCrest.classList.toggle("completion-crest-danger", !isShadowLoss);
  ui.loseEyebrow.classList.toggle("completion-eyebrow-shadow", isShadowLoss);
  ui.loseEyebrow.classList.toggle("completion-eyebrow-danger", !isShadowLoss);

  if (isShadowLoss) {
    ui.loseEyebrow.textContent = "Chamber 02 Shadow Hazard";
    ui.loseTitle.textContent = "Caught by Delayed Shadow";
    ui.loseMessage.textContent =
      "Your 3-second shadow echo caught up to you! Keep moving and avoid crossing back into your recent path.";
  } else {
    ui.loseEyebrow.textContent = "Chamber 02 Hazard";
    ui.loseTitle.textContent = "Scorched by Basalt Vent";
    ui.loseMessage.textContent =
      "You touched an erupting basalt vent! Wait for vents to cool into their inactive state before crossing.";
  }

  ui.loseScore.textContent = `${Math.round(state.illumination)}%`;
  ui.loseOverlay.hidden = false;
  syncUI();
  if (ui.restartLevelBtn) {
    ui.restartLevelBtn.focus();
  }
}

function handleCompletionAction() {
  if (state.level === 1) {
    startLevel(2);
  } else {
    startLevel(1);
  }
}

const lastUiSnapshot = {
  toggleText: "",
  toggleDisabled: null,
  isPaused: null,
  pauseEyebrow: "",
  statusText: "",
  chamber: "",
  charge: "",
  time: "",
  pace: "",
  paceColor: "",
};

function syncUI() {
  if (!hasDocument || !ui.toggleBtn) return;
  const levelCfg = LEVELS[state.level] || LEVELS[1];
  const isMenuOpen = state.mode === "menu";
  const isModalOpen = isMenuOpen || state.levelCompleted || state.hasLost;

  const toggleText = state.isRunning ? "Pause" : "Start";
  if (lastUiSnapshot.toggleText !== toggleText) {
    ui.toggleBtn.textContent = toggleText;
    lastUiSnapshot.toggleText = toggleText;
  }
  if (lastUiSnapshot.toggleDisabled !== isModalOpen) {
    ui.toggleBtn.disabled = isModalOpen;
    lastUiSnapshot.toggleDisabled = isModalOpen;
  }

  if (ui.pauseOverlay) {
    const isPaused = state.mode === "paused";
    if (lastUiSnapshot.isPaused !== isPaused) {
      ui.pauseOverlay.hidden = !isPaused;
      lastUiSnapshot.isPaused = isPaused;
    }
    if (isPaused && ui.pauseEyebrow) {
      const eyebrow = `Sector G-0701 • Chamber ${levelCfg.chamberLabel}`;
      if (lastUiSnapshot.pauseEyebrow !== eyebrow) {
        ui.pauseEyebrow.textContent = eyebrow;
        lastUiSnapshot.pauseEyebrow = eyebrow;
      }
    }
  }

  let nextStatus = "";
  if (isMenuOpen) {
    nextStatus = "Select a Chamber to begin the mission";
  } else if (state.hasLost) {
    nextStatus =
      state.loseReason === "shadow"
        ? "Caught by your 3-second delayed shadow! Click Restart Level 2 or press R"
        : "Scorched by an active basalt vent! Click Restart Level 2 or press R";
  } else if (state.levelCompleted) {
    nextStatus =
      state.level === 1
        ? "CHAMBER 01 — STABILIZED! Continue to Level 2 or press R to replay"
        : "MISSION COMPLETED! Click Restart Game to play again or press R to replay Chamber 02";
  } else if (!state.isRunning) {
    nextStatus = "Paused — Press Space or Start to resume";
  } else {
    const shadowProx = getShadowProximityInfo();
    if (shadowProx.stage === "critical") {
      nextStatus = "SHADOW CRITICAL — Move to dodge!";
    } else if (state.collector.isIlluminated) {
      nextStatus = state.mirror.isInteracting
        ? "Sunlight Aligned — Charging Collector! (E to exit mirror)"
        : "Sunlight Aligned — Charging Collector!";
    } else if (state.mirror.isInteracting) {
      nextStatus = "Operating Mirror — Use A / D to rotate (Press E to exit)";
    } else if (state.mirror.isPlayerNear) {
      nextStatus = "Near Heliostat Mount — Press E to operate mirror";
    } else {
      nextStatus =
        state.level === 2
          ? "Level 2: Dodge active vents & your 3s shadow — reach the Heliostat Mount"
          : "Use Arrow keys to approach the Heliostat Mount";
    }
  }

  if (lastUiSnapshot.statusText !== nextStatus) {
    ui.statusText.textContent = nextStatus;
    lastUiSnapshot.statusText = nextStatus;
  }

  if (lastUiSnapshot.chamber !== levelCfg.chamberLabel) {
    ui.chamberVal.textContent = levelCfg.chamberLabel;
    lastUiSnapshot.chamber = levelCfg.chamberLabel;
  }

  const chargeText = `${Math.round(state.illumination)}%`;
  if (lastUiSnapshot.charge !== chargeText) {
    ui.chargeVal.textContent = chargeText;
    lastUiSnapshot.charge = chargeText;
  }

  if (ui.timeVal) {
    const timeText = formatCompletionDuration(state.elapsedTime);
    if (lastUiSnapshot.time !== timeText) {
      ui.timeVal.textContent = timeText;
      lastUiSnapshot.time = timeText;
    }
  }
  if (ui.paceVal) {
    const projected = getCurrentProjectedStars(state.level, state.elapsedTime);
    const paceText = "★".repeat(projected) + "☆".repeat(3 - projected);
    const paceColor = projected === 3 ? "#ffd166" : projected === 2 ? "#67e8f9" : "#9fb7d3";
    if (lastUiSnapshot.pace !== paceText) {
      ui.paceVal.textContent = paceText;
      lastUiSnapshot.pace = paceText;
    }
    if (lastUiSnapshot.paceColor !== paceColor) {
      ui.paceVal.style.color = paceColor;
      lastUiSnapshot.paceColor = paceColor;
    }
  }
  ui.mirrorsVal.textContent = "1 / 1";
}

function toggleRunState() {
  // Keep gameplay paused on menu, completion, or loss
  if (state.mode === "menu" || state.levelCompleted || state.hasLost) return;
  state.isRunning = !state.isRunning;
  state.mode = state.isRunning ? "playing" : "paused";
  if (!state.isRunning) {
    clearAllInputs();
  }
  syncUI();
  if (!state.isRunning && ui.resumeBtn) {
    ui.resumeBtn.focus();
  }
}

function toggleMirrorInteraction() {
  if (!state.isRunning || state.levelCompleted || state.hasLost) return;

  // Refresh proximity synchronously so E never misses on boundary frames
  updateMirrorProximity();

  if (state.mirror.isInteracting) {
    state.mirror.isInteracting = false;
    state.keys.left = false;
    state.keys.right = false;
    state.player.interactBufferTimer = 0;
    playSfx("disengage");
  } else if (state.mirror.isPlayerNear) {
    state.mirror.isInteracting = true;
    state.mirror.activationPulse = 1;
    spawnSparkBurst(state.mirror.x, state.mirror.y, "#00f0ff", 10, 95);
    playSfx("engage");
    state.player.interactBufferTimer = 0;
  } else {
    state.player.interactBufferTimer = CONFIG.PLAYER.interactBufferWindow;
  }
  syncUI();
}

function resetPlayerState() {
  state.player.x = CONFIG.PLAYER.startX;
  state.player.y = CONFIG.PLAYER.startY;
  state.player.vx = 0;
  state.player.vy = 0;
  state.player.facingX = 0;
  state.player.facingY = -1;
  state.player.strideTime = 0;
  state.player.trailTimer = 0;
  state.player.trails = [];
  state.player.interactBufferTimer = 0;
}

function resetShadowState(enabled) {
  state.shadow.enabled = Boolean(enabled);
  state.shadow.isActive = false;
  state.shadow.x = CONFIG.PLAYER.startX;
  state.shadow.y = CONFIG.PLAYER.startY;
  state.shadow.facingX = 0;
  state.shadow.facingY = -1;
  state.shadow.strideTime = 0;
  state.shadow.trailTimer = 0;
  state.shadow.trail = [];
  state.shadow.history = state.shadow.enabled
    ? [{ time: 0, x: CONFIG.PLAYER.startX, y: CONFIG.PLAYER.startY, facingX: 0, facingY: -1 }]
    : [];
}

function startLevel(levelNumber) {
  stopFinalVictoryMusic();

  state.level = LEVELS[levelNumber] ? levelNumber : 1;
  state.mode = "playing";
  state.isRunning = true;
  state.elapsedTime = 0;
  state.mirror.angle = CONFIG.MIRROR.startAngle;
  state.mirror.isInteracting = false;
  state.mirror.isAtLimit = false;
  state.mirror.activationPulse = 0;
  state.collector.x = CONFIG.COLLECTOR.startX;
  state.collector.direction = 1;
  state.collector.isIlluminated = false;
  state.collector.hitPoint = null;
  state.beam.endX = CONFIG.MIRROR.x;
  state.beam.endY = CONFIG.MIRROR.y;
  state.beam.railCrossX = CONFIG.MIRROR.x;
  state.beam.aimDelta = Infinity;
  state.illumination = 0;
  state.isCharged = false;
  state.levelCompleted = false;
  state.levelStars[state.level] = 0;
  state.hasLost = false;
  state.loseReason = null;
  state.vents = createLevelVents(state.level);
  state.embers = createEmbers(CONFIG.EMBER_COUNT);
  state.sparks = [];
  state.effects.shakeTrauma = 0;
  state.effects.flashAlpha = 0;
  state.effects.fadeAlpha = 0.85;

  resetPlayerState();
  resetShadowState((LEVELS[state.level] || LEVELS[1]).shadowEnabled);

  clearAllInputs();
  if (ui.menuOverlay) ui.menuOverlay.hidden = true;
  ui.completionOverlay.hidden = true;
  ui.loseOverlay.hidden = true;
  ui.completionStarEls.forEach((starEl) => starEl.classList.remove("is-earned"));

  updateVents(0);
  updateMirrorProximity();
  updateBeamAndHit();
  syncUI();
}

function showMainMenu() {
  stopFinalVictoryMusic();
  state.mode = "menu";
  state.isRunning = false;
  state.elapsedTime = 0;
  state.illumination = 0;
  state.isCharged = false;
  state.levelCompleted = false;
  state.hasLost = false;
  state.mirror.isInteracting = false;
  state.collector.isIlluminated = false;
  clearAllInputs();
  if (ui.pauseOverlay) ui.pauseOverlay.hidden = true;
  if (ui.completionOverlay) ui.completionOverlay.hidden = true;
  if (ui.loseOverlay) ui.loseOverlay.hidden = true;
  if (ui.menuOverlay) {
    ui.menuOverlay.hidden = false;
    if (ui.playC1Btn) ui.playC1Btn.focus();
  }
  syncUI();
}

function resetGame() {
  if (state.mode === "menu") return;
  startLevel(state.level);
}

function isActionKey(event, action) {
  const codes = INPUT_BINDINGS[action];
  if (!codes) return false;
  if (codes.includes(event.code)) return true;
  if (event.key && event.key.length === 1) {
    const keyUpper = `Key${event.key.toUpperCase()}`;
    return codes.includes(keyUpper);
  }
  return false;
}

function handleKeyChange(event, isPressed) {
  if (state.levelCompleted || state.hasLost) return;

  if (event.key === "Shift" || event.code === "ShiftLeft" || event.code === "ShiftRight") {
    state.keys.precision = isPressed;
  }

  // A / D control heliostat mirror rotation (active only while interacting near mount)
  if (isActionKey(event, "rotateLeft")) {
    state.keys.left = isPressed;
  } else if (isActionKey(event, "rotateRight")) {
    state.keys.right = isPressed;
  }

  // Arrow keys control 2D player movement
  if (isActionKey(event, "moveUp")) {
    event.preventDefault();
    state.playerKeys.up = isPressed;
  } else if (isActionKey(event, "moveDown")) {
    event.preventDefault();
    state.playerKeys.down = isPressed;
  } else if (isActionKey(event, "moveLeft")) {
    event.preventDefault();
    state.playerKeys.left = isPressed;
  } else if (isActionKey(event, "moveRight")) {
    event.preventDefault();
    state.playerKeys.right = isPressed;
  }
}

function bindEvents() {
  window.addEventListener("resize", resizeCanvas);

  // Clicking the canvas focuses the game and toggles mirror interaction if clicking the mount
  canvas.addEventListener("pointerdown", (event) => {
    unlockVictoryAudio();
    canvas.focus();

    if (!state.isRunning || state.levelCompleted || state.hasLost) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const canvasX = ((event.clientX - rect.left) / rect.width) * CONFIG.WIDTH;
    const canvasY = ((event.clientY - rect.top) / rect.height) * CONFIG.HEIGHT;
    const distToMount = Math.hypot(canvasX - state.mirror.x, canvasY - (state.mirror.y + 10));
    if (distToMount <= 86 && (state.mirror.isPlayerNear || state.mirror.isInteracting)) {
      toggleMirrorInteraction();
    }
  });

  if (ui.playC1Btn) {
    ui.playC1Btn.addEventListener("click", (event) => {
      unlockVictoryAudio();
      startLevel(1);
      event.currentTarget.blur();
      canvas.focus();
    });
  }

  if (ui.playC2Btn) {
    ui.playC2Btn.addEventListener("click", (event) => {
      unlockVictoryAudio();
      startLevel(2);
      event.currentTarget.blur();
      canvas.focus();
    });
  }

  if (ui.resumeBtn) {
    ui.resumeBtn.addEventListener("click", (event) => {
      unlockVictoryAudio();
      toggleRunState();
      event.currentTarget.blur();
      canvas.focus();
    });
  }

  if (ui.pauseRestartBtn) {
    ui.pauseRestartBtn.addEventListener("click", (event) => {
      unlockVictoryAudio();
      resetGame();
      event.currentTarget.blur();
      canvas.focus();
    });
  }

  if (ui.pauseMenuBtn) {
    ui.pauseMenuBtn.addEventListener("click", () => showMainMenu());
  }
  if (ui.victoryMenuBtn) {
    ui.victoryMenuBtn.addEventListener("click", () => showMainMenu());
  }
  if (ui.loseMenuBtn) {
    ui.loseMenuBtn.addEventListener("click", () => showMainMenu());
  }

  if (ui.muteBtn) {
    ui.muteBtn.addEventListener("click", (event) => {
      toggleAudioMute();
      event.currentTarget.blur();
    });
  }

  ui.toggleBtn.addEventListener("click", (event) => {
    unlockVictoryAudio();
    toggleRunState();
    event.currentTarget.blur();
  });

  ui.resetBtn.addEventListener("click", (event) => {
    unlockVictoryAudio();
    resetGame();
    event.currentTarget.blur();
  });

  ui.nextLevelBtn.addEventListener("click", (event) => {
    unlockVictoryAudio();
    handleCompletionAction();
    event.currentTarget.blur();
  });

  ui.restartLevelBtn.addEventListener("click", (event) => {
    unlockVictoryAudio();
    startLevel(state.level);
    event.currentTarget.blur();
  });

  document.addEventListener("keydown", (event) => {
    unlockVictoryAudio();
    handleKeyChange(event, true);

    if (isActionKey(event, "interact")) {
      event.preventDefault();
      if (!event.repeat) {
        toggleMirrorInteraction();
      }
    } else if (isActionKey(event, "pause")) {
      event.preventDefault();
      if (!event.repeat) {
        toggleRunState();
      }
    } else if (isActionKey(event, "reset")) {
      if (!event.repeat) {
        resetGame();
      }
    } else if (isActionKey(event, "mute")) {
      if (!event.repeat) {
        toggleAudioMute();
      }
    }
  });

  document.addEventListener("keyup", (event) => {
    handleKeyChange(event, false);
  });

  // Clear held keys if the window loses focus so neither mirror nor player gets stuck
  window.addEventListener("blur", clearAllInputs);
}

// ============================================================================
// 8B. FINAL VICTORY AUDIO (WEB AUDIO API — LEVEL 2 COMPLETION ONLY)
// ============================================================================

const MUTE_STORAGE_KEY = "magma_heliostat_muted";

const VICTORY_MUSIC = {
  masterVolume: 0.24,
  durationSeconds: 7.8,
};

const victoryAudio = {
  ctx: null,
  isMuted: false,
  isPlaying: false,
  hasPlayed: false,
  pendingStart: false,
  playCount: 0,
  songBus: null,
  activeSources: [],
  endTimerId: null,
};

function loadMutePreference() {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch (_) {
    return false;
  }
}

function syncMuteButton() {
  if (!ui.muteBtn) return;
  ui.muteBtn.textContent = victoryAudio.isMuted ? "Sound: Muted" : "Sound: On";
  ui.muteBtn.setAttribute("aria-pressed", String(victoryAudio.isMuted));
}

function toggleAudioMute() {
  victoryAudio.isMuted = !victoryAudio.isMuted;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(MUTE_STORAGE_KEY, victoryAudio.isMuted ? "1" : "0");
    }
  } catch (_) {}

  if (victoryAudio.isMuted) {
    stopFinalVictoryMusic();
  } else {
    unlockVictoryAudio();
    playSfx("ui");
  }
  syncMuteButton();
}

function playSfx(type) {
  if (victoryAudio.isMuted || !hasDocument) return;
  const audioCtx = ensureVictoryAudioContext();
  if (!audioCtx || audioCtx.state !== "running") return;

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);

  if (type === "engage") {
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.11);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.start(now);
    osc.stop(now + 0.15);
  } else if (type === "disengage") {
    osc.type = "triangle";
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.1);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.start(now);
    osc.stop(now + 0.13);
  } else if (type === "lock") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(1110, now + 0.14);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.start(now);
    osc.stop(now + 0.19);
  } else if (type === "lose") {
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.34);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    osc.start(now);
    osc.stop(now + 0.4);
  } else {
    osc.type = "sine";
    osc.frequency.setValueAtTime(620, now);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}

function syncVictoryAudioAttributes(status) {
  if (!ui.completionOverlay) return;
  ui.completionOverlay.dataset.victoryAudio = status;
  ui.completionOverlay.dataset.victoryAudioPlays = String(victoryAudio.playCount);
  if (status === "idle") {
    ui.completionOverlay.dataset.victoryTrack = "none";
  }
}

function getAudioContextConstructor() {
  return window.AudioContext || window.webkitAudioContext || null;
}

function ensureVictoryAudioContext() {
  if (victoryAudio.ctx) return victoryAudio.ctx;

  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return null;

  try {
    victoryAudio.ctx = new AudioCtx();
    return victoryAudio.ctx;
  } catch (_) {
    return null;
  }
}

function unlockVictoryAudio() {
  const audioCtx = ensureVictoryAudioContext();
  if (!audioCtx || audioCtx.state !== "suspended") return;

  try {
    const promise = audioCtx.resume();
    if (promise && typeof promise.catch === "function") {
      promise.catch(() => {});
    }
  } catch (_) {}
}

function cleanupVictoryNodes() {
  if (victoryAudio.endTimerId !== null) {
    clearTimeout(victoryAudio.endTimerId);
    victoryAudio.endTimerId = null;
  }

  for (const node of victoryAudio.activeSources) {
    try {
      node.stop();
    } catch (_) {}
    try {
      node.disconnect();
    } catch (_) {}
  }
  victoryAudio.activeSources = [];

  if (victoryAudio.songBus) {
    try {
      victoryAudio.songBus.disconnect();
    } catch (_) {}
    victoryAudio.songBus = null;
  }
}

function stopFinalVictoryMusic() {
  victoryAudio.pendingStart = false;
  victoryAudio.isPlaying = false;
  victoryAudio.hasPlayed = false;

  const audioCtx = victoryAudio.ctx;
  if (audioCtx && victoryAudio.songBus) {
    try {
      const now = audioCtx.currentTime;
      victoryAudio.songBus.gain.cancelScheduledValues(now);
      victoryAudio.songBus.gain.setValueAtTime(
        Math.max(0.0001, victoryAudio.songBus.gain.value),
        now
      );
      victoryAudio.songBus.gain.linearRampToValueAtTime(0.0001, now + 0.03);
    } catch (_) {}
  }

  cleanupVictoryNodes();
  syncVictoryAudioAttributes("idle");
}

function scheduleSynthVoice(audioCtx, dest, opts) {
  const {
    freq,
    startTime,
    duration,
    type = "triangle",
    peakGain = 0.14,
    attack = 0.02,
    release = 0.35,
    detune = 0,
    filterFreq = 0,
    filterEndFreq = 0,
    endFreq = 0,
  } = opts;

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);
  if (endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + Math.min(duration, 0.28));
  }
  if (detune !== 0) {
    osc.detune.setValueAtTime(detune, startTime);
  }

  const attackEnd = startTime + Math.min(attack, duration * 0.45);
  const releaseStart = Math.max(attackEnd, startTime + duration - release);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, attackEnd);
  gain.gain.setValueAtTime(peakGain, releaseStart);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  if (filterFreq > 0) {
    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.setValueAtTime(1.2, startTime);
    filter.frequency.setValueAtTime(filterFreq, startTime);
    if (filterEndFreq > 0) {
      filter.frequency.exponentialRampToValueAtTime(filterEndFreq, attackEnd + 0.18);
    }
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(dest);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.04);
  victoryAudio.activeSources.push(osc);
}

function createVictoryMixBus(audioCtx, now, opts) {
  const {
    masterVolume,
    durationSeconds,
    fadeOutDuration,
    compressorThreshold,
    compressorRatio,
    delayTime,
    delayFeedbackGain,
    delayWetGain,
    delayCutoff,
  } = opts;

  const songBus = audioCtx.createGain();
  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(compressorThreshold, now);
  compressor.knee.setValueAtTime(12, now);
  compressor.ratio.setValueAtTime(compressorRatio, now);
  compressor.attack.setValueAtTime(0.005, now);
  compressor.release.setValueAtTime(0.22, now);

  songBus.gain.setValueAtTime(masterVolume, now);
  songBus.gain.setValueAtTime(masterVolume, now + durationSeconds - fadeOutDuration);
  songBus.gain.linearRampToValueAtTime(0.0001, now + durationSeconds);

  songBus.connect(compressor);
  compressor.connect(audioCtx.destination);
  victoryAudio.songBus = songBus;

  const delay = audioCtx.createDelay(1.0);
  const delayFeedback = audioCtx.createGain();
  const delayWet = audioCtx.createGain();
  const delayFilter = audioCtx.createBiquadFilter();
  delay.delayTime.setValueAtTime(delayTime, now);
  delayFeedback.gain.setValueAtTime(delayFeedbackGain, now);
  delayWet.gain.setValueAtTime(delayWetGain, now);
  delayFilter.type = "lowpass";
  delayFilter.frequency.setValueAtTime(delayCutoff, now);

  delay.connect(delayFilter);
  delayFilter.connect(delayFeedback);
  delayFeedback.connect(delay);
  delayFilter.connect(delayWet);
  delayWet.connect(songBus);

  const leadBus = audioCtx.createGain();
  leadBus.gain.setValueAtTime(1.0, now);
  leadBus.connect(songBus);
  leadBus.connect(delay);

  return { songBus, leadBus };
}

function scheduleVictoryTrack(audioCtx) {
  if (victoryAudio.hasPlayed || victoryAudio.isPlaying) return;

  cleanupVictoryNodes();
  victoryAudio.hasPlayed = true;
  victoryAudio.isPlaying = true;
  victoryAudio.pendingStart = false;
  victoryAudio.playCount += 1;
  syncVictoryAudioAttributes("playing");

  const now = audioCtx.currentTime + 0.03;
  const totalDur = VICTORY_MUSIC.durationSeconds;
  const { songBus, leadBus } = createVictoryMixBus(audioCtx, now, {
    masterVolume: VICTORY_MUSIC.masterVolume,
    durationSeconds: totalDur,
    fadeOutDuration: 0.9,
    compressorThreshold: -14,
    compressorRatio: 4,
    delayTime: 0.22,
    delayFeedbackGain: 0.24,
    delayWetGain: 0.32,
    delayCutoff: 3000,
  });

  // 1. Orchestral-style brass & timpani cadence accents (D major cosmic progression)
  const brassSwells = [
    { t: 0.0, dur: 0.58, freqs: [146.83, 220.0] },                 // D3 + A3
    { t: 0.54, dur: 0.52, freqs: [185.0, 220.0] },                 // F#3 + A3
    { t: 1.0, dur: 0.64, freqs: [196.0, 246.94] },                 // G3 + B3
    { t: 1.6, dur: 0.82, freqs: [220.0, 329.63] },                 // A3 + E4
    { t: 2.38, dur: 3.15, freqs: [146.83, 220.0, 293.66, 369.99] }, // D3 + A3 + D4 + F#4 fanfare chord
    { t: 5.15, dur: 2.35, freqs: [146.83, 220.0, 293.66] },        // Final warm D resolve
  ];
  for (const chord of brassSwells) {
    for (const f of chord.freqs) {
      scheduleSynthVoice(audioCtx, songBus, {
        freq: f,
        startTime: now + chord.t,
        duration: chord.dur,
        type: "sawtooth",
        peakGain: 0.068,
        attack: Math.min(0.14, chord.dur * 0.25),
        release: Math.min(0.95, chord.dur * 0.45),
        detune: -6,
        filterFreq: 380,
        filterEndFreq: 1650,
      });
      scheduleSynthVoice(audioCtx, songBus, {
        freq: f,
        startTime: now + chord.t,
        duration: chord.dur,
        type: "sawtooth",
        peakGain: 0.058,
        attack: Math.min(0.14, chord.dur * 0.25),
        release: Math.min(0.95, chord.dur * 0.45),
        detune: 6,
        filterFreq: 420,
        filterEndFreq: 1850,
      });
    }
  }

  // Orchestral timpani / deep sub-bass accents
  const impacts = [
    { t: 0.0, dur: 0.65, fStart: 112, fEnd: 55, gain: 0.26 },
    { t: 1.6, dur: 0.6, fStart: 122, fEnd: 55, gain: 0.24 },
    { t: 2.38, dur: 1.25, fStart: 146.83, fEnd: 73.42, gain: 0.34 },
    { t: 5.1, dur: 1.4, fStart: 110.0, fEnd: 73.42, gain: 0.26 },
  ];
  for (const imp of impacts) {
    scheduleSynthVoice(audioCtx, songBus, {
      freq: imp.fStart,
      endFreq: imp.fEnd,
      startTime: now + imp.t,
      duration: imp.dur,
      type: "sine",
      peakGain: imp.gain,
      attack: 0.008,
      release: imp.dur * 0.72,
    });
  }

  // 2. Futuristic sci-fi shimmer pad (lush sustained upper voicings)
  const pads = [
    { t: 0.0, dur: 2.35, freqs: [440.0, 587.33, 739.99] },         // A4, D5, F#5
    { t: 2.38, dur: 4.95, freqs: [440.0, 587.33, 659.25, 739.99] }, // Dmaj9 shimmer
  ];
  for (const pad of pads) {
    for (const f of pad.freqs) {
      scheduleSynthVoice(audioCtx, songBus, {
        freq: f,
        startTime: now + pad.t,
        duration: pad.dur,
        type: "triangle",
        peakGain: 0.062,
        attack: 0.28,
        release: Math.min(2.1, pad.dur * 0.45),
        detune: -5,
        filterFreq: 2200,
      });
      scheduleSynthVoice(audioCtx, songBus, {
        freq: f,
        startTime: now + pad.t,
        duration: pad.dur,
        type: "sine",
        peakGain: 0.052,
        attack: 0.32,
        release: Math.min(2.1, pad.dur * 0.45),
        detune: 5,
      });
    }
  }

  // 3. Crystalline electronic arpeggio + uplifting victory melody
  const melody = [
    // Rising arpeggio intro (0.0s - 2.3s)
    { t: 0.0, dur: 0.34, f: 587.33, gain: 0.14 },   // D5
    { t: 0.18, dur: 0.34, f: 739.99, gain: 0.14 },  // F#5
    { t: 0.36, dur: 0.38, f: 880.0, gain: 0.15 },   // A5
    { t: 0.56, dur: 0.44, f: 1174.66, gain: 0.16 }, // D6
    { t: 1.0, dur: 0.34, f: 783.99, gain: 0.14 },   // G5
    { t: 1.18, dur: 0.34, f: 987.77, gain: 0.15 },  // B5
    { t: 1.38, dur: 0.42, f: 1174.66, gain: 0.16 }, // D6
    { t: 1.62, dur: 0.34, f: 880.0, gain: 0.15 },   // A5
    { t: 1.82, dur: 0.36, f: 1108.73, gain: 0.16 }, // C#6
    { t: 2.04, dur: 0.42, f: 1318.51, gain: 0.17 }, // E6
    // Triumphant main theme (2.38s - 7.2s)
    { t: 2.38, dur: 0.48, f: 1174.66, gain: 0.2 },  // D6
    { t: 2.78, dur: 0.44, f: 1318.51, gain: 0.2 },  // E6
    { t: 3.16, dur: 0.52, f: 1479.98, gain: 0.21 }, // F#6
    { t: 3.6, dur: 0.85, f: 1760.0, gain: 0.22 },   // A6 climax
    { t: 4.25, dur: 0.48, f: 1479.98, gain: 0.18 }, // F#6
    { t: 4.66, dur: 0.48, f: 1318.51, gain: 0.18 }, // E6
    { t: 5.1, dur: 2.15, f: 1174.66, gain: 0.21 },  // D6 smooth final resolution
    // Final cosmic chime accents
    { t: 5.45, dur: 1.45, f: 1760.0, gain: 0.085 }, // A6 bell shimmer
    { t: 5.75, dur: 1.55, f: 2349.32, gain: 0.07 }, // D7 cosmic sparkle
  ];
  for (const note of melody) {
    scheduleSynthVoice(audioCtx, leadBus, {
      freq: note.f,
      startTime: now + note.t,
      duration: note.dur,
      type: "triangle",
      peakGain: note.gain,
      attack: 0.014,
      release: Math.min(1.5, note.dur * 0.72),
    });
    scheduleSynthVoice(audioCtx, leadBus, {
      freq: note.f * 2,
      startTime: now + note.t,
      duration: note.dur * 0.78,
      type: "sine",
      peakGain: note.gain * 0.22,
      attack: 0.01,
      release: Math.min(0.9, note.dur * 0.65),
    });
  }

  victoryAudio.endTimerId = setTimeout(() => {
    victoryAudio.isPlaying = false;
    cleanupVictoryNodes();
    syncVictoryAudioAttributes("completed");
  }, Math.round((totalDur + 0.15) * 1000));
}

function playFinalVictoryMusic() {
  if (victoryAudio.isMuted || victoryAudio.hasPlayed || victoryAudio.isPlaying || victoryAudio.pendingStart) return;

  const audioCtx = ensureVictoryAudioContext();
  if (!audioCtx) return;

  if (audioCtx.state === "running") {
    scheduleVictoryTrack(audioCtx);
    return;
  }

  if (audioCtx.state === "suspended") {
    victoryAudio.pendingStart = true;
    try {
      const resumePromise = audioCtx.resume();
      if (resumePromise && typeof resumePromise.then === "function") {
        resumePromise
          .then(() => {
            if (
              victoryAudio.pendingStart &&
              state.levelCompleted &&
              state.level === 2 &&
              !state.hasLost
            ) {
              scheduleVictoryTrack(audioCtx);
            } else {
              victoryAudio.pendingStart = false;
            }
          })
          .catch(() => {
            victoryAudio.pendingStart = false;
          });
      }
    } catch (_) {
      victoryAudio.pendingStart = false;
    }
  }
}

// ============================================================================
// 8C. LEVEL 1 VICTORY AUDIO (CHAMBER 01 STABILIZED — 6.0s FUTURISTIC THEME)
// ============================================================================

const CHAMBER1_MUSIC = {
  masterVolume: 0.22,
  durationSeconds: 6.0,
};

function scheduleChamber1VictoryTrack(audioCtx) {
  if (victoryAudio.hasPlayed || victoryAudio.isPlaying) return;

  cleanupVictoryNodes();
  victoryAudio.hasPlayed = true;
  victoryAudio.isPlaying = true;
  victoryAudio.pendingStart = false;
  victoryAudio.playCount += 1;
  syncVictoryAudioAttributes("playing");

  const now = audioCtx.currentTime + 0.03;
  const totalDur = CHAMBER1_MUSIC.durationSeconds;
  const { songBus, leadBus } = createVictoryMixBus(audioCtx, now, {
    masterVolume: CHAMBER1_MUSIC.masterVolume,
    durationSeconds: totalDur,
    fadeOutDuration: 0.85,
    compressorThreshold: -15,
    compressorRatio: 3.5,
    delayTime: 0.19,
    delayFeedbackGain: 0.2,
    delayWetGain: 0.28,
    delayCutoff: 3400,
  });

  // 1. Warm futuristic sub-bass & soft horn support (A major -> Dmaj7 -> Esus4 -> A)
  const bassNotes = [
    { t: 0.0, dur: 1.15, f: 110.0 },  // A2
    { t: 1.15, dur: 1.05, f: 146.83 }, // D3
    { t: 2.2, dur: 1.05, f: 164.81 },  // E3
    { t: 3.25, dur: 2.45, f: 110.0 },  // A2 smooth resolve
  ];
  for (const b of bassNotes) {
    scheduleSynthVoice(audioCtx, songBus, {
      freq: b.f,
      startTime: now + b.t,
      duration: b.dur,
      type: "triangle",
      peakGain: 0.22,
      attack: 0.04,
      release: Math.min(0.9, b.dur * 0.45),
      filterFreq: 480,
    });
  }

  // 2. Ethereal solar-optics pad chords (Aadd9 progression)
  const pads = [
    { t: 0.0, dur: 2.2, freqs: [440.0, 554.37, 659.25] },          // A4, C#5, E5
    { t: 2.2, dur: 1.15, freqs: [493.88, 659.25, 739.99] },        // B4, E5, F#5
    { t: 3.25, dur: 2.5, freqs: [440.0, 554.37, 659.25, 987.77] }, // Aadd9 glow
  ];
  for (const pad of pads) {
    for (const f of pad.freqs) {
      scheduleSynthVoice(audioCtx, songBus, {
        freq: f,
        startTime: now + pad.t,
        duration: pad.dur,
        type: "triangle",
        peakGain: 0.052,
        attack: 0.24,
        release: Math.min(1.3, pad.dur * 0.48),
        detune: -5,
        filterFreq: 2100,
      });
      scheduleSynthVoice(audioCtx, songBus, {
        freq: f,
        startTime: now + pad.t,
        duration: pad.dur,
        type: "sine",
        peakGain: 0.046,
        attack: 0.28,
        release: Math.min(1.3, pad.dur * 0.48),
        detune: 5,
      });
    }
  }

  // 3. Bright rising electronic arpeggio & Chamber 01 stabilized motif
  const melody = [
    { t: 0.0, dur: 0.3, f: 440.0, gain: 0.13 },    // A4
    { t: 0.18, dur: 0.3, f: 554.37, gain: 0.13 },  // C#5
    { t: 0.36, dur: 0.32, f: 659.25, gain: 0.14 }, // E5
    { t: 0.56, dur: 0.42, f: 880.0, gain: 0.15 },  // A5
    { t: 1.15, dur: 0.34, f: 739.99, gain: 0.15 }, // F#5
    { t: 1.42, dur: 0.34, f: 880.0, gain: 0.16 },  // A5
    { t: 1.72, dur: 0.42, f: 1108.73, gain: 0.17 },// C#6
    { t: 2.2, dur: 0.36, f: 987.77, gain: 0.16 },  // B5
    { t: 2.52, dur: 0.36, f: 1108.73, gain: 0.17 },// C#6
    { t: 2.86, dur: 0.4, f: 1318.51, gain: 0.18 }, // E6
    { t: 3.25, dur: 1.95, f: 1760.0, gain: 0.18 }, // A6 luminous peak & resolve
    { t: 3.85, dur: 1.45, f: 1318.51, gain: 0.09 },// E6 gentle shimmer
    { t: 4.15, dur: 1.5, f: 2217.46, gain: 0.065 },// C#7 cosmic sparkle
  ];
  for (const note of melody) {
    scheduleSynthVoice(audioCtx, leadBus, {
      freq: note.f,
      startTime: now + note.t,
      duration: note.dur,
      type: "triangle",
      peakGain: note.gain,
      attack: 0.012,
      release: Math.min(1.25, note.dur * 0.72),
    });
    scheduleSynthVoice(audioCtx, leadBus, {
      freq: note.f * 2,
      startTime: now + note.t,
      duration: note.dur * 0.75,
      type: "sine",
      peakGain: note.gain * 0.2,
      attack: 0.01,
      release: Math.min(0.85, note.dur * 0.65),
    });
  }

  victoryAudio.endTimerId = setTimeout(() => {
    victoryAudio.isPlaying = false;
    cleanupVictoryNodes();
    syncVictoryAudioAttributes("completed");
  }, Math.round((totalDur + 0.15) * 1000));
}

function playChamber1VictoryMusic() {
  if (victoryAudio.isMuted || victoryAudio.hasPlayed || victoryAudio.isPlaying || victoryAudio.pendingStart) return;

  const audioCtx = ensureVictoryAudioContext();
  if (!audioCtx) return;

  if (audioCtx.state === "running") {
    scheduleChamber1VictoryTrack(audioCtx);
    return;
  }

  if (audioCtx.state === "suspended") {
    victoryAudio.pendingStart = true;
    try {
      const resumePromise = audioCtx.resume();
      if (resumePromise && typeof resumePromise.then === "function") {
        resumePromise
          .then(() => {
            if (
              victoryAudio.pendingStart &&
              state.levelCompleted &&
              state.level === 1 &&
              !state.hasLost
            ) {
              scheduleChamber1VictoryTrack(audioCtx);
            } else {
              victoryAudio.pendingStart = false;
            }
          })
          .catch(() => {
            victoryAudio.pendingStart = false;
          });
      }
    } catch (_) {
      victoryAudio.pendingStart = false;
    }
  }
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
  updateEffects(dt);

  render();
  requestAnimationFrame(gameLoop);
}

function init() {
  if (!hasDocument || !canvas || !ctx) {
    if (hasDocument) {
      console.error("Magma Heliostat: Required #game-canvas 2D context is unavailable.");
    }
    return;
  }
  victoryAudio.isMuted = loadMutePreference();
  syncMuteButton();
  bindEvents();
  resizeCanvas();
  startLevel(1);
  showMainMenu();
  requestAnimationFrame(gameLoop);
}

if (hasDocument) {
  init();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    CONFIG,
    LEVELS,
    STAR_THRESHOLDS,
    state,
    normalize,
    getReflectedDirection,
    intersectRayCircle,
    getCanvasExitDistance,
    updateBeamAndHit,
    updateVents,
    checkVentCollision,
    updateShadow,
    checkShadowCollision,
    getShadowProximityInfo,
    calculateLevelStars,
    getCurrentProjectedStars,
    formatCompletionDuration,
    createLevelVents,
    resetPlayerState,
    resetShadowState,
    updateMirrorRotation,
    updateCollector,
  };
}
