import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/** Хто діє від імені бота: адмін чи водій, прив'язаний до Telegram. */
export type BotActor = ({ role: "admin"; email: string | null; name: string } | { role: "driver"; email: string | null; driverId: string; name: string }) & { /** Кабінет: "main" або id партнера. */ org: string };

/** Що бот надсилає в Telegram (для перевірки без справжнього бота). */
export type BotCall = { method: string; payload: Record<string, unknown>; id?: number };

/**
 * Контекст бота: замість cookies сесії — прив'язаний Telegram-акаунт, замість
 * сторінки з помилкою — повідомлення в чат. Сховище з сервісним ключем.
 */
export interface BotContext {
  actor: BotActor | null;
  /** Сховище, з яким працюють дії (у пісочниці — копія демо-даних). */
  store?: unknown;
  /** Якщо задано, виклики Telegram не йдуть у мережу, а записуються сюди. */
  outbox?: BotCall[];
}

const als = new AsyncLocalStorage<BotContext>();

export const botContext = () => als.getStore();
export const runInBot = <T>(ctx: BotContext, fn: () => Promise<T>) => als.run(ctx, fn);

/** Помилка дії, яку бот показує людині текстом. */
export class BotError extends Error {}

/** Дія завершилась успішно (у програмі тут був би перехід на іншу сторінку). */
export class BotDone extends Error {}
