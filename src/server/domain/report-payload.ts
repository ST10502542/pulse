// Shape of the frozen weekly-report snapshot (report.payload). Types only; SLICE-6 builds the value.
export type Cmp = { current: number; previous: number; change: number | null };
type Share = { revenueCents: number; sharePct: number; changePct: number | null };

export type ReportPayload = {
  week: { start: string; end: string; label: string };
  prevWeek: { start: string; end: string; label: string };
  timezone: string;
  noActivity: boolean;
  kpis: {
    revenue: Cmp;
    newCustomers: Cmp;
    churned: Cmp;
    trials: Cmp;
    mrrEndCents: number;
    customersEnd: number;
  };
  topProducts: (Share & { name: string })[];
  topCountries: (Share & { code: string; name: string })[];
  monthInReview: { label: string; message: string } | null;
  forecast:
    | { ok: true; points: { month: string; cents: number; lowCents: number; highCents: number }[] }
    | { ok: false; reason: string };
};
