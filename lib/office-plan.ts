/**
 * An imagined office, as a tile map. All numbers are the art's own pixels, drawn
 * by scripts/office/draw_office.mjs: move furniture there and bounds here together.
 */
export const officeView = { width: 372, height: 272 } as const;
export type Point = readonly [number, number];
type Box = readonly [number, number, number, number];
export type OfficeFacing = "down" | "left" | "right" | "up";
type Stop = {
  id: string;
  /** The room's name, exactly as the copy has it. */
  label: string;
  /** The room as drawn, wall included. */
  box: Box;
  /** The floor the man has to be standing on to be in the room. */
  floor: Box;
  /** Where a click sends him, at his feet, and which way he then faces. */
  point: Point; facing: OfficeFacing;
};

export const officeStops = [
  { id: "now", label: "886 Studios", box: [4, 4, 84, 112], floor: [4, 36, 84, 80], point: [44, 80], facing: "up" },
  { id: "accelerator", label: "Building 886 Launchpad", box: [92, 4, 100, 112], floor: [92, 36, 100, 80], point: [140, 76], facing: "up" },
  { id: "founders", label: "Finding founders", box: [196, 4, 84, 112], floor: [196, 36, 84, 80], point: [216, 92], facing: "up" },
  { id: "community", label: "Community & content", box: [284, 4, 84, 112], floor: [284, 36, 84, 80], point: [328, 96], facing: "left" },
  { id: "research", label: "Contrary Research", box: [4, 152, 112, 112], floor: [4, 184, 112, 80], point: [56, 216], facing: "left" },
  { id: "slug", label: "Slug Fund Investment Group", box: [120, 152, 96, 112], floor: [120, 184, 96, 80], point: [172, 216], facing: "left" },
  { id: "side", label: "Korobra Capital & side projects", box: [220, 152, 88, 112], floor: [220, 184, 88, 80], point: [260, 204], facing: "left" },
  { id: "about", label: "About me", box: [312, 152, 56, 112], floor: [312, 184, 56, 80], point: [340, 208], facing: "left" },
] as const satisfies readonly Stop[];

/** Where he stands when the page opens: just inside the 886 Studios door. */
export const officeStart: Point = [44, 104];

export type OfficeStopId = (typeof officeStops)[number]["id"];
export type OfficeStop = (typeof officeStops)[number];

/** Things in a room that are also links in its copy, and people to talk to. Standing at `reach` offers them. */
export const OFFICE_PORTFOLIO = "https://www.886studios.com/portfolio";
const TEAM = "https://www.886studios.com/team";
type OfficeObject = { id: string; room: OfficeStopId; label: string; href?: string; box: Box; reach: Box; person?: boolean; talkAt?: Point };
// A guest can be approached from any free side. Center the conversation on their
// feet, so someone in the next row does not steal it just because their art overlaps.
function guest(id: string, label: string, box: Box, href?: string): OfficeObject {
  const [x, y, width, height] = box;
  return { id, label, room: "accelerator", box, href, person: true, reach: [x + width / 2 - 18, y + height - 20, 36, 36] };
}
export const officeObjects: readonly OfficeObject[] = [
  { id: "desk", room: "now", label: "886 Studios", href: "https://www.886studios.com/", box: [30, 37, 40, 33], reach: [30, 70, 40, 16] },
  guest("patryk", "Patryk Chojecki", [119, 53, 16, 17], `${TEAM}/patryk`),
  guest("max", "Max Hsieh", [105, 53, 16, 17], `${TEAM}/max`),
  guest("jameson", "Jameson Hsu", [147, 53, 16, 17], `${TEAM}/jameson`),
  guest("chris", "Chris Wang", [161, 53, 16, 17], `${TEAM}/chris`),
  guest("jimmy", "Jimmy Huang, PicPet", [147, 73, 16, 17], "https://www.886studios.com/portfolio/o3o-labs"),
  guest("ginny", "Ginny", [105, 73, 16, 17]),
  guest("freya", "Freya", [119, 73, 16, 17]),
  guest("kai", "Kai Huang, Guitar Hero", [128, 30, 16, 22], `${TEAM}/kai`),
  guest("kevin", "Kevin Lin, Twitch", [144, 30, 16, 22], `${TEAM}/kevin-lin`),
  { id: "pitch", room: "accelerator", label: "886 Launchpad", href: "https://886studios.com/programs", box: [106, 6, 72, 26], reach: [160, 39, 12, 22] },
  { id: "founder-chat", room: "founders", label: "Founders", href: OFFICE_PORTFOLIO, box: [263, 52, 16, 21], reach: [246, 80, 34, 16], person: true },
  { id: "founder-1", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [336, 39, 16, 19], reach: [330, 70, 14, 10], person: true },
  { id: "founder-2", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [350, 39, 16, 19], reach: [358, 61, 10, 14], person: true },
  { id: "founder-3", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [288, 52, 16, 22], reach: [286, 75, 20, 12], person: true },
  { id: "founder-4", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [304, 60, 16, 22], reach: [306, 83, 22, 14], person: true },
  { id: "founder-5", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [286, 72, 16, 22], reach: [284, 95, 20, 12], person: true },
  { id: "founder-6", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [332, 62, 16, 22], reach: [332, 85, 16, 12], person: true },
  { id: "founder-7", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [350, 62, 16, 22], reach: [349, 85, 19, 12], person: true },
  { id: "founder-8", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [284, 49, 16, 17], reach: [284, 76, 22, 10], person: true },
  { id: "founder-9", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [312, 49, 16, 17], reach: [312, 71, 18, 8], person: true },
  { id: "founder-10", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [324, 48, 16, 22], reach: [326, 72, 14, 8], person: true },
  { id: "founder-11", room: "community", label: "Founders", href: OFFICE_PORTFOLIO, box: [353, 74, 15, 22], reach: [350, 98, 18, 10], person: true },
  // Talk across the counter, well away from the bartender's feet.
  { id: "bartender", room: "community", label: "Bartender", box: [296, 24, 16, 24], reach: [296, 76, 8, 8], person: true, talkAt: [300, 80] },
  { id: "residency", room: "community", label: "Launch Station", href: "https://www.886studios.com/launch-station", box: [286, 31, 38, 29], reach: [325, 52, 10, 12] },
  { id: "shield", room: "research", label: "Shield AI", href: "https://research.contrary.com/company/shield-ai", box: [5, 162, 45, 27], reach: [4, 189, 47, 12] },
  { id: "spacex", room: "research", label: "SpaceX", href: "https://research.contrary.com/company/spacex", box: [74, 162, 41, 27], reach: [73, 189, 43, 12] },
  { id: "turo", room: "research", label: "Turo", href: "https://research.contrary.com/company/turo", box: [12, 198, 32, 30], reach: [45, 204, 18, 24] },
  { id: "chime", room: "research", label: "Chime", href: "https://research.contrary.com/company/chime/", box: [83, 208, 24, 20], reach: [76, 229, 38, 15] },
  { id: "hive", room: "research", label: "Hive", href: "https://research.contrary.com/company/hive", box: [10, 232, 30, 14], reach: [4, 246, 44, 18] },
  { id: "code", room: "side", label: "See my coding projects", href: "/projects", box: [274, 179, 28, 33], reach: [262, 190, 8, 22] },
  { id: "notebooks", room: "side", label: "Read my writing", href: "/writing", box: [224, 218, 36, 26], reach: [259, 212, 16, 14] },
];

/** Pieces of the art with a second state, shown while he stands within `reach`. */
export const officeScreens: readonly { id: string; box: Box; reach: Box }[] = [
  { id: "desk", box: [43, 38, 14, 11], reach: [30, 70, 40, 16] },
  { id: "scan", box: [211, 56, 10, 6], reach: [196, 78, 46, 16] },
  { id: "book", box: [129, 187, 26, 10], reach: [158, 192, 14, 30] },
  { id: "tape", box: [185, 187, 26, 10], reach: [172, 192, 12, 30] },
  { id: "code", box: [281, 180, 14, 10], reach: [262, 190, 8, 22] },
  { id: "shield", box: [4, 168, 52, 20], reach: [4, 189, 47, 12] },
  { id: "spacex", box: [72, 168, 46, 20], reach: [73, 189, 43, 12] },
  { id: "turo", box: [12, 186, 32, 20], reach: [45, 204, 18, 24] },
  { id: "chime", box: [74, 190, 42, 20], reach: [76, 229, 38, 15] },
  { id: "hive", box: [8, 220, 34, 20], reach: [4, 246, 44, 18] },
];

type OfficeDetail = { id: string; room: OfficeStopId; kind: "screen" | "frame" | "window"; box: Box; reach: Box };
const screenDetail = (id: string, room: OfficeStopId): OfficeDetail => ({ ...officeScreens.find(item => item.id === id)!, room, kind: "screen" });

// Reactions sit on existing artwork; reach is the floor space in front of it.
export const officeDetails: readonly OfficeDetail[] = [
  screenDetail("desk", "now"), screenDetail("scan", "founders"),
  screenDetail("book", "slug"), screenDetail("tape", "slug"), screenDetail("code", "side"),
  { id: "korobra", room: "side", kind: "screen", box: [228, 178, 18, 12], reach: [250, 188, 18, 30] },
  { id: "tv", room: "about", kind: "screen", box: [315, 174, 14, 11], reach: [330, 190, 16, 30] },
  { id: "studios-sign", room: "now", kind: "frame", box: [23, 6, 42, 23], reach: [74, 58, 14, 20] },
  { id: "pitch", room: "accelerator", kind: "frame", box: [107, 7, 70, 24], reach: [130, 36, 48, 26] },
  { id: "cafe-window", room: "founders", kind: "window", box: [253, 9, 22, 17], reach: [246, 80, 34, 12] },
  { id: "pipeline", room: "founders", kind: "frame", box: [228, 8, 20, 19], reach: [226, 78, 20, 16] },
  { id: "bar-shelves", room: "community", kind: "frame", box: [287, 22, 34, 13], reach: [324, 72, 14, 16] },
  { id: "library-left", room: "research", kind: "frame", box: [6, 163, 43, 25], reach: [4, 189, 47, 12] },
  { id: "library-right", room: "research", kind: "frame", box: [75, 163, 39, 25], reach: [73, 189, 43, 12] },
  { id: "market-wall", room: "slug", kind: "frame", box: [126, 158, 30, 16], reach: [120, 184, 42, 11] },
  { id: "project-frame", room: "side", kind: "frame", box: [230, 158, 18, 16], reach: [222, 184, 34, 6] },
  { id: "study-window", room: "about", kind: "window", box: [354, 159, 10, 14], reach: [336, 184, 31, 15] },
];

// Where a person can stand: floors, the corridor, and the doorways between them.
export const officeFloors: readonly Box[] = [
  ...officeStops.map(stop => stop.floor),
  [4, 120, 364, 32],
  [36, 116, 16, 4], [132, 116, 16, 4], [228, 116, 16, 4], [316, 116, 16, 4],
  [52, 152, 16, 32], [164, 152, 16, 32], [252, 152, 16, 32], [332, 152, 16, 32],
];
// The furniture's footprints and the people's feet, as drawn.
export const officeFurniture: readonly Box[] = [
  [8, 34, 16, 32], [30, 48, 40, 22], [72, 44, 12, 10], [62, 78, 12, 14], [58, 91, 20, 14], [62, 101, 12, 12], [116, 36, 14, 18],
  [107, 62, 26, 14], [149, 62, 26, 14], [107, 82, 26, 14], [149, 82, 26, 14],
  [198, 38, 34, 22], [206, 62, 20, 14], [235, 62, 12, 14], [247, 62, 18, 16], [265, 62, 12, 14], [265, 46, 12, 10], [200, 104, 12, 10],
  [130, 48, 12, 5], [146, 48, 12, 5],
  [286, 38, 38, 22], [336, 40, 30, 20], [344, 60, 14, 9], [288, 60, 8, 10], [302, 60, 8, 10], [316, 60, 8, 10],
  [290, 70, 12, 5], [306, 78, 12, 5], [288, 90, 12, 5], [334, 80, 12, 5], [352, 80, 12, 5], [326, 66, 12, 5], [355, 92, 12, 5],
  [10, 130, 12, 10], [350, 130, 12, 10],
  [5, 153, 45, 36], [70, 153, 45, 36], [12, 204, 32, 24], [83, 208, 24, 20], [10, 234, 30, 10], [46, 232, 24, 16],
  [126, 196, 32, 22], [182, 196, 32, 22], [134, 224, 68, 18],
  [224, 190, 26, 22], [231, 208, 12, 14], [274, 190, 28, 22], [282, 208, 12, 14], [224, 226, 36, 18], [261, 228, 12, 14],
  [314, 186, 16, 16], [350, 186, 16, 24], [324, 224, 24, 20], [352, 232, 12, 14],
];

const within = (x: number, y: number, [left, top, width, height]: Box) => x >= left && x <= left + width && y >= top && y <= top + height;
const HALF_WIDTH = 5, FOOT_DEPTH = 3;

/** Can he stand with his feet here? His feet take up a small patch of floor. */
export function officeCanStand(x: number, y: number) {
  const left = x - HALF_WIDTH, right = x + HALF_WIDTH, top = y - FOOT_DEPTH;
  const corners = [[left, top], [right, top], [left, y], [right, y], [x, top], [x, y]];
  return corners.every(([a, b]) => officeFloors.some(box => within(a, b, box)) && !officeFurniture.some(box => within(a, b, box)));
}

export const officeRoomAt = (x: number, y: number) => officeStops.find(stop => within(x, y, stop.floor))?.id ?? null;
export function officeObjectAt(x: number, y: number) {
  const room = officeRoomAt(x, y);
  let nearest: OfficeObject | null = null, distance = Infinity;
  for (const item of officeObjects) {
    if (item.room !== room || !within(x, y, item.reach)) continue;
    const [left, top, width, height] = item.box;
    const [reachX, reachY, reachWidth, reachHeight] = item.reach;
    const point: Point = item.talkAt ?? (item.person ? [left + width / 2, top + height - 2] : [reachX + reachWidth / 2, reachY + reachHeight / 2]);
    const away = (x - point[0]) ** 2 + (y - point[1]) ** 2;
    if (away < distance) { nearest = item; distance = away; }
  }
  return nearest;
}
export const officeScreenAt = (x: number, y: number) => officeScreens.find(item => within(x, y, item.reach))?.id ?? null;

const facingDirection = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;

/** Looking toward something nearby wakes it; turning away lets it rest. */
export function officeDetailAt(x: number, y: number, facing: OfficeFacing) {
  const room = officeRoomAt(x, y);
  const [dx, dy] = facingDirection[facing];
  let nearest: string | null = null, distance = Infinity;
  for (const item of officeDetails) {
    if (item.room !== room || !within(x, y, item.reach)) continue;
    const [a, b, w, h] = item.box;
    const across = a + w / 2 - x, ahead = b + h / 2 - y;
    const toward = across * dx + ahead * dy;
    if (toward <= 0 || Math.abs(across * dy - ahead * dx) > toward * 2 + 8) continue;
    const [left, top, width, height] = item.reach;
    const away = (x - left - width / 2) ** 2 + (y - top - height / 2) ** 2;
    if (away < distance) { nearest = item.id; distance = away; }
  }
  return nearest;
}

// Keep the two-pixel grid, adding a centre line wherever the space left
// for his feet between furniture or a wall is too narrow for a grid line.
const CELL = 2, TURN = 48; // Costs are in half pixels.
function gridAxis(axis: 0 | 1, size: number, before: number, after: number) {
  const lines = new Set(Array.from({ length: Math.floor(size / CELL) + 1 }, (_, i) => i * CELL));
  const starts = [...officeFloors.map(box => box[axis]), ...officeFurniture.map(box => box[axis] + box[axis + 2])];
  const ends = new Set([...officeFloors.map(box => box[axis] + box[axis + 2]), ...officeFurniture.map(box => box[axis])]);
  for (const start of starts) {
    for (let gap = 1; gap <= CELL; gap++) {
      if (ends.has(start + before + gap + after)) lines.add(start + before + gap / 2);
    }
  }
  return [...lines].sort((a, b) => a - b);
}
const columns = gridAxis(0, officeView.width, HALF_WIDTH, HALF_WIDTH);
const rows = gridAxis(1, officeView.height, FOOT_DEPTH, 0);
const COLUMNS = columns.length, ROWS = rows.length;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
let walkable: boolean[] | undefined;

// The floor and furniture edges are integral. Check each edge and the space between edges.
function clearRun([x, y]: Point, [a, b]: Point) {
  if (x !== a && y !== b) return false;
  const start = x === a ? y : x, end = x === a ? b : a;
  for (let i = Math.floor(Math.min(start, end) * 2) + 1; i < Math.max(start, end) * 2; i++) {
    if (!officeCanStand(x === a ? x : i / 2, x === a ? i / 2 : y)) return false;
  }
  return true;
}

function nearestCell(point: Point) {
  const free = walkable!;
  const [x, y] = point;
  const closest = (lines: number[], at: number) => lines.reduce((best, line, i) => Math.abs(line - at) < Math.abs(lines[best] - at) ? i : best, 0);
  const col = closest(columns, x), rowAt = closest(rows, y);
  for (const [dx, dy] of [[0, 0], ...STEPS, [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const column = col + dx, row = rowAt + dy;
    if (!free[row * COLUMNS + column]) continue;
    const cell: Point = [columns[column], rows[row]];
    for (const turn of [[cell[0], y], [x, cell[1]]] as const) {
      if (officeCanStand(...turn) && clearRun(point, turn) && clearRun(turn, cell)) return { column, row, turn };
    }
  }
  return null;
}

/** The way from one spot to another: only straight runs, and as few turns as it can. */
export function officeRoute(from: Point, to: Point): Point[] | null {
  if (!officeCanStand(...from) || !officeCanStand(...to)) return null;
  if (from[0] === to[0] && from[1] === to[1]) return [from];
  walkable ??= Array.from({ length: COLUMNS * ROWS }, (_, at) => officeCanStand(columns[at % COLUMNS], rows[Math.floor(at / COLUMNS)]));
  const free = walkable;
  const start = nearestCell(from), end = nearestCell(to);
  if (!start || !end) return null;
  const state = (column: number, row: number, direction: number) => (row * COLUMNS + column) * 4 + direction;
  const costs = new Map<number, number>(), parents = new Map<number, number>();
  const buckets: number[][] = [];
  STEPS.forEach((_, direction) => { const key = state(start.column, start.row, direction); costs.set(key, 0); (buckets[0] ??= []).push(key); });
  let found = -1;
  for (let cost = 0; cost < buckets.length && found < 0; cost++) {
    for (const key of buckets[cost] ?? []) {
      if (costs.get(key) !== cost) continue;
      const direction = key % 4, cell = Math.floor(key / 4), column = cell % COLUMNS, row = Math.floor(cell / COLUMNS);
      if (column === end.column && row === end.row) { found = key; break; }
      STEPS.forEach(([dx, dy], turn) => {
        const nextColumn = column + dx, nextRow = row + dy;
        if (nextColumn < 0 || nextColumn >= COLUMNS || nextRow < 0 || nextRow >= ROWS || !free[nextRow * COLUMNS + nextColumn]) return;
        const length = Math.abs(columns[nextColumn] - columns[column]) + Math.abs(rows[nextRow] - rows[row]);
        const nextKey = state(nextColumn, nextRow, turn), total = cost + length * 2 + (turn === direction ? 0 : TURN);
        if (total < (costs.get(nextKey) ?? Infinity)) { costs.set(nextKey, total); parents.set(nextKey, key); (buckets[total] ??= []).push(nextKey); }
      });
    }
  }
  if (found < 0) return null;
  const cells: Point[] = [];
  for (let key: number | undefined = found; key !== undefined; key = parents.get(key)) {
    const cell = Math.floor(key / 4);
    cells.unshift([columns[cell % COLUMNS], rows[Math.floor(cell / COLUMNS)]]);
  }
  const points: Point[] = [from, start.turn, ...cells, end.turn, to];
  const distinct = points.filter((point, index) => !index || point[0] !== points[index - 1][0] || point[1] !== points[index - 1][1]);
  const route = distinct.filter((point, index) => {
    const before = distinct[index - 1], after = distinct[index + 1];
    return !before || !after || !((before[0] === point[0] && point[0] === after[0]) || (before[1] === point[1] && point[1] === after[1]));
  });
  return route.every((point, index) => !index || clearRun(route[index - 1], point)) ? route : null;
}
