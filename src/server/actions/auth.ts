"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { defineAction } from "@/server/action";
import { auth } from "@/server/auth";
import { clientIp } from "@/server/client-ip";
import { deleteSessions, findMembership } from "@/server/db/identity";
import { AppError } from "@/server/errors";
import { rateLimit, release } from "@/server/rate-limit";
import { DEMO_EMAIL, DEMO_PASSWORD, isDemoEmail } from "@/server/seed/data";
import { signUpSchema, signupWithWorkspace } from "@/server/services/account";
import { refreshDemoIfStale } from "@/server/services/data";

export const signUp = defineAction(
  signUpSchema,
  async (input) => {
    const ip = clientIp(await headers());
    rateLimit(`signup:${ip}`, 20, 15 * 60_000);
    await signupWithWorkspace(input);
    try {
      await auth.api.signInEmail({
        body: { email: input.email, password: input.password },
        headers: await headers(),
      });
    } catch {
      throw new AppError("ACCOUNT_CREATED", "Account created. Please sign in.");
    }
    redirect("/dashboard");
  },
  { public: true },
);

export const signIn = defineAction(
  z.object({ email: z.string().min(1).max(254), password: z.string().min(1).max(128) }),
  async (input) => {
    // Reserve a slot synchronously BEFORE the (yielding) password check so a parallel burst cannot overshoot, and refund it on success:
    // only failures stay counted. Per (ip, email) at 10 so a stranger cannot easily lock someone out, plus a per-email cap at 50
    // because the client address is untrusted unless TRUST_PROXY is set. The seeded demo account (public password) is exempt.
    const ip = clientIp(await headers());
    const email = input.email.trim().toLowerCase();
    const keys = isDemoEmail(email) ? [] : ([[`signin:${ip}:${email}`, 10], [`signin:${email}`, 50]] as const);
    for (const [key, max] of keys) rateLimit(key, max, 15 * 60_000);
    let userId: string;
    try {
      const res = await auth.api.signInEmail({ body: input, headers: await headers() });
      userId = res.user.id;
    } catch {
      throw new AppError("UNAUTHENTICATED", "Invalid email or password");
    }
    for (const [key] of keys) release(key);
    if (!findMembership(userId)) {
      deleteSessions(userId); // no session is kept for an account without a workspace
      throw new AppError("UNAUTHENTICATED", "This account no longer has a workspace.");
    }
    redirect("/dashboard");
  },
  { public: true },
);

/** One-click "Open demo": signs in as the demo user. Throttled per IP only (never per account), so nobody can lock the demo. */
export const signInDemo = defineAction(
  z.object({}),
  async () => {
    const ip = clientIp(await headers());
    rateLimit(`demo:${ip}`, 60, 15 * 60_000);
    try {
      await auth.api.signInEmail({ body: { email: DEMO_EMAIL, password: DEMO_PASSWORD }, headers: await headers() });
    } catch {
      throw new AppError("NOT_FOUND", "The demo isn't set up. Run `npm run setup`.");
    }
    refreshDemoIfStale(new Date()); // keeps the planted story in the latest complete month
    redirect("/dashboard");
  },
  { public: true },
);

export const signOut = defineAction(
  z.object({}),
  async () => {
    await auth.api.signOut({ headers: await headers() });
    redirect("/login");
  },
  { public: true },
);
