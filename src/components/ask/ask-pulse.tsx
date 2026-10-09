"use client";

import { ArrowUpIcon, Loader2Icon, SearchIcon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { AnswerView, Suggestions } from "@/components/ask/answer-view";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ask } from "@/server/actions/ask";
import { MAX_QUESTION_LENGTH, SUGGESTED_PROMPTS } from "@/server/insights/prompts";
import type { AskAnswer } from "@/server/insights/types";

const noSubscribe = () => () => {};

/** Command pill in the top bar + dialog. Ctrl/Cmd+K toggles from anywhere. */
export function AskPulse() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AskAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const mac = useSyncExternalStore(noSubscribe, () => /mac|iphone|ipad/i.test(navigator.platform), () => false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function submit(q: string) {
    const text = q.trim();
    if (!text || pending) return;
    setQuestion(text);
    setError(null);
    setAnswer(null);
    start(async () => {
      const r = await ask({ question: text });
      if (r.ok) setAnswer(r.data);
      else setError(r.error.fieldErrors?.question?.[0] ?? r.error.message);
    });
  }

  const keyHint = mac ? "⌘K" : "Ctrl K";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K Meta+K"
        aria-label="Ask Pulse"
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-input bg-background px-2.5 text-sm text-muted-foreground transition-colors duration-(--dur-fast) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none sm:min-w-48 sm:pr-1.5"
      >
        <SearchIcon className="size-4" aria-hidden />
        <span className="hidden sm:inline">Ask Pulse</span>
        <kbd className="ml-auto hidden rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground sm:inline">{keyHint}</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[10vh] max-h-[80vh] translate-y-0 grid-cols-[minmax(0,1fr)] gap-5 overflow-y-auto rounded-2xl p-5 shadow-pop sm:max-w-[min(47.5rem,calc(100%-2rem))]">
          <div>
            <DialogTitle className="text-base font-semibold">Ask Pulse</DialogTitle>
            <DialogDescription className="mt-1">
              Plain-English questions about your numbers. Answers come from your data, not a guess.
            </DialogDescription>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(question);
            }}
            className="space-y-1.5"
          >
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={MAX_QUESTION_LENGTH}
                aria-label="Your question"
                aria-describedby="ask-count"
                placeholder="Ask about your numbers"
                autoComplete="off"
                className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-answer outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              />
              <Button type="submit" size="icon-lg" disabled={pending || !question.trim()} aria-label="Ask">
                {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : <ArrowUpIcon aria-hidden />}
              </Button>
            </div>
            <p id="ask-count" data-numeric className="text-right text-body-sm text-muted-foreground">
              {question.length} / {MAX_QUESTION_LENGTH}
            </p>
          </form>
          <div className="space-y-4">
          <div aria-live="polite" aria-busy={pending}>
            {pending && (
              <div className="space-y-2" role="status">
                <span className="sr-only">Working on your answer</span>
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-11/12" />
                <Skeleton className="h-5 w-2/3" />
              </div>
            )}
            {error && !pending && (
              <p role="alert" className="text-sm text-negative">
                {error}
              </p>
            )}
            {answer && !pending && <AnswerView answer={answer} onPick={submit} onNavigate={() => setOpen(false)} />}
          </div>
          {!answer && !pending && !error && <Suggestions items={SUGGESTED_PROMPTS} onPick={submit} />}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
