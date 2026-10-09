import { sampleCsv } from "@/server/domain/sample-csv";

/** Public sample file, regenerated so its newest month is always the latest complete month (UTC). */
export function GET() {
  return new Response(sampleCsv(), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="sample-pulse.csv"',
      "cache-control": "public, max-age=3600",
    },
  });
}
