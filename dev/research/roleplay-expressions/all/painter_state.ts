import { and, desc, eq } from "drizzle-orm";
import { db } from "../../../db/index.js";
import {
  rpMessageFaces,
  rpPainterRuns,
  type RpMessageFace,
  type RpPainterRun,
  type RpPainterRunDetail,
} from "../../../db/schema.js";
import { currentUserId } from "../../userContext.js";

/** Czaty z trwającym przebiegiem malarza (blokada współbieżności). */
export const runningChats = new Set<number>();
/** Rejestry twarzy z trwającą generacją studia. Klucz znamespace'owany userem — sam
 *  registryPath (np. „library/characters/alice.faces.md") NIE jest unikalny per-user, więc
 *  bez userId user B widziałby run usera A (cudze prompty/koszty) i dostawał 409 przy jego
 *  generacji. currentUserId() (ALS trasy auth) izoluje te wpisy per-user. */
export const studioRunning = new Set<string>();
export const studioRunByRegistry = new Map<string, number>();

/** Klucz mapy/setu studia: `${userId}:${registryPath}` (izolacja per-user). */
export function studioKey(registryPath: string): string {
  return `${currentUserId()}:${registryPath}`;
}

export function isPainterRunning(chatId: number): boolean {
  return runningChats.has(chatId);
}

export function isStudioRunning(registryPath: string): boolean {
  return studioRunning.has(studioKey(registryPath));
}

/** Ostatni przebieg studia dla konkretnego rejestru twarzy (pamięć procesu, bez migracji DB). */
export function studioRunForRegistry(registryPath: string): RpPainterRun | null {
  const id = studioRunByRegistry.get(studioKey(registryPath));
  if (!id) return null;
  return db.select().from(rpPainterRuns).where(eq(rpPainterRuns.id, id)).get() || null;
}

/** Wszystkie przypisania twarzy czatu (od najstarszego — UI mapuje per wiadomość). */
export function listChatFaces(chatId: number): RpMessageFace[] {
  return db
    .select()
    .from(rpMessageFaces)
    .where(eq(rpMessageFaces.chatId, chatId))
    .orderBy(rpMessageFaces.id)
    .all();
}

/** Ostatnie N przebiegów malarza czatu (od najnowszego) — telemetria do panelu. */
export function listChatRuns(chatId: number, limit = 20): RpPainterRun[] {
  return db
    .select()
    .from(rpPainterRuns)
    .where(eq(rpPainterRuns.chatId, chatId))
    .orderBy(desc(rpPainterRuns.id))
    .limit(limit)
    .all();
}

/** Ostatnie N przypisań danej postaci w czacie (od najnowszego). */
export function recentFacesFor(
  chatId: number,
  characterPath: string,
  limit: number,
): RpMessageFace[] {
  return db
    .select()
    .from(rpMessageFaces)
    .where(and(eq(rpMessageFaces.chatId, chatId), eq(rpMessageFaces.characterPath, characterPath)))
    .orderBy(desc(rpMessageFaces.id))
    .limit(limit)
    .all();
}

export function painterRunError(
  telemetry: { detail: RpPainterRunDetail[]; imageError: string; lastError: string },
  text?: string,
  // finishReason generacji — pusty przebieg bez tekstu jest inaczej leczony przy "length"
  // (reasoning zjadł limit tokenów) niż przy "stop" (model po cichu odmówił w reasoningu).
  finishReason?: string,
): string | null {
  if (telemetry.imageError) return telemetry.imageError;
  if (telemetry.detail.some((d) => d.action !== "skip")) return null;
  if (telemetry.lastError) return telemetry.lastError;
  const reply = text?.trim();
  if (reply) return `Malarz nie wywołał generate_face. Odpowiedź modelu: ${reply.slice(0, 500)}`;
  const fin = finishReason ? ` (finishReason: ${finishReason})` : "";
  return telemetry.detail.length
    ? "Malarz pominął postać i nie wygenerował żadnego obrazu."
    : `Malarz zakończył przebieg bez wywołania narzędzia generate_face${fin}.`;
}
