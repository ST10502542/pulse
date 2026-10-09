import type { ReactNode } from "react";
import { Prose } from "@/components/ask/answer-view";
import { monthLabel } from "@/components/dashboard/chart-data";
import { DeltaPill } from "@/components/dashboard/delta-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { figureMoney, formatDateTime, formatMoney, fmtPct } from "@/lib/format";
import type { ReportPayload } from "@/server/domain/report-payload";

const n = (x: number) => x.toLocaleString("en-US");
const TH = "h-8 px-0 text-xs font-medium text-muted-foreground";

/** Exact dollars from 640px up (and in print), compact below so a 360px table keeps its Change column. */
function Money({ cents }: { cents: number }) {
  return (
    <span title={formatMoney(cents)}>
      <span className="sm:hidden">{figureMoney(cents)}</span>
      <span className="max-sm:hidden">{formatMoney(cents)}</span>
    </span>
  );
}

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t pt-6">
      <h2 id={id} className="text-base font-semibold">
        {title}
        {note && <span className="ml-2 text-sm font-normal text-muted-foreground">{note}</span>}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** One cell of a ledger strip: label, figure, change pill, and the comparison in words. */
function Cell({ label, value, title, pill, foot }: { label: string; value: string; title?: string; pill?: ReactNode; foot?: string }) {
  return (
    <div className="p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p data-numeric title={title} className="figure mt-2 text-3xl">
        {value}
      </p>
      {(pill || foot) && (
        <div className="mt-2 flex flex-col items-start gap-2">
          {pill}
          {foot && (
            <p data-numeric className="text-body-sm text-muted-foreground">
              {foot}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const Strip = ({ cols, label, children }: { cols: string; label: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className={`surface grid overflow-hidden ${cols}`}>
    {children}
  </div>
);

type RankRow = { key: string; name: string; muted: boolean; revenueCents: number; sharePct: number; changePct: number | null };

function RankTable({ first, rows, empty }: { first: string; rows: RankRow[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={TH}>{first}</TableHead>
          <TableHead className={`${TH} text-right max-sm:hidden`}>Share</TableHead>
          <TableHead className={`${TH} text-right`}>Revenue</TableHead>
          <TableHead className={`${TH} pl-2 text-right`}>Change</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.key} className="hover:bg-transparent">
            <TableCell className={`py-2.5 pr-3 pl-0 whitespace-normal ${r.muted ? "text-muted-foreground" : "font-medium"}`}>{r.name}</TableCell>
            <TableCell data-numeric className="px-0 text-right max-sm:hidden">
              {fmtPct(r.sharePct)}
            </TableCell>
            <TableCell data-numeric className="px-0 text-right font-medium">
              <Money cents={r.revenueCents} />
            </TableCell>
            <TableCell className="pr-0 pl-2 text-right">
              <DeltaPill change={r.changePct} kind="money" goodWhenUp />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** The saved snapshot as a document. Every figure is read from the payload; nothing is recomputed here (AC-S10-4). */
export function WeeklyReport({ payload: p, generatedAt, workspaceName, timezone }: { payload: ReportPayload; generatedAt: number; workspaceName: string; timezone: string }) {
  const { kpis } = p;
  const countCell = (label: string, c: ReportPayload["kpis"]["newCustomers"], goodWhenUp: boolean) => (
    <Cell
      key={label}
      label={label}
      value={n(c.current)}
      pill={<DeltaPill change={c.change} kind="count" goodWhenUp={goodWhenUp} />}
      foot={`${n(c.previous)} the week before`}
    />
  );
  return (
    <article className="max-w-190 space-y-8">
      <header>
        <p className="text-xs font-medium text-muted-foreground">Weekly report · {workspaceName}</p>
        <h1 className="mt-1 text-2xl leading-tight font-semibold">{p.week.label}</h1>
        <p className="mt-1 text-xs font-medium text-muted-foreground">
          {p.weekChosenByDataEnd === true && "Latest complete week in your data. "}Compared with {p.prevWeek.label}. Generated {formatDateTime(generatedAt, timezone)} ({timezone}).
        </p>
      </header>

      <Section id="week-title" title="This week">
        <div className="space-y-5">
          {p.noActivity ? (
            <div>
              <p className="text-answer">No activity this week.</p>
              <p className="mt-1 max-w-prose text-sm text-muted-foreground">
                Nothing was billed, started or cancelled in the week of {p.week.label}.
                {kpis.revenue.previous > 0 && ` The week before brought in ${formatMoney(kpis.revenue.previous)}.`}
              </p>
            </div>
          ) : (
            <>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Revenue</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <p data-numeric title={formatMoney(kpis.revenue.current)} className="figure text-3xl md:text-figure-xl">
                    {figureMoney(kpis.revenue.current)}
                  </p>
                  <DeltaPill change={kpis.revenue.change} kind="money" goodWhenUp />
                </div>
                <p data-numeric title={formatMoney(kpis.revenue.previous)} className="mt-2 text-body-sm text-muted-foreground">
                  {figureMoney(kpis.revenue.previous)} the week before
                </p>
              </div>
              <Strip cols="grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0" label="Customer activity">
                {countCell("New customers", kpis.newCustomers, true)}
                {countCell("Churned customers", kpis.churned, false)}
                {countCell("Trials started", kpis.trials, true)}
              </Strip>
            </>
          )}
          <Strip cols="grid-cols-2 divide-x" label="Position at week end">
            <Cell label="MRR at week end" value={figureMoney(kpis.mrrEndCents)} title={formatMoney(kpis.mrrEndCents)} />
            <Cell label="Customers at week end" value={n(kpis.customersEnd)} />
          </Strip>
        </div>
      </Section>

      {p.monthInReview && (
        <Section id="review-title" title="Month in review" note={p.monthInReview.label}>
          <p className="max-w-prose text-answer">
            <Prose text={p.monthInReview.message} />
          </p>
        </Section>
      )}

      <Section id="forecast-title" title="Forecast" note="Next 3 months, with the 95% range">
        {p.forecast.ok ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={TH}>Month</TableHead>
                <TableHead className={`${TH} text-right`}>Forecast</TableHead>
                <TableHead className={`${TH} text-right`}>Range</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {p.forecast.points.map((f) => (
                <TableRow key={f.month} className="hover:bg-transparent">
                  <TableCell className="py-2.5 pl-0 font-medium">{monthLabel(f.month)}</TableCell>
                  <TableCell data-numeric title={formatMoney(f.cents)} className="px-0 text-right font-medium">
                    {figureMoney(f.cents)}
                  </TableCell>
                  <TableCell data-numeric className="pr-0 pl-2 text-right text-muted-foreground">
                    {figureMoney(f.lowCents)} to {figureMoney(f.highCents)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">{p.forecast.reason}</p>
        )}
      </Section>

      <Section id="products-title" title="Top products" note={p.week.label}>
        <RankTable
          first="Product"
          empty="No product revenue this week."
          rows={p.topProducts.map((x) => ({ key: x.isOther ? "other" : `p:${x.name}`, name: x.name, muted: x.isOther, revenueCents: x.revenueCents, sharePct: x.sharePct, changePct: x.isOther ? null : x.changePct }))}
        />
      </Section>

      <Section id="geo-title" title="Geography" note="Top 5 countries by revenue">
        <RankTable
          first="Country"
          empty="No country revenue this week."
          rows={p.topCountries.map((x) => ({ key: x.code, name: x.name, muted: false, revenueCents: x.revenueCents, sharePct: x.sharePct, changePct: x.changePct }))}
        />
      </Section>
    </article>
  );
}
