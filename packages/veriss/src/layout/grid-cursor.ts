// Where Chromium's auto-placement cursor (Blink, GridPlacement::AutoPlacementCursor) puts grid items. It follows Grid
// §8.5 but for one shortcut: leaving a row, it may go straight to the end of the item over that row that ends first,
// past rows in which the item being placed fits, when what blocked it is an item the cursor has not reached yet.
// place() compares its own answer (the specification's) with this one, and does not model a grid where they differ.
//
// Terms as in Blink: the major axis is the one grid-auto-flow names (rows for `row`), the minor axis the other. An item
// has a line on an axis (counted from 0) or none (auto-placed there), and a span.
export interface CursorItem { major?: number | undefined; minor?: number | undefined; majorSpan: number; minorSpan: number }
export interface Position { major: number; minor: number }
interface Placed extends Position { majorEnd: number; minorEnd: number }

const before = (a: Position, b: Position) => a.major !== b.major ? a.major < b.major : a.minor < b.minor;
/** From this position on, nothing overlaps the item. */
const lastOverlap = (item: Placed): Position => ({ major: item.majorEnd - 1, minor: item.minorEnd });

class Cursor {
  major = 0;
  minor = 0;
  private next = 0;
  private overlapping: Placed[] = [];
  private jump = true;
  private readonly placed: Placed[];
  constructor(placed: Placed[]) { this.placed = placed; }

  /** The items over the current major line, the one that ends first at the front. */
  private update(): void {
    while (this.overlapping.length) {
      const last = lastOverlap(this.overlapping[0]);
      if (before(this, last)) break;
      if (this.major === last.major) this.jump = false;
      this.overlapping.shift();
    }
    for (; this.next < this.placed.length && !before(this, this.placed[this.next]); this.next++) {
      const item = this.placed[this.next], last = lastOverlap(item);
      if (this.major <= last.major) this.jump = false;
      if (!before(this, last)) continue;
      this.overlapping.push(item);
      this.overlapping.sort((a, b) => a.majorEnd - b.majorEnd || a.minorEnd - b.minorEnd);
    }
  }
  toMinor(line: number): void {
    if (line < this.minor) this.major++;
    this.minor = line;
  }
  private toNextMajor(minorMoves: boolean): void {
    this.major = this.jump && this.overlapping.length ? this.overlapping[0].majorEnd : this.major + 1;
    if (minorMoves) this.minor = 0;
    this.jump = true;
  }
  /** Moves to the first position the item fits at. The caller has already placed it: it does fit somewhere. */
  fit(item: CursorItem, minorCount: number): void {
    const minorMoves = item.minor === undefined;
    const lastStart = item.major !== undefined ? minorCount : minorCount - item.minorSpan;
    let minor = 0;
    const leave = () => minor > lastStart || (!minorMoves && minor !== this.minor);
    const pass = (items: readonly Placed[], from: number) => {
      for (let i = from; i < items.length && !leave(); i++) {
        const other = items[i];
        if (minor < other.minorEnd && other.minor < minor + item.minorSpan && this.major < other.majorEnd && other.major < this.major + item.majorSpan) minor = other.minorEnd;
      }
      if (leave()) this.toNextMajor(minorMoves);
      else if (minor === this.minor) return true;
      else this.toMinor(minor);
      return false;
    };
    if (this.minor > lastStart) this.toNextMajor(minorMoves);
    do { this.update(); minor = this.minor; } while (!pass(this.overlapping, 0) || !pass(this.placed, this.next));
  }
  insert(item: CursorItem): Position {
    const position = { major: this.major, minor: this.minor };
    this.placed.splice(this.next, 0, { ...position, majorEnd: this.major + item.majorSpan, minorEnd: this.minor + item.minorSpan });
    this.toMinor(this.minor + item.minorSpan);
    this.update();
    return position;
  }
}

/** Chromium's position of each item, in the order given (document order). */
export function chromiumPositions(items: readonly CursorItem[], minorCount: number, dense: boolean): Position[] {
  const positions = new Map<CursorItem, Position>(), placed: Placed[] = [];
  for (const item of items) if (item.major !== undefined && item.minor !== undefined) {
    const position = { major: item.major, minor: item.minor };
    positions.set(item, position);
    placed.push({ ...position, majorEnd: item.major + item.majorSpan, minorEnd: item.minor + item.minorSpan });
  }
  placed.sort((a, b) => a.major - b.major || a.minor - b.minor);
  const ends = new Map<number, number>();
  for (const item of items) if (item.major !== undefined && item.minor === undefined) {
    const cursor = new Cursor(placed);
    cursor.major = item.major;
    if (!dense) cursor.minor = ends.get(item.major) ?? 0;
    cursor.fit(item, minorCount);
    const position = cursor.insert(item);
    ends.set(item.major, position.minor + item.minorSpan);
    positions.set(item, position);
  }
  let cursor = new Cursor(placed);
  for (const item of items) if (item.major === undefined) {
    if (dense) cursor = new Cursor(placed);
    if (item.minor !== undefined) cursor.toMinor(item.minor);
    cursor.fit(item, minorCount);
    positions.set(item, cursor.insert(item));
  }
  return items.map(item => positions.get(item)!);
}
