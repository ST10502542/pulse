"use client";

import { AlertTriangleIcon, Loader2Icon, UploadIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ImportSummary as BaseSummary, RowError } from "@/server/domain/csv";

type ImportSummary = BaseSummary & { hasData?: boolean };
type Failure ={ message: string; rowErrors: RowError[]; totalErrors: number };
const MAX_BYTES = 10 * 1024 * 1024;
const BAD_SIZE = "CSV files must be between 1 byte and 10 MB."; // same wording as the server
const GENERIC = "Something went wrong. Please try again.";
const COLUMNS = ["date", "customer_id", "segment", "product", "country", "event_type", "amount", "billing"] as const;
const n = (x: number) => x.toLocaleString("en-US");

/** POSTs the same File to the preview or commit endpoint; failures are normalised to a Failure. */
async function send(mode: "preview" | "commit", file: File): Promise<{ summary: ImportSummary } | { failure: Failure }> {
  const body = new FormData();
  body.set("file", file);
  try {
    const res = await fetch(`/api/import?mode=${mode}`, { method: "POST", body });
    const json = await res.json();
    if (res.ok) return { summary: json.summary };
    const e = json?.error ?? {};
    return { failure: { message: e.message ?? GENERIC, rowErrors: e.rowErrors ?? [], totalErrors: e.totalErrors ?? 0 } };
  } catch {
    return { failure: { message: GENERIC, rowErrors: [], totalErrors: 0 } };
  }
}

export function ImportFlow({ replaces: pageReplaces }: { replaces: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [over, setOver] = useState(false);
  const replaces = summary?.hasData ?? pageReplaces; // preview value is fresher than the page prop

  // The file input disables while checking, which drops focus to <body>; move it to the result.
  useEffect(() => {
    if (summary) previewRef.current?.focus();
  }, [summary]);
  useEffect(() => {
    if (failure) errorRef.current?.focus();
  }, [failure]);

  function reset() {
    setFile(null);
    setSummary(null);
    setFailure(null);
    if (input.current) input.current.value = "";
  }

  async function choose(f: File | undefined) {
    if (!f) return;
    setSummary(null);
    setFailure(null);
    setFile(f);
    if (!f.name.toLowerCase().endsWith(".csv")) return setFailure({ message: "Upload a .csv file.", rowErrors: [], totalErrors: 0 });
    if (f.size < 1 || f.size > MAX_BYTES) return setFailure({ message: BAD_SIZE, rowErrors: [], totalErrors: 0 });
    setBusy("preview");
    const r = await send("preview", f);
    setBusy(null);
    if ("summary" in r) setSummary(r.summary);
    else setFailure(r.failure);
  }

  async function commit() {
    if (!file) return;
    setBusy("commit");
    const r = await send("commit", file);
    if ("failure" in r) {
      setBusy(null);
      setConfirming(false);
      setSummary(null);
      return setFailure(r.failure);
    }
    toast.success(`Imported ${n(r.summary.rows)} rows`);
    router.push("/dashboard"); // busy stays set until navigation, so the button cannot double-submit
    router.refresh();
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    if (!busy) void choose(e.dataTransfer.files[0]);
  }

  return (
    <div className="space-y-4">
      <label
        htmlFor="import-file"
        onDragOver={(e) => e.preventDefault()}
        onDragEnter={() => setOver(true)}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={onDrop}
        className={cn(
          "surface flex cursor-pointer flex-col items-center gap-2 border-dashed p-8 text-center transition-colors duration-(--dur-fast) has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background",
          over && "border-ring bg-accent",
          busy && "pointer-events-none opacity-60",
        )}
      >
        {busy === "preview" ? <Loader2Icon className="size-5 animate-spin motion-reduce:animate-none" aria-hidden /> : <UploadIcon className="size-5 text-muted-foreground" aria-hidden />}
        <span className="text-sm font-semibold">{busy === "preview" ? "Checking file..." : "Drop a CSV here, or choose a file"}</span>
        <span className="text-xs text-muted-foreground">{file ? file.name : "A .csv file up to 10 MB. Nothing is saved until you confirm."}</span>
        <input
          ref={input}
          id="import-file"
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          disabled={busy !== null}
          onChange={(e) => void choose(e.target.files?.[0])}
        />
      </label>

      {failure && (
        <section role="alert" className="surface space-y-3 p-4 md:p-5">
          <p ref={errorRef} tabIndex={-1} className="text-sm font-semibold text-negative outline-none">{failure.message}</p>
          {failure.rowErrors.length > 0 && (
            <>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-0">Row</TableHead>
                    <TableHead>Column</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {failure.rowErrors.map((e, i) => (
                    <TableRow key={i}>
                      <TableCell data-numeric className="pl-0 align-top">{e.row}</TableCell>
                      <TableCell className="align-top font-mono text-body-sm">{e.column}</TableCell>
                      <TableCell className="align-top whitespace-normal">{e.reason}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {failure.totalErrors > failure.rowErrors.length && (
                <p data-numeric className="text-xs text-muted-foreground">
                  and {n(failure.totalErrors - failure.rowErrors.length)} more
                </p>
              )}
            </>
          )}
        </section>
      )}

      {summary && (
        <section aria-labelledby="preview-title" className="surface space-y-4 p-4 md:p-5">
          <h2 id="preview-title" ref={previewRef} tabIndex={-1} className="text-base font-semibold outline-none">Preview</h2>
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {[
              ["Rows", n(summary.rows)],
              ["Customers", n(summary.customers)],
              ["Date range", `${formatDate(summary.dateFrom)} to ${formatDate(summary.dateTo)}`],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs font-medium text-muted-foreground">{k}</dt>
                <dd data-numeric className="mt-0.5 text-sm font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          {summary.warnings.churnWithoutCustomer > 0 && (
            <p role="status" className="flex items-start gap-2 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              {n(summary.warnings.churnWithoutCustomer)} churn {summary.warnings.churnWithoutCustomer === 1 ? "row has" : "rows have"} no earlier
              purchase for that customer and will not count.
            </p>
          )}
          <div>
            <p className="text-xs text-muted-foreground">First {summary.sample.length} rows</p>
            <Table className="mt-2">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {COLUMNS.map((c) => (
                    <TableHead key={c} className={cn("font-mono text-body-sm", c === "amount" && "text-right")}>{c}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.sample.map((r, i) => (
                  <TableRow key={i}>
                    {COLUMNS.map((c) => (
                      <TableCell key={c} className={cn(c === "amount" && "text-right")}>{r[c]}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={busy !== null} onClick={() => setConfirming(true)}>
              {busy === "commit" && <Loader2Icon className="animate-spin motion-reduce:animate-none" />}
              {busy === "commit" ? "Importing..." : replaces ? "Replace data" : `Import ${n(summary.rows)} rows`}
            </Button>
            <Button variant="outline" disabled={busy !== null} onClick={reset}>Choose a different file</Button>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={replaces ? "Replace all data?" : `Import ${n(summary?.rows ?? 0)} rows?`}
        description={
          replaces
            ? `This permanently deletes every event in this workspace${summary ? ` and replaces it with ${n(summary.rows)} rows from ${file?.name}` : ""}. Saved weekly reports are cleared too. This cannot be undone.`
            : `Adds ${n(summary?.rows ?? 0)} rows from ${file?.name} to this workspace.`
        }
        confirmLabel={replaces ? "Replace data" : "Import"}
        destructive={replaces}
        pending={busy === "commit"}
        onConfirm={() => void commit()}
      />
    </div>
  );
}
