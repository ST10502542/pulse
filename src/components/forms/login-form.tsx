"use client";

import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { FormError, FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { signIn, signInDemo } from "@/server/actions/auth";
import type { ActionResult } from "@/server/action";

type State = { result: ActionResult<unknown> | null; email: string };

async function submit(_prev: State, formData: FormData): Promise<State> {
  return { result: await signIn(null, formData), email: String(formData.get("email") ?? "") };
}

export function LoginForm() {
  const [state, action, pending] = useActionState(submit, { result: null, email: "" });
  const [demoPending, startDemo] = useTransition();
  const [demoError, setDemoError] = useState<string>();
  const error = state.result && !state.result.ok ? state.result.error : undefined;
  const busy = pending || demoPending;
  const openDemo = () =>
    startDemo(async () => {
      setDemoError(undefined);
      const res = await signInDemo({}); // redirects on success; only an error result returns
      if (res && !res.ok) setDemoError(res.error.message);
    });
  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl leading-tight font-semibold">Sign in</h1>
        <p className="text-sm text-muted-foreground">Open your workspace to see what moved.</p>
      </div>
      <form action={action} className="space-y-4" noValidate>
        <FormError message={error?.message} />
        <FormField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          defaultValue={state.email}
          required
          error={error?.fieldErrors?.email?.[0]}
        />
        <FormField
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          error={error?.fieldErrors?.password?.[0]}
        />
        <Button type="submit" className="w-full" disabled={busy}>
          {pending && <Loader2Icon className="animate-spin" />}
          {pending ? "Signing in..." : "Sign in"}
        </Button>
      </form>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <Separator className="flex-1" />
        or
        <Separator className="flex-1" />
      </div>
      <div className="space-y-2">
        <FormError message={demoError} />
        <Button type="button" variant="secondary" className="w-full" onClick={openDemo} disabled={busy}>
          {demoPending && <Loader2Icon className="animate-spin" />}
          {demoPending ? "Opening the demo..." : "Open demo"}
        </Button>
        <p className="text-xs text-muted-foreground">Explore a sample company. No sign-up needed.</p>
      </div>
      <p className="text-sm text-muted-foreground">
        New to Pulse?{" "}
        <Link href="/signup" className="font-medium text-primary underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
