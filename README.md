# Magma Heliostat (Sector G-0701)

A 2D geothermal-solar puzzle-action browser game built with HTML5 Canvas, CSS3, and vanilla JavaScript. Navigate volcanic chambers, operate an ancient heliostat mirror, and align the reflected solar beam onto a moving maglev collector while dodging erupting basalt vents and a 3-second delayed shadow echo.

---

## Gameplay & Chambers

- **Chamber 01 — Solar Calibration**: Approach the heliostat mount, engage optical control, and track the moving solar collector to 100% illumination.
- **Chamber 02 — Basalt Vents & 3s Shadow**: Faster collector oscillation alongside two hazards:
  - **Cycling Basalt Vents**: 5 staggered vents cycling through `SAFE`, `ERUPTING` (telegraph warning), and `ACTIVE` (lethal) states with radial countdown rings.
  - **3-Second Delayed Shadow Echo**: Tracks your movement path 3.0 seconds behind you with a trajectory preview, directional proximity chevron, and HUD alert strip.
- **Star Ratings**: Independent 1–3 star ratings per chamber based on completion time and average charge rate, with a live Star Pace indicator in the top HUD.

---

## Controls

| Action | Keys / Pointer |
| :--- | :--- |
| Move Explorer | `Arrow Keys` or `W` / `S` (`A` / `D` also move when not operating mirror) |
| Engage / Exit Mirror | `E` or Click on the Heliostat Mount when near |
| Rotate Mirror | `A` / `D` (hold `Shift` for fine-aim precision) |
| Pause / Resume | `Space` or `Escape` |
| Reset Chamber | `R` |
| Mute / Unmute Audio | `M` or `Sound` button in HUD |

---

## Project Structure

- `index.html` — Single-screen semantic layout, HUD bar, Main Menu, Pause, Victory, and Defeat overlays.
- `style.css` — Responsive 16:9 viewport scaling, cyberpunk-volcanic theme, high-contrast typography, and `prefers-reduced-motion` support.
- `game.js` — Configuration, optics/ray-circle math, entity update loop, offscreen-cached 2D canvas renderer, Web Audio synthesizer (SFX + victory themes), and UMD-compatible exports for Node testing.
- `tests/` — Automated Node.js unit and regression tests (`optics-and-core.test.js`, `hazards-and-progression.test.js`).
- `DEVELOPMENT_PLAN.md` — Initial architecture audit and 5-milestone roadmap.
- `package.json` — Scripts for syntax validation (`npm run check`) and test execution (`npm test`).

---

## Running & Testing Locally

No build step or external dependencies are required.

```bash
# Serve locally (any static HTTP server works)
python -m http.server 4173
# Open http://localhost:4173 in your browser

# Run syntax check and automated tests (requires Node.js 18+)
npm run check
npm test
```
