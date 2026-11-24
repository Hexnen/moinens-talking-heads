/** Przycięcie długiej wiadomości do promptu malarza. */
export function clip(text: string, max = 600): string {
  const t = (text || "").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/**
 * Fragment karty z opisem WYGLĄDU (do generacji base od zera): karty bywają długie,
 * a sekcja wyglądu siedzi w środku — celuj w nagłówek/etykietę appearance/wygląd,
 * z małym kontekstem przed i większym za; bez trafienia — początek karty.
 */
export function appearanceExcerpt(body: string, max = 1500): string {
  const m = /appearance|wygląd|looks\s*:/i.exec(body);
  if (!m) return clip(body, max);
  const start = Math.max(0, m.index - 100);
  const cut = body.slice(start, start + max).trim();
  const section = `${start > 0 ? "…" : ""}${cut}${start + max < body.length ? "…" : ""}`;
  // Początek karty zwykle niesie wiek/kim jest („Helena (63) po trzydziestu latach…")
  // — bez niego agent generuje bazę bez wieku i postać wychodzi domyślnie młoda.
  const intro = start > 0 ? clip(body, 300) : "";
  return intro ? `${intro}\n${section}` : section;
}

// Prompt stanu w drzewie = inwentarz tego, co jest na obrazku — agent wybiera
// stan na jego podstawie, więc tnij oszczędnie (telegraficzne prompty ≤200 znaków
// wchodzą w całości; ucinamy tylko stare, gadatliwe i opisy baz od zera).
export function clipPrompt(text: string, max = 400): string {
  const t = (text || "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}
