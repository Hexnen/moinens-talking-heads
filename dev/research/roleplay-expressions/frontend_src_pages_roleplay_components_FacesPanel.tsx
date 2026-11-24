import { useCallback, useEffect, useRef, useState } from "react";
import {
  ImageOff,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useConfirm } from "@/components/ui/confirm";
import * as api from "../api";
import { IMAGE_PROVIDER_LABEL, imageProviderOf, type FaceState, type FileScope, type PainterRun, type RoleplaySettings } from "../types";
import { imageErrorMessage } from "../imageErrors";
import { friendlyImageModel } from "./facesImageUtils";
import { CropDialog } from "./FacesCropDialog";
import { BasePicker } from "./FacesBasePicker";

/** Zakładka „Twarze" pliku postaci: drzewo stanów-portretów + onboarding bazy +
 *  dogenerowanie agentem. Rejestr rozwiązuje backend (world → biblioteka po provenance). */
export default function FacesPanel({
  scope,
  path,
  galleryImages,
  avatar,
  chatId,
  settings,
}: {
  scope: FileScope;
  path: string;
  /** Grafiki z zachowanej karty (do pickera bazy). */
  galleryImages: string[];
  /** Avatar karty (do pickera bazy). */
  avatar?: string;
  /** Aktywny czat — jego ustawienia modeli/providerów malarza zasilają studio. */
  chatId?: number;
  /** Aktualny snapshot ustawień rozmowy (modele, providerzy, jailbreak). */
  settings?: RoleplaySettings;
}) {
  const [states, setStates] = useState<FaceState[]>([]);
  const [running, setRunning] = useState(false);
  const [runs, setRuns] = useState<PainterRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<FaceState | null>(null);
  // Picker/kadrowanie: null = zamknięte; {variant} = otwarty picker; +cropSrc = kadrowanie.
  const [picker, setPicker] = useState<{ variant: boolean } | null>(null);
  const [cropSrc, setCropSrc] = useState<{ src: string; suffix?: string } | null>(null);
  const [instruction, setInstruction] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genMsg, setGenMsg] = useState<string | null>(null);
  // Aliasowany hook — nie kolidować z lokalnym `confirm()` w CropDialog (inny zakres).
  const confirmDialog = useConfirm();

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const reg = await api.getFaces(scope, path);
      if (!aliveRef.current) return;
      setStates(reg.states || []);
      setRunning(reg.running);
      setRuns(reg.runs || []);
      setErr(null);
    } catch (e: any) {
      if (!aliveRef.current) return;
      // Defensywnie: brak backendu → puste drzewo (bez twardego błędu blokującego UI).
      setStates([]);
      setRunning(false);
      setRuns([]);
      setErr(e?.message || "Nie udało się wczytać twarzy.");
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, [scope, path]);

  // Reset i wczytanie przy zmianie pliku.
  useEffect(() => {
    setLoading(true);
    setSelected(null);
    setInstruction("");
    setGenMsg(null);
    void load();
  }, [load]);

  const latestRun = runs[0] || null;
  const runBusy = running || latestRun?.status === "running";
  const latestRunDiagnostic = latestRun
    ? latestRun.error ||
      (!latestRun.detail?.length
        ? "Malarz zakończył przebieg bez wywołania generate_face."
        : latestRun.detail.every((d) => d.action === "skip")
          ? "Malarz pominął postać i nie wygenerował obrazu."
          : null)
    : null;

  // Poll co 1500 ms dopóki agent dogenerowuje.
  useEffect(() => {
    if (!runBusy) return;
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [runBusy, load]);

  // Selected trzymamy „świeży" po odświeżeniu drzewa (obrazek/prompt mógł się zmienić).
  useEffect(() => {
    if (!selected) return;
    const fresh = states.find((s) => s.path === selected.path);
    if (fresh && fresh !== selected) setSelected(fresh);
    else if (!fresh) setSelected(null);
  }, [states, selected]);

  async function saveBase(dataUrl: string, suffix?: string) {
    const state = suffix ? `base_${suffix}` : "base";
    const reg = await api.addFaceBase(scope, path, dataUrl, state);
    setStates(reg.states || []);
    setRunning(reg.running);
    setRuns(reg.runs || []);
    setCropSrc(null);
    setPicker(null);
  }

  async function removeState(state: FaceState) {
    if (
      !(await confirmDialog({
        title: "Usunąć stan?",
        body: `„${state.path}" zostanie usunięty wraz z całym poddrzewem stanów.`,
        confirmText: "Usuń",
        danger: true,
      }))
    )
      return;
    try {
      const reg = await api.deleteFace(scope, path, state.path);
      setStates(reg.states || []);
      setRunning(reg.running);
      setRuns(reg.runs || []);
      if (selected?.path === state.path) setSelected(null);
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function generate() {
    const text = instruction.trim();
    if (!text || generating) return;
    setGenerating(true);
    setGenMsg(null);
    try {
      const res = await api.generateFaces(scope, path, text, chatId, settings);
      if (res.started) {
        setRunning(true);
        setInstruction("");
        setGenMsg("Malarz pracuje…");
        void load();
      } else {
        setGenMsg("Nie uruchomiono.");
      }
    } catch (e: any) {
      // 409 → już biegnie; json<T> rzuca Error z komunikatem backendu.
      setGenMsg(
        /409/.test(e?.message || "") ? "Malarz już pracuje — poczekaj na zakończenie." : e.message,
      );
    } finally {
      setGenerating(false);
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Wczytywanie twarzy…
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4">
      {err && states.length === 0 && (
        <div className="text-[11px] text-amber-600 bg-amber-500/10 rounded-md px-2 py-1.5">
          {err} — backend malarza mógł jeszcze nie działać.
        </div>
      )}

      <div className="rounded-md border bg-muted/30 px-2 py-1.5 text-[11px] text-muted-foreground flex flex-wrap gap-x-3 gap-y-1">
        <span>Ustawienia: {chatId ? `czat #${chatId}` : "bez aktywnego czatu"}</span>
        <span>Jailbreak: {settings?.jailbreak?.trim() ? "tak" : "nie"}</span>
        <span>Provider: {IMAGE_PROVIDER_LABEL[imageProviderOf(settings?.painterImageProvider)]}</span>
        <span>Decydent: <span className="font-mono">{settings?.painterModel || "tencent/hy3-preview"}</span></span>
        <span title="Realny model obrazkowy z ostatniego przebiegu malarza">Maluje: <span className="font-mono">{friendlyImageModel(latestRun?.imageModel)}</span></span>
      </div>

      {states.length === 0 ? (
        /* ---------- ONBOARDING ---------- */
        <div className="max-w-md mx-auto text-center space-y-3 py-6">
          <div className="text-sm font-semibold">Brak portretów-stanów</div>
          <p className="text-xs text-muted-foreground">
            Zacznij od obrazu bazowego (twarz „neutral"). Malarz zbuduje z niego kolejne stany
            (np. neutral → neutral_sweaty), które podmieniają się przy wiadomościach na czacie.
          </p>
          <button
            onClick={() => setPicker({ variant: false })}
            className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-sm"
          >
            <ImagePlus className="h-4 w-4" /> Wybierz obraz bazowy
          </button>
        </div>
      ) : (
        <>
          {/* ---------- DRZEWO STANÓW ---------- */}
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold">Stany ({states.length})</div>
            <button
              onClick={() => setPicker({ variant: true })}
              title="Dodaj kolejny obraz bazowy jako wariant (np. base_ponytail)"
              className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs hover:bg-accent"
            >
              <Plus className="h-3 w-3" /> Dodaj bazę (wariant)
            </button>
          </div>
          <div className="space-y-2">
            {[...states]
              .sort((a, b) => a.path.localeCompare(b.path))
              .map((s) => {
                const open = selected?.path === s.path;
                return (
                  <div
                    key={s.path}
                    style={{ marginLeft: String(s.level * 16) + "px" }}
                    className={"rounded-md border bg-card/40 transition-colors " + (open ? "border-primary bg-accent/30" : "hover:bg-accent/30")}
                  >
                    <button
                      onClick={() => setSelected(open ? null : s)}
                      className="w-full flex items-start gap-3 px-2 py-2 text-left"
                    >
                      {s.image ? (
                        <img
                          src={s.image}
                          alt=""
                          loading="lazy"
                          className="h-28 w-28 flex-shrink-0 rounded-md border object-cover object-top"
                        />
                      ) : (
                        <span className="h-28 w-28 flex-shrink-0 rounded-md border bg-muted" />
                      )}
                      <span className="min-w-0 flex-1 pt-1">
                        <span className="block text-sm font-semibold truncate">{s.name}</span>
                        <span className="block text-[11px] text-muted-foreground font-mono truncate">
                          {s.path}
                        </span>
                        {s.prompt && !open && (
                          <span className="mt-1 block text-[11px] text-muted-foreground line-clamp-2">
                            {s.prompt}
                          </span>
                        )}
                      </span>
                    </button>

                    {open && (
                      <div className="grid gap-3 border-t px-3 py-3 lg:grid-cols-[minmax(0,1fr)_13rem]">
                        <div className="min-w-0 space-y-2">
                          <div>
                            <div className="font-semibold text-muted-foreground mb-1 text-[11px]">Prompt</div>
                            <div className="whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-2 text-xs leading-relaxed">
                              {s.prompt || "—"}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2 lg:border-l lg:pl-3">
                          <div>
                            <div className="font-semibold text-muted-foreground mb-1 text-[11px]">Źródła</div>
                            {s.sources && s.sources.length > 0 ? (
                              <div className="flex flex-wrap gap-2">
                                {s.sources.map((src, i) => {
                                  const st = states.find((x) => x.path === src);
                                  return (
                                    <button
                                      key={i}
                                      onClick={() => st && setSelected(st)}
                                      disabled={!st}
                                      title={st ? "Pokaż stan-źródło" : "Stan usunięty z drzewa"}
                                      className="flex w-24 flex-col items-center gap-1 rounded-md border bg-muted/40 p-1.5 text-center hover:border-primary disabled:opacity-60 disabled:hover:border-border"
                                    >
                                      {st?.image ? (
                                        <img
                                          src={st.image}
                                          alt={src}
                                          loading="lazy"
                                          className="h-20 w-20 rounded object-cover object-top"
                                        />
                                      ) : (
                                        <div className="flex h-20 w-20 items-center justify-center rounded bg-muted text-muted-foreground">
                                          <ImageOff className="h-5 w-5" />
                                        </div>
                                      )}
                                      <span className="w-full truncate font-mono text-[11px] text-foreground/80" title={src}>
                                        {src.split("/").pop()}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="text-[11px] text-muted-foreground">Brak źródeł.</div>
                            )}
                          </div>

                          <button
                            onClick={() => removeState(s)}
                            className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Usuń stan
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>

          {latestRun && (
            <div className="border-t pt-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5" /> Praca malarza
                </span>
                {runBusy ? (
                  <span className="inline-flex items-center gap-1 text-primary font-normal">
                    <Loader2 className="h-3 w-3 animate-spin" /> w toku
                  </span>
                ) : (
                  <span className={latestRun.status === "error" || latestRunDiagnostic ? "text-destructive font-normal" : "text-muted-foreground font-normal"}>
                    {latestRun.status === "error" || latestRunDiagnostic ? "błąd" : "zakończono"}
                  </span>
                )}
              </div>
              <div className="rounded-md border bg-muted/30 p-2 text-[11px] space-y-1">
                <div className="grid gap-1 sm:grid-cols-2">
                  <div><span className="text-muted-foreground">Model tekstowy:</span> <span className="font-mono">{latestRun.agentModel}</span></div>
                  <div><span className="text-muted-foreground">Model obrazów:</span> <span className="font-mono">{latestRun.imageModel}</span></div>
                  <div><span className="text-muted-foreground">Czas:</span> {latestRun.totalMs != null ? Math.round(latestRun.totalMs / 100) / 10 + " s" : "—"}</div>
                  <div><span className="text-muted-foreground">Koszt:</span> {typeof latestRun.imageCost === "number" || typeof latestRun.agentCost === "number" ? "$" + ((latestRun.imageCost || 0) + (latestRun.agentCost || 0)).toFixed(4) : "—"}</div>
                </div>
                {latestRunDiagnostic && <div className="text-destructive break-words">{imageErrorMessage(latestRunDiagnostic)}</div>}
                {latestRun.detail?.length ? (
                  <div className="space-y-0.5">
                    {latestRun.detail.map((d, i) => (
                      <div key={i} className="flex items-center gap-1 text-muted-foreground">
                        <span className="font-mono text-foreground">{d.state || "—"}</span>
                        <span>· {d.action}</span>
                        {d.imageMs != null && <span>· obraz {Math.round(d.imageMs / 100) / 10}s</span>}
                      </div>
                    ))}
                  </div>
                ) : runBusy ? (
                  <div className="inline-flex items-center gap-1 text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" /> Agent wybiera stan i prompt…
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {/* ---------- DOGENEROWANIE AGENTEM ---------- */}
          <div className="border-t pt-3 space-y-2">
            <div className="text-xs font-semibold flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5" /> Dogeneruj z agentem
            </div>
            <textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              rows={3}
              placeholder="Opisz, jakie stany dodać (np. „spocona po walce”, „uśmiech”, „w kapturze”)…"
              disabled={generating || runBusy}
              className="w-full rounded-md border bg-background px-2 py-1.5 text-xs resize-y focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
            />
            <div className="flex items-center gap-2">
              <button
                onClick={generate}
                disabled={!instruction.trim() || generating || runBusy}
                className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-xs disabled:opacity-50"
              >
                {generating || runBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {runBusy ? "Pracuje…" : "Dogeneruj"}
              </button>
              {genMsg && <span className="text-[11px] text-muted-foreground">{genMsg}</span>}
            </div>
          </div>
        </>
      )}

      {/* Picker źródła bazy → kadrowanie → POST /faces/base. */}
      {picker && !cropSrc && (
        <BasePicker
          galleryImages={galleryImages}
          avatar={avatar}
          variant={picker.variant}
          onPick={(src, suffix) => setCropSrc({ src, suffix })}
          onCancel={() => setPicker(null)}
        />
      )}
      {cropSrc && (
        <CropDialog
          src={cropSrc.src}
          onCancel={() => setCropSrc(null)}
          onDone={(dataUrl) => saveBase(dataUrl, cropSrc.suffix)}
        />
      )}
    </div>
  );
}
