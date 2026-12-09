// config.js — tuning, layout and content for NEBULA PINBALL.
// All numbers are table-local pixels (the table is TABLE_W x TABLE_H, drawn
// centered in a 1280x960 canvas with side HUD panels). Time is in seconds,
// angles in radians (y axis points down, so positive angles go clockwise).

export const VIEW_W = 1280;
export const VIEW_H = 960;

// Table origin inside the view and its size.
export const TABLE_X = 340;
export const TABLE_Y = 20;
export const TABLE_W = 600;
export const TABLE_H = 920;

export const BALL_R = 9;
export const GRAVITY = 1500; // px / s^2
export const STEP = 1 / 120; // fixed physics step
export const MAX_BALL_SPEED = 2400;

// Flippers.
export const FLIPPER_LEN = 82;
export const FLIPPER_REST_LEFT = 0.56; // rad from +x, pointing down-right
export const FLIPPER_UP_LEFT = -0.5; // rad, pointing up-right
export const FLIPPER_REST_RIGHT = Math.PI - 0.56;
export const FLIPPER_UP_RIGHT = Math.PI + 0.5;
export const FLIPPER_SPEED = 26; // rad / s while swinging
export const FLIPPER_RETURN_SPEED = 9;

// Plunger / skill shot.
export const PLUNGE_MIN_VY = -950;
export const PLUNGE_MAX_VY = -2350;

// Ball save / kickback.
export const BALL_SAVE_SECONDS = 12;
export const KICKBACK_VY = -1150;

// Combo.
export const COMBO_WINDOW = 3.0;
export const COMBO_MAX = 5;

// Multiball / wizard.
export const LOCKS_FOR_MULTIBALL = 3;
export const JACKPOT_BASE = 250000;
export const WIZARD_SECONDS = 60;
export const WIZARD_JACKPOT = 1000000;

// Points (base, before combo / wizard multipliers).
export const PTS = {
  bumper: 1000,
  sling: 100,
  lane: 5000,
  dropTarget: 10000,
  ramp: 25000,
  spinner: 1000,
  lock: 50000,
  skill: [25000, 50000, 100000], // by lane N / E / B
  missionComplete: 100000,
  wizardComplete: 500000,
};

// Mission chain. Each mission names its goal; completing all five opens the
// wizard mode EVENT HORIZON.
export const MISSIONS = [
  { id: 'nebula', name: 'CHART THE NEBULA', goal: 'Light N · E · B lanes', target: 3 },
  { id: 'asteroid', name: 'ASTEROID BELT', goal: 'Drop all 3 asteroid targets', target: 3 },
  { id: 'comet', name: 'COMET RIDE', goal: 'Spin the comet spinner 10×', target: 10 },
  { id: 'ramps', name: 'RAMP RUNNER', goal: 'Ride each ramp 3×', target: 6 },
  { id: 'supernova', name: 'SUPERNOVA', goal: 'Lock 3 balls, start multiball', target: 3 },
];

// Palette — deep-space neon.
export const COLORS = {
  bg0: '#070312',
  bg1: '#12082e',
  bg2: '#1c0b45',
  rail: '#37e6ff',
  railDim: '#1b7f9e',
  magenta: '#ff3df0',
  gold: '#ffc53d',
  green: '#52ffa8',
  violet: '#8b5cf6',
  red: '#ff4d6d',
  white: '#f4f6ff',
  panel: 'rgba(10, 8, 32, 0.82)',
  panelLine: 'rgba(90, 220, 255, 0.35)',
};

// Table geometry, in table-local coordinates (0..TABLE_W, 0..TABLE_H).
// Walls are line segments; the top arch is a polyline from the right wall
// (y = 140) over the top to the left wall (y = 330). A full circle would
// bulge into the plunger lane and block launches, so the arch is drawn as
// an explicit curve that stays left of the lane until it meets the right
// wall above the divider top.
function archSegments() {
  const pts = [
    [592, 140], [520, 75], [430, 45], [300, 35], [170, 45], [80, 75],
    [30, 130], [12, 200], [8, 330],
  ];
  const segs = [];
  // The upper-left arc has a gap: the orbit exit. A ball rounding the top
  // drops through it into the lane / bumper area instead of circling forever.
  for (let i = 0; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    const inGap = mx < 150 && my < 230;
    if (!inGap) segs.push({ x1: pts[i][0], y1: pts[i][1], x2: pts[i + 1][0], y2: pts[i + 1][1], kind: 'wall' });
  }
  return segs;
}

export const GEOMETRY = {
  // Side walls below the arch (arch meets the walls at y = 330).
  walls: [
    { x1: 8, y1: 330, x2: 8, y2: 920, kind: 'wall' },
    // Outer backstop above the orbit exit: nothing leaves the table even
    // if a fast ball slips past the deflector.
    { x1: 8, y1: 60, x2: 8, y2: 330, kind: 'wall' },
    // Right wall runs from the arch (y = 140) down.
    { x1: 592, y1: 140, x2: 592, y2: 920, kind: 'wall' },
    // Plunger lane divider (right side): ball launches up this lane.
    { x1: 556, y1: 150, x2: 556, y2: 920, kind: 'wall' },
    ...archSegments(),
    // Orbit deflector: a ball leaving the top arch at the upper left
    // meets this rail moving down-left and is sent up-right, across the
    // rollover lanes and into the bumpers. Its top end meets the outer
    // backstop wall, so no ball can slip behind it.
    { x1: 8, y1: 60, x2: 140, y2: 200, kind: 'wall' },
    // Plunger rest: the ball waits on the plunger at the lane floor.
    { x1: 556, y1: 920, x2: 592, y2: 920, kind: 'wall' },
    // Outlane / inlane dividers.
    { x1: 70, y1: 690, x2: 70, y2: 852, kind: 'wall' },
    { x1: 530, y1: 690, x2: 530, y2: 852, kind: 'wall' },
    // Guides from the slingshots down to the flippers.
    { x1: 148, y1: 802, x2: 222, y2: 878, kind: 'wall' },
    { x1: 452, y1: 802, x2: 378, y2: 878, kind: 'wall' },
  ],
  // Pop bumpers: three nebula cores.
  bumpers: [
    { x: 200, y: 305, r: 26 },
    { x: 300, y: 258, r: 26 },
    { x: 400, y: 305, r: 26 },
  ],
  // Slingshots: triangles above the flippers.
  slings: [
    { x1: 118, y1: 742, x2: 192, y2: 742, x3: 152, y3: 802, side: 'left' },
    { x1: 408, y1: 742, x2: 482, y2: 742, x3: 448, y3: 802, side: 'right' },
  ],
  // Rollover lanes N / E / B under the arch.
  lanes: [
    { x: 185, y: 152, r: 19, letter: 'N', skill: 0 },
    { x: 290, y: 132, r: 19, letter: 'E', skill: 1 },
    { x: 390, y: 140, r: 19, letter: 'B', skill: 2 },
  ],
  // Asteroid drop targets on the left wall.
  dropTargets: [
    { x: 46, y: 428, r: 13 },
    { x: 46, y: 472, r: 13 },
    { x: 46, y: 516, r: 13 },
  ],
  // Comet spinner, right side.
  spinner: { x: 522, y: 452, len: 76 },
  // Ball-lock saucer on the left wall.
  lockSaucer: { x: 62, y: 208, r: 25 },
  // Flippers.
  flippers: {
    left: { px: 230, py: 862 },
    right: { px: 370, py: 862 },
  },
  // Plunger lane.
  plunger: { x: 574, topY: 150, restY: 884 },
  // Ramp mouths: entering a mouth while moving up attaches the ball to the
  // ramp path. Each path is a polyline the ball rides to the far side.
  ramps: {
    left: {
      mouth: { x: 138, y: 430, r: 30 },
      path: [
        [138, 430], [104, 330], [84, 220], [110, 130], [200, 84], [320, 66],
        [440, 84], [500, 130], [516, 210], [512, 300],
      ],
      exitVel: { x: -140, y: 420 },
    },
    right: {
      mouth: { x: 462, y: 430, r: 30 },
      path: [
        [462, 430], [496, 330], [516, 220], [490, 130], [400, 84], [280, 66],
        [160, 84], [100, 130], [88, 210], [88, 300],
      ],
      exitVel: { x: 140, y: 420 },
    },
  },
  // Kickback kicker in the left outlane.
  kickback: { x: 39, y: 878 },
  // Drain line: a ball whose center passes this y is lost.
  drainY: 936,
};
