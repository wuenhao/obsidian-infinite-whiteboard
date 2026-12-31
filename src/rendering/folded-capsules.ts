import type { Point } from "../model/types";

// Blink repeatedly materializes long mutable paths after arc/line transitions.
// Only use this grouping on tested Chromium hosts. WebKit changes the raster
// of historical arcs when addPath boundaries change, so retain its exact layout.
const packCapsules = typeof window !== "undefined" && "chrome" in window && !("WebKitPoint" in window);

const emitters = [appendDisks, appendBridges];

export function appendFoldedCapsules(
  target: Path2D, samples: readonly Point[], radii: readonly number[], indices: readonly number[],
  allowPacking = packCapsules
): void {
  // Preserve the original subpath order, including across pack boundaries.
  // Reordering disks and bridges changes antialiasing on tightly folded ink.
  const pack = allowPacking && indices.length >= 16 && typeof target.addPath === "function";
  for (const emit of emitters) {
    if (!pack) {
      emit(target, samples, radii, indices, 0, indices.length);
      continue;
    }
    for (let start = 0; start < indices.length; start += 8) {
      const part = new Path2D();
      emit(part, samples, radii, indices, start, Math.min(start + 8, indices.length));
      target.addPath(part);
    }
  }
}

function appendDisks(path: Path2D, samples: readonly Point[], radii: readonly number[], indices: readonly number[], start: number, end: number): void {
  for (let k = start; k < end; k++) {
    const idx = indices[k];
    const p = samples[idx];
    const r = radii[idx];
    if (r <= 0) continue;
    path.moveTo(p.x + r, p.y);
    path.arc(p.x, p.y, r, 0, Math.PI * 2, false);
    path.closePath();
  }
}

function appendBridges(path: Path2D, samples: readonly Point[], radii: readonly number[], indices: readonly number[], start: number, end: number): void {
  for (let k = start; k < end && k < indices.length - 1; k++) {
    const i0 = indices[k];
    const i1 = indices[k + 1];
    const p0 = samples[i0];
    const p1 = samples[i1];
    const r0 = radii[i0];
    const r1 = radii[i1];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dist = Math.hypot(dx, dy);
    if (dist > Math.abs(r1 - r0) + 1e-4) {
      const ux = dx / dist;
      const uy = dy / dist;
      const sinA = Math.max(-1, Math.min(1, (r0 - r1) / dist));
      const cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA));
      const n1x = ux * sinA - uy * cosA;
      const n1y = uy * sinA + ux * cosA;
      const n2x = ux * sinA + uy * cosA;
      const n2y = uy * sinA - ux * cosA;
      path.moveTo(p0.x + n2x * r0, p0.y + n2y * r0);
      path.lineTo(p1.x + n2x * r1, p1.y + n2y * r1);
      path.lineTo(p1.x + n1x * r1, p1.y + n1y * r1);
      path.lineTo(p0.x + n1x * r0, p0.y + n1y * r0);
      path.closePath();
    }
  }
}
