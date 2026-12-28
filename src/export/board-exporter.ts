import { BoardElement } from "../model/types";
import { isVaultRelativePath } from "../model/vault-path";
import { Bounds, unionBounds } from "../selection/geometry";

export type ExportFormat = "png" | "pdf";
export type ExportScope = "all" | "selection";
export type ExportDestination = "vault" | "system";

export const DEFAULT_EXPORT_FOLDER = "Infinite Board Exports";

export interface ExportOptions {
  format: ExportFormat;
  scope: ExportScope;
  scale: 1 | 2 | 3;
  includeBackground: boolean;
  backgroundColor: string;
  destination?: ExportDestination;
  folderPath?: string;
}

export function normalizeExportFolderPath(raw: string | undefined | null): string | null {
  if (raw === undefined || raw === null) return DEFAULT_EXPORT_FOLDER;
  const cleaned = raw.trim().replace(/\/+/g, "/").replace(/^\/+|\/+$/g, "");
  if (cleaned === "") return "";
  return isVaultRelativePath(cleaned) ? cleaned : null;
}

export function buildExportTargetPath(folderPath: string, fileName: string): string {
  return folderPath ? `${folderPath}/${fileName}` : fileName;
}

export interface ExportPlan {
  bounds: Bounds;
  cssWidth: number;
  cssHeight: number;
  pixelWidth: number;
  pixelHeight: number;
  effectiveScale: number;
}

export const MAX_EXPORT_DIMENSION = 8192;
export const MAX_EXPORT_PIXELS_DESKTOP = 33_554_432;
export const MAX_EXPORT_PIXELS_MOBILE = 16_777_216;
export const EXPORT_PADDING = 40;

export function planExportDimensions(
  elements: readonly BoardElement[],
  requestedScale: number,
  padding = EXPORT_PADDING,
  maxDimension = MAX_EXPORT_DIMENSION,
  maxTotalPixels = MAX_EXPORT_PIXELS_DESKTOP
): ExportPlan | null {
  if (
    !Number.isFinite(requestedScale) || requestedScale <= 0 ||
    !Number.isFinite(maxDimension) || maxDimension < 1 ||
    !Number.isFinite(maxTotalPixels) || maxTotalPixels < 1 ||
    !Number.isFinite(padding) || padding < 0
  ) {
    return null;
  }
  const raw = unionBounds(elements);
  if (!raw) return null;
  const bounds: Bounds = {
    minX: raw.minX - padding,
    minY: raw.minY - padding,
    maxX: raw.maxX + padding,
    maxY: raw.maxY + padding
  };
  const cssWidth = bounds.maxX - bounds.minX;
  const cssHeight = bounds.maxY - bounds.minY;
  if (!Number.isFinite(cssWidth) || !Number.isFinite(cssHeight) || cssWidth <= 0 || cssHeight <= 0) {
    return null;
  }
  const safeCssW = Math.max(1, cssWidth);
  const safeCssH = Math.max(1, cssHeight);
  const safeMaxDim = Math.floor(maxDimension);
  const safeMaxPixels = Math.floor(maxTotalPixels);
  const maxDimScale = Math.min(requestedScale, safeMaxDim / safeCssW, safeMaxDim / safeCssH);
  const maxPixelScale = Math.sqrt(Math.max(1, safeMaxPixels) / Math.max(1, safeCssW * safeCssH));
  const initialScale = Math.max(Number.MIN_VALUE, Math.min(maxDimScale, maxPixelScale));
  let pixelWidth = Math.max(1, Math.min(safeMaxDim, Math.floor(safeCssW * initialScale)));
  let pixelHeight = Math.max(1, Math.min(safeMaxDim, Math.floor(safeCssH * initialScale)));
  if (pixelWidth * pixelHeight > safeMaxPixels) {
    const ratio = Math.sqrt(safeMaxPixels / (pixelWidth * pixelHeight));
    pixelWidth = Math.max(1, Math.floor(pixelWidth * ratio));
    pixelHeight = Math.max(1, Math.floor(pixelHeight * ratio));
    while (pixelWidth * pixelHeight > safeMaxPixels && (pixelWidth > 1 || pixelHeight > 1)) {
      if (pixelWidth >= pixelHeight && pixelWidth > 1) pixelWidth -= 1;
      else if (pixelHeight > 1) pixelHeight -= 1;
      else break;
    }
  }
  const effectiveScale = Math.max(Number.MIN_VALUE, Math.min(pixelWidth / safeCssW, pixelHeight / safeCssH));
  return {
    bounds,
    cssWidth: safeCssW,
    cssHeight: safeCssH,
    pixelWidth,
    pixelHeight,
    effectiveScale
  };
}

/**
 * Pure TypeScript single-page PDF 1.4 builder wrapping a baseline JPEG stream.
 * Zero external dependencies; works identically on macOS, Windows, iPadOS, iOS and Android.
 */
export function buildSinglePagePdfFromJpeg(
  jpegBytes: Uint8Array,
  imageWidthPx: number,
  imageHeightPx: number,
  pageWidthPt: number,
  pageHeightPt: number
): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const xref: number[] = [0];

  const pushBytes = (bytes: Uint8Array): void => {
    chunks.push(bytes);
    offset += bytes.byteLength;
  };
  const pushText = (text: string): void => pushBytes(encoder.encode(text));

  pushText("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");

  const startObj = (id: number): void => {
    xref[id] = offset;
    pushText(`${id} 0 obj\n`);
  };

  const wPt = Number(pageWidthPt.toFixed(2));
  const hPt = Number(pageHeightPt.toFixed(2));

  // 1: Catalog
  startObj(1);
  pushText("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // 2: Pages
  startObj(2);
  pushText("<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

  // 3: Page
  startObj(3);
  pushText(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);

  // 4: Image XObject (DCTDecode JPEG)
  startObj(4);
  pushText(`<< /Type /XObject /Subtype /Image /Width ${imageWidthPx} /Height ${imageHeightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.byteLength} >>\nstream\n`);
  pushBytes(jpegBytes);
  pushText("\nendstream\nendobj\n");

  // 5: Content stream
  const content = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = encoder.encode(content);
  startObj(5);
  pushText(`<< /Length ${contentBytes.byteLength} >>\nstream\n`);
  pushBytes(contentBytes);
  pushText("endstream\nendobj\n");

  const xrefStart = offset;
  pushText(`xref\n0 ${xref.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < xref.length; i++) {
    pushText(`${String(xref[i]).padStart(10, "0")} 00000 n \n`);
  }
  pushText(`trailer\n<< /Size ${xref.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const result = new Uint8Array(offset);
  let pos = 0;
  for (const chunk of chunks) {
    result.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return result;
}
