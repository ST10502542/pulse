import { describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/auth/[...all]/route";
import nextConfig from "../../next.config";

const req = (path: string, method = "POST") =>
  new Request(`http://localhost:3000${path}`, {
    method,
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: method === "POST" ? JSON.stringify({ email: "demo@pulse.test", password: "demo1234", newPassword: "hijacked1" }) : undefined,
  });

describe("Better Auth HTTP allowlist", () => {
  // Sign-up must go through the action (workspace + reserved demo domain); account edits must never reach the shared demo owner.
  it.each([
    "/api/auth/sign-up/email",
    "/api/auth/sign-in/email",
    "/api/auth/change-password",
    "/api/auth/update-user",
    "/api/auth/delete-user",
    "/api/auth/change-email",
    "/api/auth/GET-SESSION",
    "/api/auth/get-session%2F..%2Fchange-password",
  ])("POST %s -> 404", async (path) => {
    expect((await POST(req(path))).status).toBe(404);
  });

  it("GET of an unlisted path -> 404", async () => {
    expect((await GET(req("/api/auth/list-sessions", "GET"))).status).toBe(404);
  });

  it("get-session stays reachable", async () => {
    expect((await GET(req("/api/auth/get-session", "GET"))).status).toBe(200);
  });
});

describe("security headers", () => {
  it("sets frame, sniffing and CSP headers on every path", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*")!;
    const h = Object.fromEntries(all.headers.map((x) => [x.key, x.value]));
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(h["Content-Security-Policy"]).toContain("object-src 'none'");
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
