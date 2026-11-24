import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fileToDataUrl } from "./facesImageUtils";

/** Picker źródła bazy: obrazki z galerii karty + avatar + upload z dysku → kadrowanie. */
export function BasePicker({
  galleryImages,
  avatar,
  variant,
  onPick,
  onCancel,
}: {
  galleryImages: string[];
  avatar?: string;
  /** true = wariant bazy (pole sufiksu), false = pierwsza baza onboarding. */
  variant: boolean;
  onPick: (src: string, suffix: string | undefined) => void;
  onCancel: () => void;
}) {
  const [suffix, setSuffix] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Avatar + galeria bez duplikatu (avatar bywa też pierwszym obrazkiem galerii).
  const images = [avatar, ...galleryImages].filter(
    (u, i, arr): u is string => Boolean(u) && arr.indexOf(u) === i,
  );

  const suffixValid = !variant || /^[a-z0-9_]+$/.test(suffix.trim());

  function pick(src: string) {
    if (variant && !suffixValid) {
      setErr("Sufiks: małe litery, cyfry i _ (np. ponytail).");
      return;
    }
    onPick(src, variant ? suffix.trim() : undefined);
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(png|webp|jpeg|gif)$/.test(file.type)) {
      setErr("Obsługiwane formaty: PNG, JPG, WEBP, GIF.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErr("Maksymalny rozmiar to 10 MB.");
      return;
    }
    if (variant && !suffixValid) {
      setErr("Podaj poprawny sufiks przed wyborem obrazu.");
      return;
    }
    setErr(null);
    pick(await fileToDataUrl(file));
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="max-w-xl gap-3">
        <DialogHeader>
          <DialogTitle className="text-base">
            {variant ? "Dodaj bazę (wariant)" : "Wybierz obraz bazowy"}
          </DialogTitle>
        </DialogHeader>
        {variant && (
          <label className="block text-xs">
            <span className="text-muted-foreground">Sufiks wariantu → stan „base_…"</span>
            <input
              value={suffix}
              onChange={(e) => setSuffix(e.target.value)}
              placeholder="np. ponytail"
              className="w-full rounded-md border bg-background px-2 py-1 text-xs mt-0.5 font-mono"
            />
          </label>
        )}
        <p className="text-[11px] text-muted-foreground">
          Wybierz obraz z galerii/avatara albo wgraj z dysku — następnie skadrujesz go do
          kwadratu.
        </p>
        <div className="max-h-[45vh] overflow-y-auto">
          {images.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {images.map((src, i) => (
                <button
                  key={i}
                  onClick={() => pick(src)}
                  className="block rounded-lg border overflow-hidden bg-muted hover:border-primary transition-colors"
                  title="Użyj tego obrazu"
                >
                  <img src={src} alt="" loading="lazy" className="w-full h-auto object-contain" />
                </button>
              ))}
            </div>
          ) : (
            <div className="text-xs text-muted-foreground py-4 text-center">
              Brak grafik w karcie — wgraj obraz z dysku.
            </div>
          )}
        </div>
        {err && <div className="text-[11px] text-destructive">{err}</div>}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            void pickFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <div className="flex justify-between gap-2">
          <button
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs hover:bg-accent"
          >
            <Upload className="h-3.5 w-3.5" /> Wgraj z dysku
          </button>
          <button
            onClick={onCancel}
            className="rounded-md border px-3 py-1.5 text-xs hover:bg-accent"
          >
            Anuluj
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
