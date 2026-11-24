import { API_PROVIDERS } from "../config.js";
import {
  GEN_TIMEOUT_MS,
  GPT_IMAGE_TIMEOUT_MS,
  imageMimeOf,
  type ImageGenParams,
  type ImageGenResult,
} from "./shared.js";

export async function generateWithOpenRouter(p: ImageGenParams): Promise<ImageGenResult> {
  const input_references = (p.references || []).map((buf) => ({
    type: "image_url" as const,
    image_url: { url: `data:${imageMimeOf(buf)};base64,${buf.toString("base64")}` },
  }));
  const body = {
    model: p.model,
    prompt: p.prompt,
    n: 1,
    output_format: "png",
    aspect_ratio: p.aspectRatio ?? "1:1",
    ...(input_references.length ? { input_references } : {}),
  };

  const res = await fetch(`${API_PROVIDERS.openrouter.baseURL}/images`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${p.apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://page.local/roleplay",
      "X-Title": "Page Roleplay Painter",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(GEN_TIMEOUT_MS),
  });

  if (!res.ok) {
    let detail = "";
    try {
      detail = await res.text();
    } catch {
      /* brak treści */
    }
    throw new Error(`OpenRouter images ${res.status}: ${detail.slice(0, 500)}`);
  }

  const json: any = await res.json();
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64 || typeof b64 !== "string") {
    throw new Error(
      `OpenRouter images: brak b64_json w odpowiedzi (${JSON.stringify(json).slice(0, 300)})`,
    );
  }
  const cost = Number(json?.usage?.cost) || 0;
  return { buffer: Buffer.from(b64, "base64"), cost, raw: json };
}

/**
 * GPT Image 2 przez OPENROUTER (alternatywna droga sync do OpenAI-direct): OpenRouter
 * NIE wystawia /images dla modeli OpenAI, więc obraz idzie WYŁĄCZNIE przez
 * /chat/completions z modalities:["image","text"] (slug openai/gpt-5.4-image-2).
 * Referencje jako bloki image_url (data URI) w treści wiadomości. UWAGA: size/quality
 * są tu DROPOWANE — output ~1024², efektywnie quality high (~$0.21/obraz). Koszt z
 * usage.cost (realny, zaksięgowany na OpenRouterze). Brak obrazu w odpowiedzi (odmowa
 * moderacji) → czytelny błąd z tekstem modelu (wzorzec był historycznie w tym pliku).
 */
export async function generateGptImageViaOpenRouter(p: {
  apiKey: string;
  model: string;
  prompt: string;
  references?: Buffer[];
  /** Nazwy referencji („ref1"…) — bloki chat/completions przyjmują przeplot, więc
   *  etykietujemy każdy obraz tekstem tuż przed nim (wiązanie nazwa↔obraz wprost).
   *  Puste/niedopasowane długością = same obrazy, jak dotąd (nazwy niesie prompt). */
  referenceNames?: string[];
}): Promise<ImageGenResult> {
  const refs = p.references || [];
  const labels = p.referenceNames?.length === refs.length ? p.referenceNames : null;
  const content: unknown[] = [{ type: "text", text: p.prompt }];
  for (const [i, buf] of refs.entries()) {
    if (labels) content.push({ type: "text", text: `${labels[i]}:` });
    content.push({
      type: "image_url",
      image_url: { url: `data:${imageMimeOf(buf)};base64,${buf.toString("base64")}` },
    });
  }
  const body = {
    model: p.model,
    // Obraz na wyjściu wraca TYLKO przy modalities image+text (inaczej sam tekst).
    modalities: ["image", "text"],
    messages: [{ role: "user", content }],
  };

  const res = await fetch(`${API_PROVIDERS.openrouter.baseURL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${p.apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://page.local/roleplay",
      "X-Title": "Page Roleplay Workshop",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(GPT_IMAGE_TIMEOUT_MS),
  });

  if (!res.ok) {
    let detail = "";
    try {
      detail = await res.text();
    } catch {
      /* brak treści */
    }
    throw new Error(`OpenRouter GPT Image ${res.status}: ${detail.slice(0, 500)}`);
  }

  const json: any = await res.json();
  const cost = Number(json?.usage?.cost) || 0;
  const msg = json?.choices?.[0]?.message ?? {};
  // Konwencja OpenRoutera: obraz w message.images[].image_url.url (data URI); fallback —
  // bloki image_url w message.content (gdyby provider zwrócił obraz tą drogą).
  let dataUri = "";
  for (const img of Array.isArray(msg.images) ? msg.images : []) {
    const u = img?.image_url?.url;
    if (typeof u === "string" && u.startsWith("data:")) {
      dataUri = u;
      break;
    }
  }
  if (!dataUri && Array.isArray(msg.content)) {
    for (const block of msg.content) {
      const u = block?.type === "image_url" ? block?.image_url?.url : undefined;
      if (typeof u === "string" && u.startsWith("data:")) {
        dataUri = u;
        break;
      }
    }
  }
  if (!dataUri) {
    // Brak obrazu = zwykle odmowa moderacji — pokaż tekst modelu, żeby user wiedział dlaczego.
    const refusal =
      typeof msg.content === "string"
        ? msg.content
        : Array.isArray(msg.content)
          ? msg.content
              .map((b: any) => (typeof b?.text === "string" ? b.text : ""))
              .filter(Boolean)
              .join(" ")
          : "";
    throw new Error(
      `OpenRouter GPT Image: brak obrazu w odpowiedzi${refusal ? ` — ${refusal.slice(0, 300)}` : ` (${JSON.stringify(json).slice(0, 300)})`}`,
    );
  }
  const b64 = dataUri.slice(dataUri.indexOf(",") + 1);
  return { buffer: Buffer.from(b64, "base64"), cost, raw: json };
}
