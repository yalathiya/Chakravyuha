export const TAU = Math.PI * 2;

/** Normalise an angle to [0, TAU). */
export function norm(a: number): number {
  const r = a % TAU;
  return r < 0 ? r + TAU : r;
}

/** Signed shortest angular difference b - a, in (-PI, PI]. */
export function angDiff(a: number, b: number): number {
  let d = norm(b) - norm(a);
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}

export function angDist(a: number, b: number): number {
  return Math.abs(angDiff(a, b));
}

/** Euclidean distance between two polar points. */
export function polarDist(r1: number, a1: number, r2: number, a2: number): number {
  const dx = r1 * Math.cos(a1) - r2 * Math.cos(a2);
  const dy = r1 * Math.sin(a1) - r2 * Math.sin(a2);
  return Math.hypot(dx, dy);
}

export function toXY(r: number, a: number): { x: number; y: number } {
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
}
