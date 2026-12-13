// FATHOM content data: every zone, species, boss, lure, upgrade, quest and
// mode in the game, as plain tables the engine and the renderer both read.
// Nothing here touches the DOM, so the balance simulation can import it too.
//
// The hook: you do not fish a lake from a dock. Your little boat floats on
// the surface and your glowing lure sinks through a cross-section of the
// whole ocean — sunlit shallows, twilight shelf, midnight zone, hydrothermal
// vents, abyssal plain, trench — and the deeper the strata, the stranger
// and more valuable the fish, until something the size of the screen takes
// the bait.

export const GAME_TITLE = 'FATHOM';
export const GAME_TAGLINE = 'Fish the whole ocean, one stratum at a time.';

// ---------------------------------------------------------------- zones ----
// depthTop/depthBottom are metres. top/bottom are the water colours at the
// stratum's edges, glow is the bioluminescent accent, hazard names the thing
// that can hurt your line there, unlock is the coin price of the chart that
// opens the zone in Campaign (0 = open from the start), light is how far
// your lure's glow reveals silhouettes before sonar upgrades.
export const ZONES = [
  { id: 'shallows', name: 'Sunlit Shallows', depthTop: 0, depthBottom: 120,
    top: '#37c8d9', bottom: '#1b8fb8', glow: '#bff6ff', hazard: 'none',
    unlock: 0, light: 1.0, blurb: 'Warm blue water, quick silver fish, gulls overhead.' },
  { id: 'kelp', name: 'Kelp Cathedral', depthTop: 120, depthBottom: 320,
    top: '#1b8fb8', bottom: '#0f6f8e', glow: '#9fe8c0', hazard: 'kelp snag',
    unlock: 400, light: 0.9, blurb: 'Towering kelp columns; lines snag, perch hide.' },
  { id: 'twilight', name: 'Twilight Shelf', depthTop: 320, depthBottom: 650,
    top: '#0f6f8e', bottom: '#0a4a72', glow: '#8fd0ff', hazard: 'cross-current',
    unlock: 1000, light: 0.75, blurb: 'The last blue light. Eyes grow huge down here.' },
  { id: 'jelly', name: 'Jellyfish Drift', depthTop: 650, depthBottom: 1000,
    top: '#0a4a72', bottom: '#072f57', glow: '#ffb7e6', hazard: 'stinging jellies',
    unlock: 2000, light: 0.65, blurb: 'A slow pink snowfall of bells and trailing sting.' },
  { id: 'midnight', name: 'Midnight Zone', depthTop: 1000, depthBottom: 1600,
    top: '#072f57', bottom: '#041c3a', glow: '#7df9ff', hazard: 'bait thieves',
    unlock: 3600, light: 0.55, blurb: 'No sun has ever reached here. Everything glows.' },
  { id: 'vents', name: 'Hydrothermal Vents', depthTop: 1600, depthBottom: 2400,
    top: '#041c3a', bottom: '#120f2e', glow: '#ffb35c', hazard: 'scalding plumes',
    unlock: 5800, light: 0.5, blurb: 'Black smokers, white crabs, water that boils.' },
  { id: 'abyss', name: 'Abyssal Plain', depthTop: 2400, depthBottom: 4000,
    top: '#120f2e', bottom: '#07051c', glow: '#c39bff', hazard: 'crushing dark',
    unlock: 9000, light: 0.42, blurb: 'Marine snow over endless silt. Slow giants drift.' },
  { id: 'trench', name: 'Mariana Trench', depthTop: 4000, depthBottom: 6000,
    top: '#07051c', bottom: '#010208', glow: '#ff5c7a', hazard: 'the leviathans',
    unlock: 14000, light: 0.36, blurb: 'The crack in the world. Something down there is awake.' },
];

// -------------------------------------------------------------- species ----
// One row per species: [name, zoneIndex, minCm, maxCm, baseValueCoins,
// rarityWeight, behaviour, hue, bodyShape, glowStrength]
// behaviour drives the fight: dart (bursts sideways), circle (steady arcs),
// lunge (sudden tension spikes), shy (slackens, escapes if you over-reel),
// aggressive (charges the lure, bites fast, fights hard).
// bodyShape picks the procedural silhouette: dart, round, eel, flat, bulky,
// ribbon, angler. 7 species per zone x 8 zones = 56 species.
const SPECIES_ROWS = [
  // Sunlit Shallows
  ['Glass Sardine', 0, 8, 16, 4, 100, 'dart', 195, 'dart', 0.05],
  ['Sun Perch', 0, 14, 30, 9, 80, 'circle', 42, 'round', 0.05],
  ['Coral Damsel', 0, 9, 18, 12, 60, 'dart', 205, 'round', 0.1],
  ['Sand Skate', 0, 30, 70, 22, 34, 'circle', 36, 'flat', 0.0],
  ['Needle Gar', 0, 40, 95, 30, 26, 'lunge', 160, 'dart', 0.05],
  ['Golden Mackerel', 0, 25, 55, 48, 12, 'dart', 48, 'dart', 0.25],
  ['Reef Grouper', 0, 45, 110, 65, 8, 'aggressive', 18, 'bulky', 0.0],
  // Kelp Cathedral
  ['Kelp Perch', 1, 16, 34, 16, 90, 'circle', 110, 'round', 0.08],
  ['Leafy Seadragon', 1, 18, 36, 55, 22, 'shy', 80, 'ribbon', 0.15],
  ['Cathedral Cod', 1, 40, 90, 44, 40, 'circle', 130, 'bulky', 0.05],
  ['Glass Eel', 1, 35, 80, 38, 36, 'dart', 170, 'eel', 0.3],
  ['Abalone Grazer', 1, 12, 24, 30, 44, 'shy', 280, 'flat', 0.1],
  ['Kelp Pike', 1, 55, 120, 78, 18, 'lunge', 95, 'dart', 0.05],
  ['Abbot Fish', 1, 60, 130, 120, 7, 'aggressive', 45, 'bulky', 0.2],
  // Twilight Shelf
  ['Lanternfish', 2, 6, 14, 26, 95, 'dart', 200, 'dart', 0.85],
  ['Hatchetfish', 2, 7, 15, 34, 70, 'dart', 215, 'flat', 0.8],
  ['Bigeye Snapper', 2, 30, 65, 70, 38, 'circle', 355, 'round', 0.2],
  ['Silver Ribbon', 2, 50, 110, 84, 30, 'circle', 190, 'ribbon', 0.55],
  ['Shelf Moray', 2, 70, 150, 110, 20, 'lunge', 265, 'eel', 0.25],
  ['Moon Opah', 2, 60, 120, 150, 12, 'circle', 330, 'round', 0.4],
  ['Twilight Marlin', 2, 120, 240, 230, 6, 'aggressive', 225, 'dart', 0.15],
  // Jellyfish Drift
  ['Drift Jelly Eater', 3, 20, 45, 60, 80, 'shy', 315, 'round', 0.6],
  ['Pink Comb Jelly', 3, 10, 25, 48, 85, 'circle', 330, 'round', 0.9],
  ['Barrel Amphipod', 3, 8, 18, 42, 75, 'dart', 25, 'dart', 0.3],
  ['Veil Squid', 3, 35, 80, 130, 32, 'dart', 285, 'ribbon', 0.75],
  ['Stingray of Bells', 3, 60, 130, 165, 18, 'circle', 300, 'flat', 0.65],
  ['Phantom Medusa Fish', 3, 25, 55, 190, 14, 'shy', 270, 'ribbon', 1.0],
  ['Crown Jelly Sovereign', 3, 80, 170, 320, 5, 'aggressive', 345, 'bulky', 1.0],
  // Midnight Zone
  ['Anglerfish', 4, 25, 60, 150, 70, 'aggressive', 260, 'angler', 1.0],
  ['Viperfish', 4, 20, 45, 140, 72, 'lunge', 220, 'dart', 0.8],
  ['Gulper Eel', 4, 60, 140, 175, 40, 'shy', 240, 'eel', 0.5],
  ['Dragonfish', 4, 30, 65, 210, 34, 'lunge', 350, 'eel', 0.95],
  ['Midnight Lantern Shark', 4, 90, 180, 340, 16, 'aggressive', 210, 'bulky', 0.7],
  ['Fangtooth', 4, 15, 32, 260, 22, 'aggressive', 230, 'angler', 0.6],
  ['Star-Eater', 4, 70, 150, 520, 5, 'lunge', 190, 'angler', 1.0],
  // Hydrothermal Vents
  ['Vent Crab', 5, 12, 28, 120, 85, 'circle', 20, 'flat', 0.1],
  ['Tube Worm Grazer', 5, 18, 40, 135, 70, 'shy', 5, 'ribbon', 0.35],
  ['Pompeii Worm Fish', 5, 22, 48, 230, 42, 'dart', 12, 'eel', 0.55],
  ['Chimney Eelpout', 5, 30, 70, 280, 36, 'circle', 35, 'eel', 0.3],
  ['Sulfur Angler', 5, 40, 85, 420, 20, 'aggressive', 45, 'angler', 0.9],
  ['Black Smoker Ray', 5, 80, 170, 560, 12, 'circle', 280, 'flat', 0.45],
  ['Magma Leviathan Fry', 5, 100, 210, 900, 4, 'aggressive', 15, 'bulky', 0.8],
  // Abyssal Plain
  ['Tripod Fish', 6, 25, 50, 300, 75, 'shy', 250, 'dart', 0.4],
  ['Dumbo Octopus', 6, 30, 65, 480, 30, 'shy', 320, 'round', 0.5],
  ['Abyssal Grenadier', 6, 45, 95, 390, 45, 'circle', 235, 'eel', 0.45],
  ['Glass Squid', 6, 35, 75, 460, 34, 'dart', 200, 'ribbon', 0.85],
  ['Silt Sleeper Shark', 6, 140, 260, 820, 14, 'aggressive', 255, 'bulky', 0.35],
  ['Pale Cusk Eel', 6, 60, 130, 640, 20, 'lunge', 275, 'eel', 0.6],
  ['Plain Walker', 6, 110, 230, 1250, 5, 'circle', 290, 'bulky', 0.7],
  // Mariana Trench
  ['Snailfish', 7, 18, 38, 520, 80, 'shy', 340, 'ribbon', 0.55],
  ['Trench Amphipod', 7, 6, 14, 380, 85, 'dart', 30, 'dart', 0.3],
  ['Hadal Lizardfish', 7, 35, 75, 780, 40, 'lunge', 220, 'dart', 0.65],
  ['Ghost Shark', 7, 90, 180, 1150, 18, 'circle', 205, 'bulky', 0.5],
  ['Trench Angler Matriarch', 7, 70, 150, 1600, 10, 'aggressive', 300, 'angler', 1.0],
  ['Pressure Serpent', 7, 160, 320, 2400, 6, 'lunge', 265, 'eel', 0.9],
  ['The Fathom Itself', 7, 220, 420, 5000, 2, 'aggressive', 355, 'angler', 1.0],
];

export const SPECIES = SPECIES_ROWS.map((r, i) => ({
  id: i, name: r[0], zone: r[1], minCm: r[2], maxCm: r[3], value: r[4],
  weight: r[5], behaviour: r[6], hue: r[7], shape: r[8], glow: r[9],
  rarity: r[5] >= 70 ? 'common' : r[5] >= 30 ? 'uncommon' : r[5] >= 10 ? 'rare' : 'legendary',
}));

// Shiny and golden variants: rare rolls that multiply size and value and
// repaint the fish. They are why a common sardine can still stop your heart.
export const VARIANTS = [
  { id: 'plain', name: '', chance: 0.955, valueMul: 1, sizeMul: 1 },
  { id: 'shiny', name: 'Shiny ', chance: 0.038, valueMul: 4, sizeMul: 1.15 },
  { id: 'golden', name: 'Golden ', chance: 0.007, valueMul: 12, sizeMul: 1.3 },
];

// ---------------------------------------------------------------- bosses ---
// Six leviathans, one haunting each of the deeper strata. A boss fight is a
// long reel battle with phases: it charges (tension spike), summons smaller
// fish that bump your line, telegraphs a line-snap you must release through,
// and dives to drag the fight into a darker stratum. stamina is the pool
// your green-zone reeling must drain; reward is coins plus a trophy log entry.
export const BOSSES = [
  { id: 'kelp-abbess', name: 'The Kelp Abbess', zone: 1, cm: 340, stamina: 150,
    reward: 900, hue: 95, shape: 'bulky', glow: 0.5,
    phases: ['charge', 'summon', 'snap-telegraph'],
    blurb: 'A cathedral cod grown monstrous among the kelp columns.' },
  { id: 'jelly-crown', name: 'Crown of Bells', zone: 3, cm: 520, stamina: 230,
    reward: 1800, hue: 330, shape: 'round', glow: 1.0,
    phases: ['summon', 'charge', 'snap-telegraph', 'dive'],
    blurb: 'A jelly the size of a house, wearing a crown of stinging bells.' },
  { id: 'midnight-mother', name: 'The Midnight Mother', zone: 4, cm: 640, stamina: 330,
    reward: 3200, hue: 265, shape: 'angler', glow: 1.0,
    phases: ['charge', 'snap-telegraph', 'summon', 'dive'],
    blurb: 'Her lure is the brightest light in the midnight zone. It is a trap.' },
  { id: 'smoker-king', name: 'The Smoker King', zone: 5, cm: 780, stamina: 460,
    reward: 5200, hue: 18, shape: 'bulky', glow: 0.85,
    phases: ['dive', 'charge', 'snap-telegraph', 'summon'],
    blurb: 'Armoured in vent minerals, trailing scalding black plumes.' },
  { id: 'plain-walker-prime', name: 'Walker of the Plain', zone: 6, cm: 950, stamina: 600,
    reward: 8500, hue: 290, shape: 'bulky', glow: 0.75,
    phases: ['summon', 'dive', 'charge', 'snap-telegraph'],
    blurb: 'It walks the abyssal silt on fins like stilts, slow and inevitable.' },
  { id: 'fathom-leviathan', name: 'THE FATHOM LEVIATHAN', zone: 7, cm: 1400, stamina: 820,
    reward: 16000, hue: 355, shape: 'angler', glow: 1.0,
    phases: ['charge', 'dive', 'summon', 'snap-telegraph', 'charge'],
    blurb: 'The crack in the world has a landlord. It fills the whole screen.' },
];

// ----------------------------------------------------------------- lures ---
// Lures are bought once and selected before a cast. Each changes which fish
// bite: glow draws deep species, scent draws aggressive ones, weight sinks
// faster through currents, and the prism lure is the shiny hunter.
export const LURES = [
  { id: 'worm', name: 'Garden Worm', price: 0, sink: 1.0, glow: 0.2, scent: 0.2,
    shinyBonus: 0, blurb: 'Honest bait. Shallow fish approve.' },
  { id: 'spoon', name: 'Silver Spoon', price: 120, sink: 1.15, glow: 0.45, scent: 0.1,
    shinyBonus: 0.004, blurb: 'Flashes like a fleeing sardine.' },
  { id: 'glowshrimp', name: 'Glow Shrimp', price: 350, sink: 1.0, glow: 0.85, scent: 0.35,
    shinyBonus: 0.006, blurb: 'Bioluminescent, bred in a bucket. Deep fish cannot resist.' },
  { id: 'bloodball', name: 'Bloodball', price: 600, sink: 0.9, glow: 0.3, scent: 1.0,
    shinyBonus: 0.002, blurb: 'Aggressive predators smell it three strata away.' },
  { id: 'leadheart', name: 'Leadheart Jig', price: 900, sink: 1.7, glow: 0.55, scent: 0.3,
    shinyBonus: 0.004, blurb: 'Sinks like a dropped anchor. Beats currents and thieves.' },
  { id: 'prism', name: 'Prism Lure', price: 2400, sink: 1.1, glow: 1.0, scent: 0.5,
    shinyBonus: 0.02, blurb: 'Splits your boat-light into a rainbow. Shiny fish dream of it.' },
];

// -------------------------------------------------------------- upgrades ---
// Six upgrade tracks, five levels each. Costs grow so a day's haul in the
// current deepest zone roughly buys the next level: no softlock, because
// even the starting rod earns in the shallows forever.
export const UPGRADES = [
  { id: 'rod', name: 'Rod', icon: 'rod', costs: [80, 220, 550, 1300, 3000],
    blurb: 'Reel power: drains fish stamina faster in the green zone.' },
  { id: 'line', name: 'Line', icon: 'line', costs: [70, 200, 500, 1200, 2800],
    blurb: 'Line strength: the tension red zone starts higher, snaps come later.' },
  { id: 'sonar', name: 'Sonar', icon: 'sonar', costs: [100, 300, 750, 1700, 3800],
    blurb: 'Sonar ping radius and how long silhouettes stay revealed.' },
  { id: 'tank', name: 'Live Tank', icon: 'tank', costs: [60, 180, 450, 1100, 2600],
    blurb: 'Hold more fish before you must sell; big tanks pay a freshness bonus.' },
  { id: 'light', name: 'Boat Light', icon: 'light', costs: [90, 260, 650, 1500, 3400],
    blurb: 'Your lure glow reaches further; deep fish bite sooner.' },
  { id: 'winch', name: 'Winch', icon: 'winch', costs: [150, 420, 1000, 2300, 5200],
    blurb: 'Haul speed between strata and a wider perfect-catch window.' },
];

// ---------------------------------------------------------------- quests ---
// Twelve standing quests. Each pays coins once per completion and then
// re-arms at a higher target in Campaign, so there is always a reason to
// fish one more stratum. kind names the counter the engine tracks.
export const QUESTS = [
  { id: 'q-first', name: 'First Splash', kind: 'catches', target: 1, reward: 25,
    blurb: 'Catch your first fish.' },
  { id: 'q-ten', name: 'Ten for the Tank', kind: 'catches', target: 10, reward: 120,
    blurb: 'Catch 10 fish in total.' },
  { id: 'q-deep', name: 'Below the Blue', kind: 'maxDepth', target: 650, reward: 200,
    blurb: 'Land a fish from deeper than 650 m.' },
  { id: 'q-midnight', name: 'Midnight Caller', kind: 'maxDepth', target: 1000, reward: 450,
    blurb: 'Land a fish from the Midnight Zone or deeper.' },
  { id: 'q-abyss', name: 'Into the Abyss', kind: 'maxDepth', target: 2400, reward: 1200,
    blurb: 'Land a fish from the Abyssal Plain or deeper.' },
  { id: 'q-trench', name: 'Trench Fever', kind: 'maxDepth', target: 4000, reward: 3000,
    blurb: 'Land a fish from the Mariana Trench.' },
  { id: 'q-shiny', name: 'Something Shiny', kind: 'shinies', target: 1, reward: 300,
    blurb: 'Catch a shiny or golden variant.' },
  { id: 'q-species', name: 'Fishdex Starter', kind: 'species', target: 12, reward: 350,
    blurb: 'Record 12 different species in the Fishdex.' },
  { id: 'q-species2', name: 'Half the Ocean', kind: 'species', target: 28, reward: 1000,
    blurb: 'Record 28 different species in the Fishdex.' },
  { id: 'q-perfect', name: 'Perfect Hands', kind: 'perfects', target: 3, reward: 400,
    blurb: 'Land 3 perfect catches (never leave the green zone).' },
  { id: 'q-boss', name: 'Leviathan Hunter', kind: 'bosses', target: 1, reward: 800,
    blurb: 'Defeat your first leviathan in Boss Hunt.' },
  { id: 'q-rich', name: 'A Day Worth Logging', kind: 'dayValue', target: 1500, reward: 600,
    blurb: 'Sell a single day\u2019s haul worth 1,500 coins.' },
];

// ----------------------------------------------------------------- modes ---
export const MODES = [
  { id: 'campaign', name: 'Campaign', blurb: 'Unlock strata, finish quests, grow rich and strange.' },
  { id: 'boss', name: 'Boss Hunt', blurb: 'Six leviathans. Pick one, drop the lure, hold on.' },
  { id: 'time', name: 'Time Attack', blurb: '90 seconds. Every catch adds time. How deep can you score?' },
  { id: 'endless', name: 'Endless Abyss', blurb: 'The strata keep darkening. One snapped line ends the dive.' },
  { id: 'daily', name: 'Daily Dive', blurb: 'One seeded ocean per day — same fish for every angler.' },
  { id: 'zen', name: 'Zen Drift', blurb: 'No snap, no timer. Just the strata and the glow.' },
];

// Fisher ranks by lifetime coins earned; shown in the HUD and the log.
export const RANKS = [
  [0, 'Dockhand'], [500, 'Deck Angler'], [1500, 'Strata Fisher'],
  [4000, 'Twilight Hand'], [9000, 'Midnight Angler'], [18000, 'Abyssal Fisher'],
  [35000, 'Trench Walker'], [70000, 'Fathom Master'],
];

export function rankFor(lifetimeCoins) {
  let name = RANKS[0][1];
  for (const [need, title] of RANKS) if (lifetimeCoins >= need) name = title;
  return name;
}

export const CONTENT_COUNTS = {
  zones: ZONES.length, species: SPECIES.length, bosses: BOSSES.length,
  lures: LURES.length, upgradeTracks: UPGRADES.length,
  upgradeLevels: UPGRADES.reduce((n, u) => n + u.costs.length, 0),
  quests: QUESTS.length, modes: MODES.length,
};
