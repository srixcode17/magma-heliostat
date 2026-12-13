const test = require("node:test");
const assert = require("node:assert/strict");

const {
  CONFIG,
  LEVELS,
  STAR_THRESHOLDS,
  state,
  getReflectedDirection,
  updateShadow,
  checkShadowCollision,
  getShadowProximityInfo,
  resetPlayerState,
  resetShadowState,
} = require("../game.js");

test("default mirror startAngle does not passively hit collector track", () => {
  const dir = getReflectedDirection(CONFIG.MIRROR.startAngle);
  assert.ok(dir.y < 0);
  const t = (CONFIG.COLLECTOR.y - CONFIG.MIRROR.y) / dir.y;
  const railX = CONFIG.MIRROR.x + dir.x * t;
  assert.ok(
    railX < CONFIG.COLLECTOR.startX - CONFIG.COLLECTOR.radius,
    `Expected default beam (${railX}) to miss collector start (${CONFIG.COLLECTOR.startX})`
  );
});

test("level configurations and star thresholds are valid for all chambers", () => {
  for (const levelKey of Object.keys(LEVELS)) {
    const cfg = LEVELS[levelKey];
    assert.ok(cfg.chamberLabel, `Missing chamberLabel for level ${levelKey}`);
    assert.ok(cfg.collectorSpeed > 0);
    assert.ok(cfg.chargeRate > 0);
    assert.ok(STAR_THRESHOLDS[levelKey], `Missing STAR_THRESHOLDS for level ${levelKey}`);
  }
});

test("Chamber 02 basalt vents do not overlap player spawn", () => {
  for (const vent of LEVELS[2].vents) {
    const dist = Math.hypot(vent.x - CONFIG.PLAYER.startX, vent.y - CONFIG.PLAYER.startY);
    assert.ok(
      dist > CONFIG.VENT.hazardRadius + CONFIG.PLAYER.hitRadius + 20,
      `Vent at (${vent.x}, ${vent.y}) too close to player spawn`
    );
  }
});

test("3-second delayed shadow activates, interpolates, and respects materialization grace", () => {
  resetPlayerState();
  resetShadowState(true);
  state.elapsedTime = 0;

  // Before 3.0s, shadow is inactive
  state.elapsedTime = 1.5;
  state.player.x = 820;
  updateShadow(0.05);
  assert.equal(state.shadow.isActive, false);
  assert.equal(checkShadowCollision(), false);

  // At 3.1s (within 0.25s grace), shadow is active but hitbox is not yet lethal
  state.elapsedTime = 3.1;
  state.player.x = CONFIG.PLAYER.startX;
  updateShadow(0.05);
  assert.equal(state.shadow.isActive, true);
  assert.equal(checkShadowCollision(), false);

  // After grace period (3.4s), overlapping player triggers shadow collision
  state.elapsedTime = 3.4;
  state.player.x = state.shadow.x;
  state.player.y = state.shadow.y;
  assert.equal(checkShadowCollision(), true);
});

test("getShadowProximityInfo classifies safe, caution, approaching, and critical stages", () => {
  resetPlayerState();
  resetShadowState(true);
  state.shadow.isActive = true;
  state.player.x = 500;
  state.player.y = 500;

  state.shadow.x = 800;
  state.shadow.y = 500;
  assert.equal(getShadowProximityInfo().stage, "safe");

  state.shadow.x = 680;
  assert.equal(getShadowProximityInfo().stage, "caution");

  state.shadow.x = 610;
  assert.equal(getShadowProximityInfo().stage, "approaching");

  state.shadow.x = 550;
  assert.equal(getShadowProximityInfo().stage, "critical");
});
