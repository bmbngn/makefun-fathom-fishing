# makefun-fathom-fishing

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/bmbngn/makefun-fathom-fishing/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/bmbngn/makefun-fathom-fishing/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

**FATHOM — the whole ocean wants your lure.** Entry for the make.fun bounty
**Make the best fishing game**. Your boat is a speck. Your lure is a lantern
on a thread. You lower it through a cross-section of the whole ocean —
sunlit shallows, kelp cathedral, twilight shelf, jellyfish drift, midnight
zone, hydrothermal vents, abyssal plain, Mariana trench — past things that
grow larger than the screen, until one of them turns its eye to the light
and takes the bait. The title screen is that moment: the leviathan already
looking back.

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no network requests, no image or audio files: every fish is
a procedural canvas silhouette and every sound is synthesized WebAudio.
Keyboard + mouse: hold `SPACE` to charge the cast, release to drop the
lure, `←`/`→` steer it down the strata, `Q` sonar ping, strike in the
green centre for a perfect hook, then hold `SPACE` to reel while keeping
line tension in the green band and counter-steering against the pull.
`B` shop & Fishdex log, `H` help, `P` pause, `M` mute. Progress saves to
localStorage.

## What's inside

- **8 depth strata / maps** (0–6,000 m), each with its own palette, fauna
  and hazard: kelp snags, twilight cross-currents, stinging jellies,
  bait-thief octopus, scalding vent plumes, crushing dark, leviathans.
  Zones unlock progressively by charting them with coins.
- **56 species** (7 per stratum) with sizes, values, rarities and five
  fight behaviours (dart / circle / lunge / shy / aggressive), plus shiny
  (4×) and golden (12×) variants.
- **6 boss leviathans** with stamina pools and rotating phases — charge,
  summon, dive, and a line-snap telegraph you must release through.
- **6 modes**: Campaign (zones + 12 quests), Boss Hunt, Time Attack
  (90 s, catches add time), Endless Abyss, Daily Dive (seeded, same ocean
  for everyone), Zen Drift — plus custom seeds via `?seed=`.
- **Real progression**: sell the tank, 6 upgrade tracks × 5 levels (rod,
  line, sonar, live tank, boat light, winch), 6 lures whose glow/scent/
  weight/shiny-bonus change what bites, a 56-species Fishdex with records,
  fisher ranks, and a day log that shows what the day was worth.
- **The fight is a reading game**: strike-window timing, tension meter
  with slack/green/red/snap bands, pull-direction counter-steering, snap
  risk and slack escape, perfect-catch bonus.
- **Polish**: gradient strata with god rays, marine snow, bioluminescent
  photophores, sonar rings, screen shake, floating text, synthesized
  ambience that darkens with depth, sonar pings that drop in pitch as you
  sink, pause/help overlays, frozen `?shot=` states for screenshots.

## Structure

- `game/src/data.js` — all content as data: zones, species, bosses, lures,
  upgrades, quests, modes, ranks.
- `game/src/engine.js` — pure logic (seeded RNG, fish rolls, fight
  simulation, economy, quests); no DOM, so it simulates headless.
- `game/src/art.js` — canvas rendering: strata, procedural fish, boat,
  lure glow, jellies, HUD helpers.
- `game/src/ui.js` — state machine and screens (title/cover, play, shop &
  Fishdex log, help, pause, screenshot states).
- `game/src/audio.js` — WebAudio synth SFX + ocean ambience; no files.
- `game/src/main.js` — boot, persistence, input, animation loop.
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the
  output dir and writes `dossier.json` via `vendor/makefun-game.ts`.
- `screenshots/` — 1280×800 renders of the game's own `?shot=` states.
