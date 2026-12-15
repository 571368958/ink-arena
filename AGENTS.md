# AGENTS.md — Ink Sanctum (《墨刹》)

Everything statically checkable (syntax, GLB node/material contracts, asset resolution, HD-2D-only wiring, no-CDN, Q-skill removal, pickup ring calibration, shrine simulator API, desperate-revival safety, retired copy terms, and git hygiene) is enforced by `npm run check` (`scripts/combat.test.mjs` + `scripts/repo-invariants.test.mjs`). Read tests rather than duplicating architecture prose here.

## Commands
- `npm run check` — full syntax + repo invariant + combat unit suite (~1s). Run before every push.
- `npm run balance` — headless Monte Carlo balance regression (`scripts/simulate_balance.mjs`).
- `npm run build:offline` — rebuild portable bundle (`offline.js` is gitignored; never commit).
- Local dev server: `node dev-server.mjs` (honors `PORT`, default `8765`).

## Human Preferences & External Policies (Not Statically Checkable)
- **Visual changes**: generate preview images for user approval before committing major art/style shifts.
- **Copy tone**: understated, classical Wuxia / mountain-temple restraint — avoid hype or chuunibyou phrasing.
- **2D character animation**: generate 2D hand-painted pixel strips matching the Octopath 2D cast; do not use Blender 3D-to-pixel characters, and avoid spending PixelLab quota on dramatic attack morphs.
- **Fast iteration**: verify code changes with `npm run check` and push directly to `origin/main` instead of running slow browser verification loops unless visual inspection is needed.
- **Archival file**: keep `src/renderer.js` intact on disk without wiring pure-2D UI back into the live game.
