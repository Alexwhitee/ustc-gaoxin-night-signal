# Night Signal

[Project site and solo demo](https://ustc-gaoxin-night-signal.pages.dev/) · [Hosting guide](https://ustc-gaoxin-night-signal.pages.dev/en/guide/#hosting)

A 2D campus RPG set at USTC's Gaoxin campus. The solo story uses the OpenWorld player, with its own save slots. The invitation rooms share the outdoor map and run independently in a single Node process.

```sh
npm ci
npm run campus:check
npm run campus:build
npm run campus:start
```

Open <http://127.0.0.1:4180>. In the solo game, use WASD or the arrow keys to walk into the radio room from the library plaza. Use E to speak and inspect clues and Shift+1 to cast Signal Pulse once learned. In a room, copy the invitation from the top bar. The first puzzle needs two players on the plaza's pads. In the second puzzle, one player reads the east-shore recorder while another uses the north-shore console. Enter opens room chat.

## Hosting

Run one instance behind an HTTPS reverse proxy that forwards WebSocket upgrades on `/socket`. The process serves only the built campus and listens on loopback port 4180 by default. Use `GAOXIN_PORT` and `GAOXIN_HOST` to change the bind address. Preserve the browser's Host header or set `GAOXIN_ORIGIN` to the exact public origin, including the scheme and any non-default port. Use `/health` to check deployment and read the current map version. Rebuild the bundle before restarting the process. The map version rejects a client using incompatible terrain or puzzle coordinates.

Each room link grants access to its room. A disconnected seat is reserved for 90 seconds. Players can leave explicitly to release a seat at once. Empty rooms are removed when their last seat expires. Room chat and progress live in memory and reset when the process restarts. Solo progress is kept by the same browser and origin.

## Map and art

The outdoor tile grid is adapted from `ai-game/jluai/lib/campus/campuses/ustc-gaoxin.ts`, with landmark positions and names cross-checked against `ai-game/jluai/public/gaoxin-3d/campus.json`. Footprints are simplified and some paths have been widened for play. The radio room and the nighttime incidents are fictional. The shared outdoor geometry is editable in `maps/campus.json`, and `room-map.json` carries the named landmarks and room interactions. The source and derived map data use [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The original pixel buildings and illustration are in this project. The build also copies the stock runtime assets supplied with OpenWorld's starter template.

## Project site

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
