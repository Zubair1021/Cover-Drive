# Cover Drive

A limited-overs cricket game that runs in the browser with WebGL2. Bat, bowl, set fields and chase under lights.

## Run it

```bash
npm install
npm run dev
```

`npm run build` type-checks and writes a static site to `dist/`. `npm test` runs the rules and ball-physics tests.

## Controls

| | Batting | Bowling |
|---|---|---|
| Mouse, or arrow keys | Aim the shot | Move the marker (W A S D too) |
| Space, or click | Play the ball, then run | Run in, press again in the green |
| 1 to 4 | Push, stroke, loft | Delivery |
| W / S | Front foot / back foot | Fuller / shorter |
| Q / E / F | Special / leave / defend | Previous ball / next ball / next field |
| A / D | Move across the crease | Marker left / right |
| Z / X | Less / more aggressive | Less / more aggressive |
| Down after the hit | Go back | |
| G | | Move the fielders |

`Tab` opens the scorecard, `Esc` the match menu, `H` shows or hides the help, `C` changes camera. Phones get an on-screen stick and buttons.

## How it is built

- `src/sim`: ball flight at 240 Hz (drag, Magnus force, swing, bounce and spin), deliveries and shot timing. No physics library.
- `src/match`: scoring, fielding, cameras, replays and the match director.
- `src/players`: skeletons, motion clips and inverse kinematics.
- `src/world`: field, stadium and crowd, drawn with GPU instancing.
- `src/core`: renderer (volumetric light, depth of field, dynamic resolution), sound and input. Every sound is generated in code.
- `tools`: bakes the art in `public/assets` and runs test matches. The baked art is part of the project; you only need `assets-src/` (not included) to bake it again.

Heavy tools queue behind one another at low priority, so they do not slow the computer down. `node tools/soak.mjs 1 2` plays one two-over match without drawing it.

## Deploy

The game is a static site. `vercel.json` and `render.yaml` hold the build command, output folder and cache headers, so either service can import the repository without more setup.

Asset sources and licences are in [CREDITS.md](CREDITS.md).
