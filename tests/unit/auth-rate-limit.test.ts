import { describe, expect, it } from "vitest";
import { clientIp } from "@/server/client-ip";
import { rateLimit, release } from "@/server/rate-limit";

const KEY = "signin:1.2.3.4:a@b.co";
const WINDOW = 15 * 60_000;

describe("sign-in rate limit (AC-S1-5)", () => {
  it("the 11th failed attempt for the same ip+email is RATE_LIMITED", () => {
    for (let i = 0; i < 10; i++) rateLimit(KEY, 10, WINDOW);
    expect(() => rateLimit(KEY, 10, WINDOW)).toThrowError(expect.objectContaining({ code: "RATE_LIMITED" }));
  });

  it("other keys are unaffected, and the window resets", () => {
    expect(() => rateLimit("signin:other", 10, WINDOW)).not.toThrow();
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) rateLimit("signin:w", 10, WINDOW, t0);
    expect(() => rateLimit("signin:w", 10, WINDOW, t0)).toThrow();
    expect(() => rateLimit("signin:w", 10, WINDOW, t0 + WINDOW + 1)).not.toThrow();
  });

  it("a refunded (successful) attempt does not count", () => {
    for (let i = 0; i < 50; i++) {
      rateLimit("signin:ok", 10, WINDOW);
      release("signin:ok");
    }
    expect(() => rateLimit("signin:ok", 10, WINDOW)).not.toThrow();
  });

  it("client ip is only read behind a trusted proxy, rightmost entry", () => {
    const h = new Headers({ "x-forwarded-for": "6.6.6.6, 9.9.9.9" });
    expect(clientIp(h, false)).toBe("shared");
    expect(clientIp(h, true)).toBe("9.9.9.9");
  });
});
