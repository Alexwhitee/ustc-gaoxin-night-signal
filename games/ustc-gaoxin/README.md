# USTC Gaoxin campus games

## Gaoxin Campus Life

[Public multiplayer playtest](https://ustc-gaoxin-campus-life.r3694211.workers.dev/life.html) · [Project site](https://ustc-gaoxin-night-signal.pages.dev/)

The campus-life preview is a top-down pixel simulation on the existing 150 × 119 Gaoxin campus map. A private invitation opens one shared campus for 1–100 players, with the residence, dining hall, library and methods classroom, academic building lab, and Yonghuai Lake connected on foot. Start alone or invite classmates to the same world.

### Run the campus-life preview

From the repository root, with Node.js 22.12+ and Wrangler 4:

```sh
npm ci
npm run campus:life:build
npm run campus:life:start
```

Open <http://127.0.0.1:4181/life.html> in desktop Chrome. Use a separate browser profile for a second player on the same computer.

| Input | Action |
| --- | --- |
| WASD or arrow keys | Walk |
| E | Use a nearby object, door, or talk to a resident |
| M | Open the map and daily schedule |
| J | Review projects and invite up to three teammates |
| T | Chat with nearby players or your team |
| I | Open the campus invitation |

Food and rest supply the energy for fieldwork. The residence desk offers always-available paired-sampling practice. Campus workshops run at 10:00 and 16:00, the open lab meeting starts at 19:30, and the running club meets at 20:30. Activities can overlap, and research can continue on the next campus day.

Collect two same-day A/B pairs for a lake temperature study or a library noise study. Each pair needs readings within 15 campus minutes of one another. A solo player who completes the practice can ask a resident to measure the other side. Team members can contribute separate pairs on different days. Open studies retain up to 40 readings and preserve those selected for analysis. Review the results at a desk, present in the lab, and see the report on the library plaza exhibition board. Published findings can change where scheduled residents spend their time.

### Persistence and hosting

A Worker serves the game and upgrades same-origin WebSockets. A SQLite-backed Durable Object owns each campus, runs the 20 Hz movement loop, validates interactions and writes activities before confirming them. A campus day lasts 48 real minutes. Its epoch advances the schedule when all players have left. The private browser key restores a profile, and a disconnected player keeps their seat for 90 seconds. After that the same profile can return whenever a seat is available. Clearing site data removes the browser key.

The 2D view reuses the OpenWorld world renderer, campus tile map, and pixel assets. The outdoor map source is `maps/campus.json`. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The browser renders the map, runs nearby motion interpolation, and sends input to the host. Doorways, samples, appointments, and profile changes are checked on the server. Nearby and team chat are live. The campus-life save namespace is separate from Night Signal.

### Verify the campus-life candidate

```sh
npm run campus:check
npm run campus:life:build
node --import tsx games/ustc-gaoxin/test/life-browser.mjs
```

The browser check uses normal keyboard controls and an isolated local Worker for study, dining, research, team chat, running, private resume, and offline time advancement after restart. Its delayed connection adds 50 ms each way. Captures and measured results go under `test-results/campus-life-2d/`.

Run the 60-minute local capacity check in two terminals:

```sh
CLOUDFLARE_CF_FETCH_ENABLED=false WRANGLER_SEND_METRICS=false npm run campus:life:start -- --local --var LIFE_LOCAL_TEST:1
```

```sh
node --import tsx games/ustc-gaoxin/test/life-bench.mjs
```

The run steps through 1, 6, 20, 50 and 100 players. Two full 1080p Chrome browsers join 98 WebSocket clients. The clients walk, gather in the same room, spread across interiors and campus, regroup, and reconnect. The loopback-only test endpoint emits Worker tick timings. Target p95 frame and tick time is at most 20 ms. The target average downstream per peer is at most 16 KB/s. Critical actions should reach a teammate within 250 ms at simulated 100 ms round trip.

The isolated release passed 15 automated checks. Local verification on 2026-11-26 also covered complete solo and two-browser studies. The browser run included a full lake lap and profile recovery after a Worker restart with seven simulated offline days. Four shared field readings reached the teammate in 102–115 ms at a simulated 100 ms round trip.

The 60-minute test reached all 100 seats, spread players across the campus, regrouped them, and rejoined 25 profiles. The worst sampled 1080p frame-time p95 was 16.8 ms, the worst sampled Worker tick p95 was 9 ms, and average downstream was 2.80 KB/s per simulated client. The run exposed an incomplete Close handshake during the planned disconnect wave. After adding the reply required by the configured compatibility date, the 90-second 100-seat replay completed all 25 normal closes and rejoined their original profiles with zero unexpected disconnects. [Cloudflare WebSocket close behavior](https://developers.cloudflare.com/workers/runtime-apis/websockets/#prior-behavior)

The local evidence includes `test-results/campus-life-2d/browser-result.json`, `bench-100.jsonl`, and `bench-reconnect-100.jsonl`.

### Preview the campus-life project site

```sh
GAOXIN_LIFE_URL=http://127.0.0.1:4181/ npm run campus:site
python3 -m http.server 4173 --bind 127.0.0.1 --directory games/ustc-gaoxin/site/dist
```

The [local project site](http://127.0.0.1:4173) links its Chinese and English playable preview to the running Worker. The build uses checked links and actual gameplay captures. For the public playtest, publish the Worker first. Use its HTTPS origin as `GAOXIN_LIFE_URL` for the site build. Blind gameplay sessions, landmark recognition, and a session on two physical computers on different networks remain field validation for the playtest.

### Publish a campus playtest

Run the build and deploy the Worker from the repository root.

```sh
npm run campus:life:build
WRANGLER_SEND_METRICS=false wrangler deploy -c games/ustc-gaoxin/wrangler.life.toml
```

Use the HTTPS Worker origin printed by Wrangler as `GAOXIN_LIFE_URL`. The existing Pages project uses Direct Upload on its `main` production branch.

```sh
GAOXIN_LIFE_URL=https://ustc-gaoxin-campus-life.r3694211.workers.dev/ PROJECT_SITE_URL=https://ustc-gaoxin-night-signal.pages.dev/ npm run campus:site
WRANGLER_SEND_METRICS=false wrangler pages deploy games/ustc-gaoxin/site/dist --project-name ustc-gaoxin-night-signal --branch main
```

## Night Signal

[Solo demo](https://ustc-gaoxin-night-signal.pages.dev/play/solo.html?lang=en)

A 2D campus RPG set at USTC's Gaoxin campus. The solo story uses the OpenWorld player, with its own save slots. The invitation rooms share the outdoor map and run independently in a single Node process.

```sh
npm ci
npm run campus:check
npm run campus:build
npm run campus:start
```

Open <http://127.0.0.1:4180>. In the solo game, use WASD or the arrow keys to walk into the radio room from the library plaza. Use E to speak and inspect clues and Shift+1 to cast Signal Pulse once learned. In a room, copy the invitation from the top bar. The first puzzle needs two players on the plaza's pads. In the second puzzle, one player reads the east-shore recorder while another uses the north-shore console. Enter opens room chat.

### Hosting

Run one instance behind an HTTPS reverse proxy that forwards WebSocket upgrades on `/socket`. The process serves only the built campus and listens on loopback port 4180 by default. Use `GAOXIN_PORT` and `GAOXIN_HOST` to change the bind address. Preserve the browser's Host header or set `GAOXIN_ORIGIN` to the exact public origin, including the scheme and any non-default port. Use `/health` to check deployment and read the current map version. Rebuild the bundle before restarting the process. The map version rejects a client using incompatible terrain or puzzle coordinates.

Each room link grants access to its room. A disconnected seat is reserved for 90 seconds. Players can leave explicitly to release a seat at once. Empty rooms are removed when their last seat expires. Room chat and progress live in memory and reset when the process restarts. Solo progress is kept by the same browser and origin.

### Map and art

The outdoor tile grid is adapted from `ai-game/jluai/lib/campus/campuses/ustc-gaoxin.ts`, with landmark positions and names cross-checked against `ai-game/jluai/public/gaoxin-3d/campus.json`. Footprints are simplified and some paths have been widened for play. The radio room and the nighttime incidents are fictional. The shared outdoor geometry is editable in `maps/campus.json`, and `room-map.json` carries the named landmarks and room interactions. The source and derived map data use [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The original pixel buildings and illustration are in this project. The build also copies the stock runtime assets supplied with OpenWorld's starter template.

### Project site

The bilingual introduction and guide share templates under `site/`. Edit both languages in
`site/content.mjs`. The build checks routes, translation pairs, anchors, and asset links. It includes
the static solo game and writes the publishable files to `site/dist/`. Run these commands from
the repository root.

```sh
PROJECT_SITE_URL=https://ustc-gaoxin-night-signal.pages.dev/ npm run campus:site
python3 -m http.server 4173 --bind 127.0.0.1 --directory games/ustc-gaoxin/site/dist
```

The production site uses Cloudflare Pages Direct Upload on the `main` production branch.
Publish the verified build from the repository root.

```sh
WRANGLER_SEND_METRICS=false wrangler pages deploy games/ustc-gaoxin/site/dist --project-name ustc-gaoxin-night-signal --branch main
```
