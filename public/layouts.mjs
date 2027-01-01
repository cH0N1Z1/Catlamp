/* ------------------------------------------------------------------ */
/*  furniture layout — independent from the room shell                 */
/*  Positions are in the room's local space; x/z place the item, ry    */
/*  rotates it around its own origin.                                  */
/* ------------------------------------------------------------------ */

export const FURNITURE_LAYOUT = [
  { id: 'rug', type: 'rug', x: 0.4, z: 0.75, ry: 0, approach: null },
  { id: 'bed', type: 'bed', x: -4.15, z: -2.95, ry: 0, approach: [0, 2.78] },
  { id: 'desk', type: 'desk', x: 3.3, z: -4.12, ry: 0, approach: [-1.35, 1.97] },
  { id: 'deskDecor', type: 'deskDecor', x: 3.3, z: -4.12, ry: 0, approach: [-1.35, 1.97] },
  { id: 'lamp', type: 'lamp', x: 2.15, z: -4.38, ry: 0, approach: [-0.2, 2.23] },
  { id: 'stool', type: 'stool', x: 3.05, z: -2.55, ry: 0, approach: [0, 1.52] },
  { id: 'cushion', type: 'cushion', x: 0.9, z: -0.42, ry: 0, approach: [-1.48, 0.27] },
  { id: 'plant', type: 'plant', x: 4.85, z: 2.62, ry: 0, approach: [-1.3, 0.38] },
  { id: 'recordPlayer', type: 'recordPlayer', x: 4.55, z: 0.55, ry: 0, approach: null },
  { id: 'tv', type: 'tv', x: -3.0, z: -4.93, ry: 0, approach: null },
  { id: 'box', type: 'box', x: -2.5, z: 3.35, ry: 0, approach: [1.84, 0] },
];

/* Each theme gets its own room layout, so the five palettes are really
   five different rooms: a bedroom, a warm study, a stargazing corner,
   a sunlit bedroom/study and a little library. */
export const FURNITURE_LAYOUTS = {
  rain: FURNITURE_LAYOUT,

  lamp: [
    { id: 'rug', type: 'rug', x: 0.4, z: 1.25, ry: 0, approach: null },
    { id: 'desk', type: 'desk', x: -3.05, z: -4.12, ry: 0, approach: [-1.35, 1.97] },
    { id: 'deskDecor', type: 'deskDecor', x: -3.05, z: -4.12, ry: 0, approach: null },
    { id: 'lamp', type: 'lamp', x: -4.2, z: -4.38, ry: 0, approach: null },
    { id: 'stool', type: 'stool', x: -2.75, z: -2.55, ry: 0, approach: [0, 1.52] },
    { id: 'bookshelf', type: 'bookshelf', x: 2.7, z: -4.55, ry: 0, approach: [0, 1.25] },
    { id: 'armchair', type: 'armchair', x: 1.9, z: -1.0, ry: -0.3, approach: [0, 1.45] },
    { id: 'table', type: 'table', x: 3.6, z: -0.5, ry: 0, approach: [-1.4, 0.5] },
    { id: 'cushion', type: 'cushion', x: 0.85, z: 2.6, ry: 0, approach: null },
    { id: 'plant', type: 'plant', x: 4.9, z: 2.8, ry: 0, approach: [-1.2, 0.1] },
    { id: 'recordPlayer', type: 'recordPlayer', x: 4.5, z: 1.15, ry: 0, approach: null },
    { id: 'tv', type: 'tv', x: -5.93, z: -2.48, ry: Math.PI / 2, approach: null },
    { id: 'box', type: 'box', x: -2.6, z: 3.3, ry: 0, approach: [1.84, 0] },
  ],

  stars: [
    { id: 'rug', type: 'rug', x: 0.4, z: 1.1, ry: 0, approach: null },
    { id: 'armchair', type: 'armchair', x: -3.1, z: -1.6, ry: 0.6, approach: [0, 1.45] },
    { id: 'table', type: 'table', x: -0.9, z: 0.1, ry: 0, approach: [0, 1.3] },
    { id: 'telescope', type: 'telescope', x: 1.2, z: -3.8, ry: 0, approach: [0, 1.1] },
    { id: 'bookshelf', type: 'bookshelf', x: 4.25, z: -4.55, ry: 0, approach: [0, 1.25] },
    { id: 'lamp', type: 'floorLamp', x: -5.15, z: -0.2, ry: 0, approach: null },
    { id: 'cushion', type: 'cushion', x: 0.6, z: 0.6, ry: 0, approach: [1.5, 0] },
    { id: 'cushion2', type: 'cushion', x: 0.85, z: 1.98, ry: 0, approach: null },
    { id: 'plant', type: 'plant', x: -5.0, z: 2.6, ry: 0, approach: [1.2, 0.1] },
    { id: 'recordPlayer', type: 'recordPlayer', x: 4.5, z: 0.9, ry: 0, approach: null },
    { id: 'tv', type: 'tv', x: -5.93, z: 2.45, ry: Math.PI / 2, approach: null },
    { id: 'box', type: 'box', x: 4.15, z: 3.35, ry: 0, approach: [-1.84, 0] },
  ],

  morning: [
    { id: 'rug', type: 'rug', x: 0.4, z: 1.1, ry: 0, approach: null },
    { id: 'desk', type: 'desk', x: -4.4, z: 0.5, ry: Math.PI / 2, approach: [-1.35, 1.97] },
    { id: 'deskDecor', type: 'deskDecor', x: -4.4, z: 0.5, ry: Math.PI / 2, approach: null },
    { id: 'lamp', type: 'lamp', x: -4.66, z: 1.65, ry: 0, approach: null },
    { id: 'stool', type: 'stool', x: -3.0, z: 0.15, ry: 0, approach: [0, 1.52] },
    { id: 'bed', type: 'bed', x: 3.8, z: -2.6, ry: 0, approach: [0, 2.78] },
    { id: 'table', type: 'table', x: 0.85, z: 0.24, ry: 0, approach: [0, 1.3] },
    { id: 'cushion', type: 'cushion', x: 2.05, z: 2.48, ry: 0, approach: null },
    { id: 'plant', type: 'plant', x: 5.05, z: 2.8, ry: 0, approach: [-1.2, 0.1] },
    { id: 'recordPlayer', type: 'recordPlayer', x: -0.8, z: -3.6, ry: 0, approach: null },
    { id: 'tv', type: 'tv', x: -0.8, z: -4.93, ry: 0, approach: null },
    { id: 'box', type: 'box', x: -2.55, z: 3.45, ry: 0, approach: [1.84, 0] },
  ],

  shelf: [
    { id: 'rug', type: 'rug', x: 0.4, z: 1.6, ry: 0, approach: null },
    { id: 'bookshelf', type: 'bookshelf', x: -2.6, z: -4.55, ry: 0, approach: [0, 1.25] },
    { id: 'bookshelf2', type: 'bookshelf', x: -5.65, z: -1.2, ry: Math.PI / 2, approach: [0, 1.25] },
    { id: 'armchair', type: 'armchair', x: 0.2, z: -1.5, ry: 0.2, approach: [0, 1.45] },
    { id: 'table', type: 'table', x: 2.4, z: -0.6, ry: 0, approach: [-0.4, 1.35] },
    { id: 'lamp', type: 'floorLamp', x: -1.9, z: -1.6, ry: 0, approach: null },
    { id: 'cushion', type: 'cushion', x: 0.7, z: 2.0, ry: 0, approach: null },
    { id: 'plant', type: 'plant', x: -4.9, z: 3.4, ry: 0, approach: [1.2, 0.1] },
    { id: 'recordPlayer', type: 'recordPlayer', x: 4.55, z: 1.1, ry: 0, approach: null },
    { id: 'tv', type: 'tv', x: -5.93, z: 2.6, ry: Math.PI / 2, approach: null },
    { id: 'box', type: 'box', x: 3.7, z: 3.35, ry: 0, approach: [-1.84, 0] },
  ],
};

export function layoutFor(themeId) {
  return FURNITURE_LAYOUTS[themeId] || FURNITURE_LAYOUT;
}

/* Wall-mounted windows: now ordinary furniture that can be moved along any
   wall, copied or stored away. These are each theme's default positions. */
export const WINDOW_SPECS = {
  rain:    { wall: 'left', a: -2.55, y: 4.28, w: 2.75, h: 2.15 },
  lamp:    { wall: 'left', a: 2.2,   y: 4.35, w: 3.2,  h: 2.1 },
  stars:   { wall: 'back', a: 0.2,   y: 4.05, w: 3.6,  h: 2.55 },
  morning: { wall: 'left', a: 0.5,   y: 4.35, w: 3.4,  h: 2.2 },
  shelf:   { wall: 'back', a: 3.7,   y: 4.55, w: 2.0,  h: 1.75 },
};

export function windowPlacement(themeId) {
  const spec = WINDOW_SPECS[themeId] || WINDOW_SPECS.rain;
  const left = spec.wall === 'left';
  return {
    id: 'window', type: 'window',
    x: left ? -5.93 : spec.a,
    z: left ? spec.a : -4.93,
    ry: left ? Math.PI / 2 : 0,
    y: spec.y, w: spec.w, h: spec.h,
    approach: null,
  };
}

/* Collision volumes measured from the actual built meshes in furniture.js.
   Each main volume spans the ground-level silhouette; `topY` is the height of
   the solid body (used to stop airborne cats from sliding through its side),
   and `parts` adds taller sub-volumes such as chair backs, armrests and table
   props. cx/cz are optional local offsets from the furniture group origin. */
export const FURNITURE_FOOTPRINTS = {
  bed: {
    shape: 'box', hx: 1.58, hz: 1.885, cz: -0.065, topY: 1.09,
    parts: [
      { shape: 'box', hx: 1.56, hz: 0.12, cz: -1.83, topY: 1.78 }, // headboard
      { shape: 'box', hx: 1.56, hz: 0.09, cz: 1.73, topY: 0.68 },  // footboard
      { shape: 'box', hx: 0.91, hz: 0.43, cz: -1.07, topY: 1.24 }, // pillow
    ],
  },
  desk: { shape: 'box', hx: 1.80, hz: 0.775, topY: 1.81 },
  deskDecor: {
    shape: 'box', hx: 0.50, hz: 0.36, cx: -0.18, cz: -0.22, topY: 2.2, pad: 0.22,
    parts: [
      { shape: 'circle', r: 0.16, cx: 1.25, cz: 0.30, topY: 2.18, pad: 0.22 }, // mug
    ],
  },
  lamp: { shape: 'circle', r: 0.34, topY: 3.3, pad: 0.22 }, // desk lamp above the desk
  stool: { shape: 'circle', r: 0.56, topY: 1.31 },
  cushion: { shape: 'circle', r: 0.58, topY: 0.25 },
  plant: { shape: 'circle', r: 0.46, topY: 0.68 },
  box: { shape: 'box', hx: 0.80, hz: 0.60, topY: 1.02 },
  bookshelf: { shape: 'box', hx: 1.43, hz: 0.31, topY: 3.50 },
  armchair: {
    shape: 'box', hx: 1.03, hz: 0.825, cz: -0.0475, topY: 0.97,
    parts: [
      { shape: 'box', hx: 0.98, hz: 0.19, cz: -0.68, topY: 2.14 }, // backrest
      { shape: 'box', hx: 0.15, hz: 0.75, cx: -0.88, topY: 1.45 }, // left arm
      { shape: 'box', hx: 0.15, hz: 0.75, cx: 0.88, topY: 1.45 },  // right arm
    ],
  },
  table: {
    shape: 'circle', r: 0.82, topY: 1.31,
    parts: [
      { shape: 'box', hx: 0.30, hz: 0.24, cx: 0.23, cz: -0.38, topY: 1.50, pad: 0.22 }, // books
      { shape: 'circle', r: 0.16, cx: -0.38, cz: -0.36, topY: 1.58, pad: 0.22 },         // mug
    ],
  },
  telescope: { shape: 'box', hx: 0.30, hz: 0.45, cz: -0.20, topY: 1.10 },
  floorLamp: { shape: 'circle', r: 0.40, topY: 0.40 },
  recordPlayer: { shape: 'box', hx: 0.77, hz: 0.675, cz: 0.01, topY: 0.86 },
};

/* Where a paper pet can sit/perch on a piece of furniture.
   Local coordinates; y is the top surface of the seat/mattress. */
export const FURNITURE_SURFACES = {
  desk: { x: 0.35, y: 1.868, z: 0.32, scale: 1 },
  table: { x: 0, y: 1.34, z: 0.17, scale: 1 },
  bed: { x: 0, y: 1.09, z: 0.42, scale: 1 },
  armchair: { x: 0, y: 0.98, z: 0.12, scale: 1 },
  stool: { x: 0, y: 1.315, z: 0, scale: 1 },
  cushion: { x: 0, y: 0.25, z: 0, scale: 1 },
};

/* Walkable top area of each climbable surface (local coords, cat centre must
   stay inside). y matches FURNITURE_SURFACES so the cat can roam on top. */
export const FURNITURE_TOP_AREAS = {
  desk: { shape: 'box', hx: 1.70, hz: 0.70, cx: 0.0, cz: 0.0, y: 1.868 },
  table: { shape: 'circle', r: 0.78, cx: 0.0, cz: 0.05, y: 1.34 },
  bed: { shape: 'box', hx: 1.22, hz: 1.00, cx: 0.0, cz: 0.50, y: 1.09 },
  armchair: { shape: 'box', hx: 0.65, hz: 0.50, cx: 0.0, cz: 0.10, y: 0.98 },
  stool: { shape: 'circle', r: 0.42, cx: 0.0, cz: 0.0, y: 1.315 },
  cushion: { shape: 'circle', r: 0.30, cx: 0.0, cz: 0.0, y: 0.25 },
};

