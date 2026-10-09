import { z } from "zod";
import { auth } from "@/server/auth";
import { createWorkspaceWithOwner, deleteUser, findUserByEmail } from "@/server/db/identity";
import { isValidTimeZone } from "@/server/domain/dates";
import { conflict, validation } from "@/server/errors";
import { isDemoDomain } from "@/server/seed/data";

export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.email("Enter a valid email address").refine((e) => !isDemoDomain(e), "This email domain is reserved for the demo"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128, "Password must be at most 128 characters"),
  timezone: z.string().max(64).default("UTC"),
});
export type SignUpInput = z.input<typeof signUpSchema>;

// Generic on purpose (AC-S1-2): "already in use" would reveal that the account exists.
const DUPLICATE = "Could not create an account with these details.";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "workspace";

/** Creates user + workspace + member. No session is created (autoSignIn is off). */
export async function signupWithWorkspace(input: SignUpInput) {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    throw validation(z.flattenError(parsed.error).fieldErrors as Record<string, string[]>);
  }
  const { name, email, password, timezone } = parsed.data;

  if (findUserByEmail(email)) throw conflict(DUPLICATE);
  let userId: string;
  try {
    const res = await auth.api.signUpEmail({ body: { name, email, password } });
    userId = res.user.id;
  } catch (e) {
    if (findUserByEmail(email)) throw conflict(DUPLICATE);
    throw e;
  }
  // Better Auth answers a duplicate email with a synthetic user (anti-enumeration), so confirm the row is real.
  if (findUserByEmail(email)?.id !== userId) throw conflict(DUPLICATE);

  const workspaceId = crypto.randomUUID();
  try {
    createWorkspaceWithOwner(
      {
        id: workspaceId,
        name: `${name}'s workspace`,
        slug: `${slugify(name)}-${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`,
        timezone: isValidTimeZone(timezone) ? timezone : "UTC",
      },
      userId,
    );
  } catch (e) {
    deleteUser(userId); // cascades to account and session
    throw e;
  }
  return { userId, workspaceId };
}
