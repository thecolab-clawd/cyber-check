import type { PictureKind, ScanEvent } from "../../../src/checks/events.ts";

/** A picture that has been drawn once, so what we show is always plain pixels. */
export interface Shot { kind: PictureKind; canvas: HTMLCanvasElement; /** Only good on this page, until it closes. */ url: string; w: number; h: number; /** What to show it on, so none of it disappears. */ back: Back; sure: boolean }
/** The middle one is for logos with both white and dark parts. */
export type Back = "white" | "ink" | "mid";
export type Shots = Partial<Record<PictureKind, Shot>>;

const MAX = { icon: 256, logo: 640, cover: 1200, screen: 1280 } as const;

/** Some SVG files don't say how big they are, only what shape. */
function svgShape(bytes: Uint8Array): number | null {
  const box = /viewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i.exec(new TextDecoder().decode(bytes));
  const r = box ? Number(box[1]) / Number(box[2]) : NaN;
  return r > 0 && Number.isFinite(r) ? r : null;
}

function backFor(g: CanvasRenderingContext2D, w: number, h: number): Back {
  const { data } = g.getImageData(0, 0, w, h);
  let solid = 0, light = 0, dark = 0, clear = 0;
  for (let i = 0; i < data.length; i += 4 * 7) {
    if (data[i + 3]! < 128) { clear++; continue; }
    solid++;
    const l = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    if (l > 205) light++; else if (l < 95) dark++;
  }
  if (clear < solid * 0.2 || light < solid * 0.15) return "white"; // it has its own background, or little that's pale
  return dark > solid * 0.15 ? "mid" : "ink";
}

/** Null when the browser can't draw it, or it's too small or thin to be worth showing. */
export async function develop(e: Extract<ScanEvent, { t: "picture" }>): Promise<Shot | null> {
  const bytes = Uint8Array.from(atob(e.data), (c) => c.charCodeAt(0));
  const raw = URL.createObjectURL(new Blob([bytes], { type: e.type }));
  try {
    const img = new Image();
    img.src = raw;
    await img.decode();
    const shape = e.type === "image/svg+xml" ? svgShape(bytes) : null;
    let w = shape ? MAX[e.kind] : img.naturalWidth, h = shape ? w / shape : img.naturalHeight;
    const fit = Math.min(1, MAX[e.kind] / w, MAX[e.kind] / h);
    w = Math.round(w * fit); h = Math.round(h * fit);
    if (w < 12 || h < 12 || w / h > 14 || h / w > 5) return null;
    if (e.kind === "logo" && (w / h > 7 || h / w > 2.2)) return null; // too thin to read, so the icon does better
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext("2d", { willReadFrequently: e.kind !== "screen" })!;
    g.drawImage(img, 0, 0, w, h);
    const back = e.kind === "logo" || e.kind === "icon" ? backFor(g, w, h) : "white";
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, e.kind === "screen" || e.kind === "cover" ? "image/jpeg" : "image/png", 0.85));
    return blob ? { kind: e.kind, canvas, url: URL.createObjectURL(blob), w, h, back, sure: e.sure !== false } : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(raw);
  }
}
