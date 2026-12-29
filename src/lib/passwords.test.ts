import { describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
const { makePassword, seal, unseal } = await import("./passwords");

describe("паролі доступів", () => {
  it("легко продиктувати: два слова латинкою і чотири цифри", () => {
    const all = Array.from({ length: 200 }, makePassword);
    for (const p of all) expect(p).toMatch(/^[a-z]{3,}-[a-z]{3,}-\d{4}$/);
    expect(new Set(all).size).toBeGreaterThan(195);
  });
  it("шифр повертає той самий пароль, а з іншим ключем — нічого", () => {
    const k = randomBytes(32);
    const s = seal("kalyna-sokil-4827", k);
    expect(s).not.toContain("kalyna");
    expect(unseal(s, k)).toBe("kalyna-sokil-4827");
    expect(unseal(s, randomBytes(32))).toBeNull();
  });
});
