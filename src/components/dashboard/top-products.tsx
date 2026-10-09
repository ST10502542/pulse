import Link from "next/link";
import { DeltaPill } from "@/components/dashboard/delta-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { figureMoney, formatMoney, fmtPct } from "@/lib/format";
import type { DashboardData } from "@/server/services/dashboard";

/** Ranked products for the selected period. Share is a thin bar (length scaled to the largest share) plus the exact percent. */
export function TopProducts({ products, periodLabel }: { products: DashboardData["topProducts"]; periodLabel: string }) {
  const maxShare = Math.max(1, ...products.filter((p) => !p.isOther).map((p) => p.sharePct));
  return (
    <section aria-labelledby="top-products-title" className="surface flex h-full flex-col p-4 md:p-5">
      <h2 id="top-products-title" className="text-sm font-semibold">
        Top products
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{periodLabel}</p>
      {products.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No product revenue in this period.</p>
      ) : (
        <Table className="mt-3">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="h-8 px-0 text-xs font-medium text-muted-foreground">Product</TableHead>
              <TableHead className="h-8 px-0 text-right text-xs font-medium text-muted-foreground">Revenue</TableHead>
              <TableHead className="h-8 pr-0 pl-2 text-right text-xs font-medium text-muted-foreground">Change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.map((p) => {
              const other = p.isOther;
              return (
                <TableRow key={p.isOther ? "other" : `p:${p.name}`}>
                  <TableCell className="min-w-0 py-2.5 pr-3 pl-0 whitespace-normal">
                    {p.href && !other ? (
                      <Link href={p.href} className="font-medium underline-offset-4 hover:underline">
                        {p.name}
                      </Link>
                    ) : (
                      <span className={other ? "text-muted-foreground" : "font-medium"}>{p.name}</span>
                    )}
                    <span className="mt-1.5 flex items-center gap-2">
                      <span aria-hidden className="w-20 shrink-0">
                        {!other && <span className="block h-1 rounded-sm bg-chart-1" style={{ width: `${Math.max(3, (p.sharePct / maxShare) * 100)}%` }} />}
                      </span>
                      <span data-numeric className="text-xs text-muted-foreground">
                        {fmtPct(p.sharePct)}
                        <span className="sr-only"> of revenue</span>
                      </span>
                    </span>
                  </TableCell>
                  <TableCell data-numeric title={formatMoney(p.revenueCents)} className="px-0 text-right align-top font-medium">
                    <span className="inline-block py-2.5"><span className="sm:hidden">{figureMoney(p.revenueCents)}</span><span className="max-sm:hidden">{formatMoney(p.revenueCents)}</span></span>
                  </TableCell>
                  <TableCell className="pr-0 pl-2 text-right align-top">
                    <span className="inline-block py-2.5">
                      <DeltaPill change={other ? null : p.changePct} kind="money" goodWhenUp />
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
