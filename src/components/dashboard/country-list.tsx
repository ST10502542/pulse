import Link from "next/link";
import { DeltaPill } from "@/components/dashboard/delta-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { figureMoney, formatMoney, fmtPct } from "@/lib/format";
import type { DashboardData } from "@/server/services/dashboard";

/** Every country with revenue, ranked. Always visible: it is the accessible alternative to the map and lists countries the map cannot draw. */
export function CountryList({ countries, periodLabel }: { countries: DashboardData["countries"]; periodLabel: string }) {
  const maxShare = Math.max(1, ...countries.map((c) => c.sharePct));
  return (
    <section aria-labelledby="country-list-title" className="surface flex h-full flex-col p-4 md:p-5">
      <h2 id="country-list-title" className="text-sm font-semibold">
        Country ranking
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{periodLabel}</p>
      {countries.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No country revenue in this period.</p>
      ) : (
        <Table className="mt-3">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="h-8 px-0 text-xs font-medium text-muted-foreground">Country</TableHead>
              <TableHead className="h-8 px-2 text-xs font-medium text-muted-foreground max-sm:hidden">Share</TableHead>
              <TableHead className="h-8 px-0 text-right text-xs font-medium text-muted-foreground">Revenue</TableHead>
              <TableHead className="h-8 pr-0 pl-2 text-right text-xs font-medium text-muted-foreground">Change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {countries.map((c) => (
              <TableRow key={c.code} className="relative">
                <TableCell className="py-2 pr-3 pl-0 whitespace-normal">
                  <Link
                    href={c.href}
                    className="font-medium underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                  >
                    {c.name}
                  </Link>
                  <span data-numeric className="mt-0.5 block text-xs text-muted-foreground sm:hidden">
                    {fmtPct(c.sharePct)}
                    <span className="sr-only"> of revenue</span>
                  </span>
                </TableCell>
                <TableCell className="px-2 py-2 max-sm:hidden">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="w-10 shrink-0">
                      <span className="block h-1 rounded-sm bg-chart-1" style={{ width: `${Math.max(3, (c.sharePct / maxShare) * 100)}%` }} />
                    </span>
                    <span data-numeric className="w-10 text-xs text-muted-foreground">
                      {fmtPct(c.sharePct)}
                      <span className="sr-only"> of revenue</span>
                    </span>
                  </span>
                </TableCell>
                <TableCell data-numeric title={formatMoney(c.revenueCents)} className="px-0 text-right align-middle font-medium">
                  {figureMoney(c.revenueCents)}
                </TableCell>
                <TableCell className="pr-0 pl-2 text-right align-middle">
                  <DeltaPill change={c.changePct} kind="money" goodWhenUp />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
