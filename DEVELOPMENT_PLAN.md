# Magma Heliostat — Development Plan & Technical Audit

## 1. Project Overview
**Magma Heliostat (Sector G-0701)** is a single-screen 2D browser puzzle-action game built with vanilla HTML5 Canvas, CSS3, and JavaScript (no external runtime dependencies). The player controls an explorer in a geothermal-solar research facility, navigating volcanic chambers to operate a heliostat mirror and align a reflected solar beam onto a moving solar collector until it reaches 100% illumination.

---

## 2. Existing Features (Baseline Audit)
- **Logical Stage & Responsive Layout**: Fixed `1280x720` logical coordinate system scaled cleanly to fit 16:9 laptop and desktop viewports with high-DPI (`devicePixelRatio`, capped at `2`) support.
- **Top HUD & Bottom Status Bar**:
  - Top HUD displays Chamber (`01` / `02`), Core Charge (`0%–100%`), Mirrors (`1 / 1`), Pause/Start button, and Reset button.
  - Bottom status bar shows contextual action prompts and keyboard control hints (`Arrows`, `E`, `A/D`, `Space`, `R`).
- **2D Explorer Movement**:
  - Smooth velocity-interpolated movement (`ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`) with diagonal normalization, boundary clamping, animated stride/lean, and cyan energy particle trails.
- **Heliostat Mirror & Solar Optics**:
  - Proximity detection around the heliostat mount (`E` to enter/exit interaction, auto-disengage outside `disengageRadius`).
  - Mirror rotation via `A` / `D` within `[-0.26, +0.54]` radians (`~ -15°` to `+31°`).
  - Real-time 2D ray reflection (`R = I - 2(I·N)N`) from the solar aperture (`SUN_POS`) off the mirror surface normal, with ray-circle intersection against the moving collector.
- **Moving Solar Collector & Scoring**:
  - Collector oscillates horizontally along a maglev track (`x: 560..1100, y: 215`).
  - Illumination charges from `0%` to `100%` while struck by the reflected beam.
  - Independent 1–3 star rating per chamber based on completion time and average charge rate (`STAR_THRESHOLDS`).
- **Two Chambers (Levels)**:
  - **Chamber 01**: Introduces mirror alignment onto the moving collector (`collectorSpeed: 115`, `chargeRate: 24`).
  - **Chamber 02**: Faster collector (`125`) and faster charge (`45`), plus two hazards:
    1. **Cycling Basalt Vents** (5 staggered vents cycling through `SAFE`, `ERUPTING...` telegraph, and `ACTIVE VENT` lethal states).
    2. **3.0s Delayed Shadow Echo** (tracks player position history and spawns a lethal purple-neon shadow after 3.0 seconds, with proximity warning aura, directional chevron, and HUD alert strip).
- **Overlays & Web Audio Victory Music**:
  - Chamber 01 stabilized modal, Chamber 02 Mission Completed modal with stats grid, and Defeat modal (differentiating basalt vent vs. delayed shadow).
  - Synthesized Web Audio API victory themes for Chamber 01 (6.0s) and Chamber 02 (7.8s).

---

## 3. Existing Architecture
- `index.html` (179 lines): Semantic shell with `.hud-bar`, `.stage-area` (`#game-canvas`, `#level-complete-overlay`, `#lose-overlay`), and `.status-bar`.
- `style.css` (1,165 lines): Cyberpunk volcanic CSS variables, single-screen grid (`100dvh`), responsive 16:9 `.canvas-frame`, modal cards, star animations, and victory/danger themes.
- `game.js` (3,161 lines): Monolithic IIFE-free script organized into 9 sections:
  1. `CONFIG`, `LEVELS`, `STAR_THRESHOLDS`
  2. DOM references & 2D canvas context
  3. Mutable `state` object & entity factories (`createEmbers`, `createLevelVents`)
  4. `resizeCanvas()`
  5. Optics & geometry helpers (`normalize`, `getReflectedDirection`, `intersectRayCircle`, `getCanvasExitDistance`, `updateBeamAndHit`)
  6. `update(dt)` loop (`updatePlayer`, `updateMirrorProximity`, `updateVents`, `updateShadow`, collector movement, charging, embers)
  7. `render()` pipeline (background, grid, volcanic silhouette, vents, track, beams, sun, mount, collector, shadow, player, embers, HUD progress)
  8. UI & input controls (`syncUI`, `bindEvents`, modals) + 8B/8C Web Audio victory music
  9. `gameLoop()` & `init()`

---

## 4. Identified Problems & Gaps
1. **Code Organization & Maintainability**:
   - `game.js` is 3,161 lines in a single file with scattered magic numbers (e.g., shadow proximity thresholds `220/140/80`, player trail constants, HUD layout coordinates).
   - `CONFIG.COLORS` contains unused legacy palette keys while `drawBackground()` hardcodes colors.
   - Missing defensive guards for missing DOM/canvas context and no automated test suite.
2. **Gameplay Feel & Clarity**:
   - No fine-aiming modifier (e.g., `Shift` for precision rotation) and no visual sweep arc / aim-lock feedback near the collector.
   - Basalt vents lack a radial countdown arc showing exact remaining `SAFE` or `ACTIVE` duration.
   - Chamber 01/02 lack a main menu or chamber-select entry, and pausing lacks a clear on-canvas/modal Pause overlay.
   - `WASD` up/down (`W`/`S`) are unused, and pointer/click interaction on the mirror or HUD could be smoother.
3. **Visual Polish**:
   - Background gradients and silhouette layers are redrawn from scratch every frame (recreating many `CanvasGradient` instances per frame).
   - Volcanic atmosphere can be enriched with animated magma trench underglow, rising heat/lava bubbles, beam energy pulses, collector charge ring, mirror activation burst, and chamber transition/shake effects.
4. **Audio & Accessibility**:
   - No gameplay SFX (mirror engage/disengage, rotation hum, collector lock-on chime, vent eruption warning, defeat stinger) and no Mute/Volume control.
   - Modal focus management, `Escape` key pause handling, `aria-live` status announcements, and `prefers-reduced-motion` support need improvement.
5. **Testing & Documentation**:
   - No `package.json`, no unit/regression tests for optics/collision/scoring/state logic, and no `README.md`.

---

## 5. Five Development Milestones (26+ Commits Target)

### Milestone 1 — Foundation and Code Quality (Commits 1–5)
1. `docs: add comprehensive development plan and architecture audit` (`DEVELOPMENT_PLAN.md`)
2. `refactor: centralize gameplay constants and clean up config`
3. `refactor: organize game state management and input action mapping`
4. `refactor: modularize update, render, and audio helpers with error guards`
5. `test: add initial Node validation and optics/gameplay unit tests`

### Milestone 2 — Gameplay Improvements (Commits 6–10)
6. `feat: refine player movement responsiveness and input buffering`
7. `feat: add precision mirror rotation and interaction range feedback`
8. `feat: enhance solar beam targeting, sweep guides, and lock-on feedback`
9. `feat: improve basalt vent countdown indicators and shadow readability`
10. `feat: improve objective completion, star pace, and level reset reliability`

### Milestone 3 — Visual Quality and Game Feel (Commits 11–16)
11. `feat: enrich volcanic environment depth and basalt architecture`
12. `feat: add animated magma trench and caldera lava effects`
13. `feat: upgrade ember and atmospheric particle system`
14. `feat: add animated solar beam pulses, aperture flare, and impact sparks`
15. `feat: add mirror activation burst and collector charging ring animations`
16. `feat: add chamber transition fade and subtle impact screen shake`

### Milestone 4 — UI, Audio and Accessibility (Commits 17–21)
17. `feat: add main menu and chamber selection overlay`
18. `feat: upgrade HUD with chamber timer, star pace, and objective feedback`
19. `feat: add dedicated pause overlay and streamlined navigation`
20. `feat: add Web Audio gameplay SFX and persistent mute control`
21. `feat: improve keyboard accessibility, focus management, and responsive UI`

### Milestone 5 — Optimization, Testing and Release (Commits 22–26+)
22. `perf: cache static background layers on offscreen canvas`
23. `perf: optimize particle lifecycle and gradient allocations`
24. `fix: resolve edge-case bugs found during full gameplay testing`
25. `test: add comprehensive regression tests for chambers, hazards, and state`
26. `docs: add README with controls, mechanics, architecture, and test guide`

---

## 6. Testing Strategy
- **Automated Unit & Logic Tests (`node --test`)**:
  - Pure optics math (`normalize`, `getReflectedDirection`, `intersectRayCircle`, `getCanvasExitDistance`).
  - Hazard state machines (basalt vent cycle & warning transitions, 3.0s shadow history buffer & proximity stages).
  - Scoring & star rating thresholds across both chambers.
- **Syntax & Static Checks**:
  - `node --check` on all JavaScript files after every edit.
- **Live Browser Verification**:
  - Serve locally via HTTP and verify in headless/webview browser: main menu, Chamber 01 completion, Chamber 02 vents & 3s shadow hazards, victory & defeat overlays, pause/reset, audio mute toggle, keyboard & pointer controls, responsive viewports, and zero console/network errors.
