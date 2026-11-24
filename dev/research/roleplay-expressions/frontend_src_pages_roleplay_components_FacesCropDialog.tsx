import { useCallback, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { ImagePlus, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cropToDataUrl } from "./facesImageUtils";

/** Dialog kadrowania kwadratu 1:1 (Cropper + suwak zoom) → dataURL PNG. */
export function CropDialog({
  src,
  onCancel,
  onDone,
}: {
  src: string;
  onCancel: () => void;
  onDone: (dataUrl: string) => Promise<void>;
}) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [areaPixels, setAreaPixels] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onCropComplete = useCallback((_a: Area, areaPx: Area) => {
    setAreaPixels(areaPx);
  }, []);

  async function confirm() {
    if (!areaPixels || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const dataUrl = await cropToDataUrl(src, areaPixels);
      await onDone(dataUrl);
    } catch (e: any) {
      setErr(e.message || "Nie udało się skadrować obrazu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="max-w-lg gap-3">
        <DialogHeader>
          <DialogTitle className="text-base">Kadrowanie portretu (1:1)</DialogTitle>
        </DialogHeader>
        <div className="relative h-72 w-full overflow-hidden rounded-md bg-black">
          <Cropper
            image={src}
            crop={crop}
            zoom={zoom}
            aspect={1}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onCropComplete}
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Zoom
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="flex-1"
          />
        </label>
        {err && <div className="text-[11px] text-destructive">{err}</div>}
        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="rounded-md border px-3 py-1.5 text-xs hover:bg-accent"
          >
            Anuluj
          </button>
          <button
            onClick={confirm}
            disabled={busy || !areaPixels}
            className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-xs disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
            Zapisz bazę
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
