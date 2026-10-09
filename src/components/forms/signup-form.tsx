"use client";

import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { FormError, FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { signUp } from "@/server/actions/auth";
import type { ActionResult } from "@/server/action";

type State = { result: ActionResult<unknown> | null; values: Record<string, string> };

// Re-seed field values after a failed submit (React resets uncontrolled forms); never the password.
async function submit(_prev: State, formData: FormData): Promise<State> {
  formData.set("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone);
  const values = Object.fromEntries(["name", "email"].map((k) => [k, String(formData.get(k) ?? "")]));
  return { result: await signUp(null, formData), values };
}

export function SignupForm() {
  const [state, action, pending] = useActionState(submit, { result: null, values: {} });
  const error = state.result && !state.result.ok ? state.result.error : undefined;
  const fe = error?.fieldErrors ?? {};
  // A duplicate email comes back as CONFLICT without fieldErrors; show it under the email field.
  const created = error?.code === "CONFLICT" && error.message.startsWith("Account created");
  const emailError = fe.email?.[0] ?? (error?.code === "CONFLICT" && !created ? error.message : undefined);
  const formError = error && !error.fieldErrors && error.code !== "CONFLICT" ? error.message : undefined;
  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl leading-tight font-semibold">Create your workspace</h1>
        <p className="text-sm text-muted-foreground">Free to start. Your workspace timezone comes from this browser.</p>
      </div>
      <form action={action} className="space-y-4" noValidate>
        <FormError message={formError} />
        {created && (
          <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
            {error.message}{" "}
            <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
              Go to sign in
            </Link>
          </p>
        )}
        <FormField id="name" label="Your name" autoComplete="name" defaultValue={state.values.name} required error={fe.name?.[0]} />
        <FormField id="email" label="Work email" type="email" autoComplete="email" defaultValue={state.values.email} required error={emailError} />
        <FormField
          id="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          placeholder="At least 8 characters"
          error={fe.password?.[0]}
        />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending && <Loader2Icon className="animate-spin" />}
          {pending ? "Creating workspace..." : "Create workspace"}
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
