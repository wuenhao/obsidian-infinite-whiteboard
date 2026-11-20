import { BoardImage, ScreenPoint } from "../model/types";

export interface ImageRecoveryRequest {
  paths: readonly string[];
  center: ScreenPoint;
  active(): boolean;
  referenced(path: string): boolean;
  dimensions(path: string): Promise<{ width: number; height: number } | null>;
  createId(): string;
  now(): string;
}

/** Prepares recovery elements; never mutates documents, writes or deletes attachments. */
export async function prepareImageRecovery(request: ImageRecoveryRequest): Promise<{ images: BoardImage[]; cancelled: boolean; failedPaths: string[] }> {
  const images: BoardImage[] = [], failedPaths: string[] = [];
  const columns = Math.max(1, Math.ceil(Math.sqrt(request.paths.length)));
  const seen = new Set<string>();
  for (const [index, path] of request.paths.entries()) {
    if (!request.active()) return { images: [], cancelled: true, failedPaths };
    if (seen.has(path) || request.referenced(path)) continue;
    seen.add(path);
    try {
      const dimensions = await request.dimensions(path);
      if (!request.active()) return { images: [], cancelled: true, failedPaths };
      if (!dimensions || !(dimensions.width > 0) || !(dimensions.height > 0)) { failedPaths.push(path); continue; }
      const scale = Math.min(1, 480 / dimensions.width, 340 / dimensions.height);
      const width = dimensions.width * scale, height = dimensions.height * scale;
      const now = request.now();
      images.push({ id: request.createId(), type: "image", createdAt: now, updatedAt: now, path,
        x: request.center.x + (index % columns - (columns - 1) / 2) * 520 - width / 2,
        y: request.center.y + Math.floor(index / columns) * 380 - height / 2,
        width, height, rotation: 0, crop: { x: 0, y: 0, width: 1, height: 1 } });
    } catch { failedPaths.push(path); }
  }
  return { images, cancelled: !request.active(), failedPaths };
}
