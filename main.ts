// FATHOM hand-in program (Node 22, standard library only).
//
// The game is the game/ folder beside this file: plain static files a
// desktop browser loads offline (game/index.html plus ES modules under
// game/src/, no library, no network request, every fish drawn procedurally
// on canvas and every sound synthesized). This program hands it in: it
// copies game/ and screenshots/ to the output directory and writes
// dossier.json there with buildDossier from the kit's vendored library, so
// the judge reads the same summary the gate rebuilds byte for byte.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally with:  node serve.ts   then open http://localhost:8080

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps for this bounty: dossier text at most 160 KiB, at most 4
// screenshots of at most 256 KiB each, game/ at most 993 entries / 48 MiB,
// any single game path at most 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`FATHOM dossier written: ${dossier.length} bytes`);
} catch (err) {
  // A refusal here means the entry would fail the gate: say exactly which
  // cap refused it so the fix is obvious before submitting, and exit 1.
  if (err instanceof DossierError) {
    console.error(`FATHOM dossier refused: ${err.message}`);
    console.error('Check: 3-4 screenshots <= 256 KiB, game source text <= 160 KiB,');
    console.error('game/ <= 993 entries and 48 MiB, index.html present at game/ root.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
