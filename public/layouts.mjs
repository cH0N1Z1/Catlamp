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
    { id: 'recordPlayer', type: 'recordPlayer', x: 4.55, z: 1.1, ry: 0, approach: null },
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
    { id: 'box', type: 'box', x: 3.7, z: 3.35, ry: 0, approach: [-1.84, 0] },
  ],
};

export function layoutFor(themeId) {
  return FURNITURE_LAYOUTS[themeId] || FURNITURE_LAYOUT;
}

/* Footprints are only used by the walkable-floor logic. Furniture still
   has no idea where the room is; scene.js asks for these obstacles. */
export const FURNITURE_FOOTPRINTS = {
  bed: { shape: 'box', hx: 1.58, hz: 1.95 },
  desk: { shape: 'box', hx: 1.85, hz: 0.82 },
  stool: { shape: 'circle', r: 0.75 },
  cushion: { shape: 'circle', r: 0.75 },
  plant: { shape: 'circle', r: 0.65 },
  box: { shape: 'box', hx: 1.05, hz: 0.86 },
  bookshelf: { shape: 'box', hx: 1.5, hz: 0.45 },
  armchair: { shape: 'box', hx: 1.1, hz: 1.0 },
  table: { shape: 'circle', r: 0.9 },
  telescope: { shape: 'circle', r: 0.6 },
  floorLamp: { shape: 'circle', r: 0.5 },
  recordPlayer: { shape: 'circle', r: 0.62 },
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

