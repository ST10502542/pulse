"use client";

import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { AskAnswer, NumbersRow } from "@/server/insights/types";

// Server-built text only (never user input): splits money, counts and percentages so they get the `num` style.
const NUMBER = /(\$?\d[\d,]*(?:\.\d+)?%?)/;

export function Prose({ text }: { text: string }) {
  return (
    <>
      {text.split(NUMBER).map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="num">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

function NumbersTable({ rows, onNavigate }: { rows: NumbersRow[]; onNavigate: () => void }) {
  // Why-answers carry effect/context (rows sum to the total); every other answer carries previous/current/change.
  const bridge = rows.some((r) => r.effect !== undefined);
  const hasContribution = rows.some((r) => r.contribution);
  const hasLinks = rows.some((r) => r.href);
  const right = "text-right";
  const wide = "hidden sm:table-cell";
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border">
      <Table className="[&_td]:px-2 [&_th]:px-2">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Driver</TableHead>
            {bridge ? (
              <>
                <TableHead scope="col" className={wide}>Context</TableHead>
                <TableHead scope="col" className={right}>Effect</TableHead>
              </>
            ) : (
              <>
                <TableHead scope="col" className={cn(right, wide)}>Previous</TableHead>
                <TableHead scope="col" className={cn(right, wide)}>Current</TableHead>
                <TableHead scope="col" className={right}>Change</TableHead>
                {hasContribution && <TableHead scope="col" className={right}>Effect</TableHead>}
              </>
            )}
            {hasLinks && <TableHead scope="col" className="w-0"><span className="sr-only">Drill down</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={i} className={cn(r.total && "bg-muted/50 font-semibold")}>
              <TableCell className="min-w-28 whitespace-normal">
                {r.label}
                {bridge && r.context && <span className="block text-body-sm font-normal text-muted-foreground sm:hidden">{r.context}</span>}
              </TableCell>
              {bridge ? (
                <>
                  <TableCell className={cn(wide, "whitespace-normal text-muted-foreground")}>{r.context}</TableCell>
                  <TableCell className={right}>{r.effect}</TableCell>
                </>
              ) : (
                <>
                  <TableCell className={cn(right, wide)}>{r.previous}</TableCell>
                  <TableCell className={cn(right, wide)}>{r.current}</TableCell>
                  <TableCell className={right}>{r.change}</TableCell>
                  {hasContribution && <TableCell className={right}>{r.contribution}</TableCell>}
                </>
              )}
              {hasLinks && (
                <TableCell className="text-right">
                  {r.href && (
                    <Link
                      href={r.href}
                      onClick={onNavigate}
                      aria-label={`View ${r.label} in reports`}
                      className="inline-flex size-8 items-center justify-center rounded-sm text-primary hover:bg-muted"
                    >
                      <ChevronRightIcon className="size-4" aria-hidden />
                    </Link>
                  )}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function Suggestions({ items, onPick }: { items: readonly string[]; onPick: (q: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Suggested questions">
      {items.map((s) => (
        <li key={s}>
          <button
            type="button"
            onClick={() => onPick(s)}
            className="min-h-10 rounded-sm bg-secondary px-3 py-1.5 text-left text-body-sm text-secondary-foreground transition-colors duration-(--dur-fast) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none sm:min-h-8"
          >
            {s}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function AnswerView({
  answer,
  onPick,
  onNavigate,
}: {
  answer: AskAnswer;
  onPick: (q: string) => void;
  onNavigate: () => void;
}) {
  const corrected = answer.premiseCorrected === true;
  const rows = answer.numbers ?? [];
  return (
    <article className="space-y-4" data-kind={answer.kind}>
      {(answer.kind === "answer" || corrected || answer.period) && (
        <div className="flex flex-wrap items-center gap-2">
          {answer.kind === "answer" && <Badge className="bg-accent text-accent-foreground">{answer.label}</Badge>}
          {corrected && <Badge variant="outline">Premise corrected</Badge>}
          {answer.period && (
            <span data-numeric className="text-body-sm text-muted-foreground">
              {answer.period.label} vs {answer.period.prevLabel}
            </span>
          )}
        </div>
      )}
      <p className="max-w-prose text-answer">
        <Prose text={answer.message} />
      </p>
      {rows.length > 0 && (
        <details className="group">
          <summary className="inline-flex min-h-10 cursor-pointer items-center gap-1 text-sm font-medium text-primary sm:min-h-8">
            <ChevronRightIcon className="size-4 transition-transform duration-(--dur-fast) group-open:rotate-90" aria-hidden />
            Show the numbers
          </summary>
          <NumbersTable rows={rows} onNavigate={onNavigate} />
        </details>
      )}
      {answer.suggestions && answer.suggestions.length > 0 && <Suggestions items={answer.suggestions} onPick={onPick} />}
    </article>
  );
}
