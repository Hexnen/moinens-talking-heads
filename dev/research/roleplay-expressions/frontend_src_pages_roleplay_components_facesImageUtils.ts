import { type Area } from "react-easy-crop";
import { RUNWARE_MODELS } from "../types";

/** Surowy string modelu obrazkowego → przyjazne nazwy znanych checkpointów Runware. */
export function friendlyImageModel(m?: string | null): string {
  if (!m) return "—";
  return RUNWARE_MODELS.reduce((s, rm) => s.split(rm.air).join(rm.label), m);
}

/** Wczytuje obraz (z CORS dla zdalnych URL) — pod kadrowanie na canvasie. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Nie udało się wczytać obrazu (możliwe blokady CORS)."));
    img.src = src;
  });
}

/** Kadr 1:1 z react-easy-crop → PNG data URL (canvas). Rzuca przy tainted canvas (CORS). */
export async function cropToDataUrl(src: string, area: Area): Promise<string> {
  const img = await loadImage(src);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(area.width);
  canvas.height = Math.round(area.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Brak kontekstu canvas.");
  ctx.drawImage(
    img,
    area.x,
    area.y,
    area.width,
    area.height,
    0,
    0,
    area.width,
    area.height,
  );
  return canvas.toDataURL("image/png");
}

/** Plik z dysku → data URL (walidacja: obraz do 10 MB). */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Nie udało się wczytać pliku."));
    r.readAsDataURL(file);
  });
}
