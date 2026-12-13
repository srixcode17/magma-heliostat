const test = require("node:test");
const assert = require("node:assert/strict");

const {
  CONFIG,
  LEVELS,
  state,
  normalize,
  getReflectedDirection,
  intersectRayCircle,
  getCanvasExitDistance,
  updateBeamAndHit,
  updateVents,
  checkVentCollision,
  calculateLevelStars,
  formatCompletionDuration,
  createLevelVents,
  resetPlayerState,
  resetShadowState,
} = require("../game.js");

test("normalize returns unit vector and handles zero vector safely", () => {
  const v = normalize(3, 4);
  assert.ok(Math.abs(v.x - 0.6) < 1e-9);
  assert.ok(Math.abs(v.y - 0.8) < 1e-9);

  const zero = normalize(0, 0);
  assert.equal(zero.x, 0);
  assert.equal(zero.y, 0);
});

test("getReflectedDirection returns unit vector for mirror sweep bounds", () => {
  for (const angle of [CONFIG.MIRROR.minAngle, 0, CONFIG.MIRROR.startAngle, CONFIG.MIRROR.maxAngle]) {
    const dir = getReflectedDirection(angle);
    const len = Math.hypot(dir.x, dir.y);
    assert.ok(Math.abs(len - 1) < 1e-6, `Expected unit length, got ${len}`);
    assert.ok(dir.y < 0, "Reflected beam should travel upward into the chamber");
  }
});

test("intersectRayCircle detects direct hits and misses", () => {
  const hit = intersectRayCircle(0, 0, 1, 0, 100, 0, 20);
  assert.equal(hit, 80);

  const miss = intersectRayCircle(0, 0, 1, 0, 100, 50, 20);
  assert.equal(miss, null);

  const behind = intersectRayCircle(0, 0, -1, 0, 100, 0, 20);
  assert.equal(behind, null);
});

test("getCanvasExitDistance finds positive boundary distance", () => {
  const dist = getCanvasExitDistance(100, 100, 1, 0);
  assert.equal(dist, CONFIG.WIDTH - 100);
});

test("updateBeamAndHit marks collector illuminated when aligned", () => {
  state.mirror.angle = CONFIG.MIRROR.startAngle;
  const dir = getReflectedDirection(state.mirror.angle);
  const t = (CONFIG.COLLECTOR.y - state.mirror.y) / dir.y;
  state.collector.x = state.mirror.x + dir.x * t;
  state.collector.y = CONFIG.COLLECTOR.y;

  updateBeamAndHit();
  assert.equal(state.collector.isIlluminated, true);
  assert.ok(state.collector.hitPoint !== null);

  state.collector.x = CONFIG.COLLECTOR.startX;
  state.mirror.angle = CONFIG.MIRROR.minAngle;
  updateBeamAndHit();
  assert.equal(state.collector.isIlluminated, false);
});

test("basalt vents cycle through safe, warning, and active states", () => {
  state.vents = createLevelVents(2);
  assert.equal(state.vents.length, LEVELS[2].vents.length);

  state.vents[0].cycleTime = 0;
  updateVents(0);
  assert.equal(state.vents[0].isActive, false);
  assert.equal(state.vents[0].isWarning, false);

  state.vents[0].cycleTime = CONFIG.VENT.inactiveDuration - 0.2;
  updateVents(0);
  assert.equal(state.vents[0].isActive, false);
  assert.equal(state.vents[0].isWarning, true);

  state.vents[0].cycleTime = CONFIG.VENT.inactiveDuration + 0.1;
  updateVents(0);
  assert.equal(state.vents[0].isActive, true);

  resetPlayerState();
  state.player.x = state.vents[0].x;
  state.player.y = state.vents[0].y;
  assert.equal(checkVentCollision(), state.vents[0]);
});

test("calculateLevelStars awards 1 to 3 stars accurately", () => {
  assert.equal(calculateLevelStars(1, 10, 100), 3);
  assert.equal(calculateLevelStars(1, 20, 100), 2);
  assert.equal(calculateLevelStars(1, 35, 100), 1);
  assert.equal(calculateLevelStars(1, 10, 99), 0);
});

test("formatCompletionDuration formats seconds and minutes", () => {
  assert.equal(formatCompletionDuration(12.34), "12.3s");
  assert.equal(formatCompletionDuration(65.2), "1m 05.2s");
});

test("resetShadowState initializes history only when enabled", () => {
  resetShadowState(false);
  assert.equal(state.shadow.enabled, false);
  assert.equal(state.shadow.history.length, 0);

  resetShadowState(true);
  assert.equal(state.shadow.enabled, true);
  assert.equal(state.shadow.history.length, 1);
});
