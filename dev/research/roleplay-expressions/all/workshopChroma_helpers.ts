/**
 * Prymitywy koloru/geometrii chroma-keyingu warsztatu. Wydzielone z `workshopChroma.ts`
 * bez zmiany logiki — patrz `chromaCutout` po ich użycie.
 */

export type ChromaKey = { r: number; g: number; b: number };

export function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function median(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[values.length >> 1];
}

/** Luma BT.601 — używana tylko do progów jasności (strażnik ciemności, test dziur). */
export function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Oś klucza w przestrzeni chromy: k = K − mean(K). Rzut piksela na tę oś (keyness)
 * daje „ile w pikselu klucza" niezależnie od jasności; k sumuje się do zera, więc
 * odjęcie krotności k NIE zmienia sumy kanałów (despill zachowuje jasność).
 */
export function keyAxis(key: ChromaKey) {
  const m = (key.r + key.g + key.b) / 3;
  const kr = key.r - m;
  const kg = key.g - m;
  const kb = key.b - m;
  const kk = kr * kr + kg * kg + kb * kb;
  return { kr, kg, kb, kk, mag: Math.sqrt(kk) };
}

/** Chromatyczność rg: r/(r+g+b), g/(r+g+b). Suma 0 → zwracamy środek (szarość). */
export function chroma(r: number, g: number, b: number): [number, number] {
  const s = r + g + b;
  return s > 0 ? [r / s, g / s] : [1 / 3, 1 / 3];
}
