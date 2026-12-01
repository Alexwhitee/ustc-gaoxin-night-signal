# Gaoxin Campus Life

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

The 2D view reuses the OpenWorld world renderer, campus tile map, and pixel assets. The outdoor map source is `maps/campus.json`. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The browser renders the map, runs nearby motion interpolation, and sends input to the host. Doorways, samples, appointments, and profile changes are checked on the server. Nearby and team chat are live.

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
