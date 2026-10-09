import { addMonths, latestCompleteMonth, todayIn } from "./dates";

// Template data ends in 2026-09; rows are shifted so the newest month is always the latest complete UTC month.
const TEMPLATE_END = "2026-09";
const TEMPLATE = `
date,customer_id,segment,product,country,event_type,amount,billing
2026-02-01,C001,SMB,Starter,US,trial,,monthly
2026-02-03,C001,SMB,Starter,US,new,49.00,monthly
2026-02-03,C012,Mid-Market,"Growth, ""Pro""",AU,new,1944.00,annual
2026-02-05,C002,SMB,Starter,GB,new,49.00,monthly
2026-02-09,C005,Mid-Market,"Growth, ""Pro""",US,trial,,monthly
2026-02-11,C005,Mid-Market,"Growth, ""Pro""",US,new,199.00,monthly
2026-03-03,C001,SMB,Starter,US,renewal,49.00,monthly
2026-03-05,C002,SMB,Starter,GB,renewal,49.00,monthly
2026-03-05,C003,SMB,Starter,DE,trial,,monthly
2026-03-07,C003,SMB,Starter,DE,new,49.00,monthly
2026-03-11,C005,Mid-Market,"Growth, ""Pro""",US,renewal,199.00,monthly
2026-03-13,C006,Mid-Market,"Growth, ""Pro""",CA,new,199.00,monthly
2026-03-17,C009,Enterprise,Düsseldorf Bundle,DE,trial,,monthly
2026-03-19,C009,Enterprise,Düsseldorf Bundle,DE,new,899.00,monthly
2026-04-03,C001,SMB,Starter,US,renewal,49.00,monthly
2026-04-05,C002,SMB,Starter,GB,renewal,49.00,monthly
2026-04-07,C003,SMB,Starter,DE,renewal,49.00,monthly
2026-04-11,C005,Mid-Market,"Growth, ""Pro""",US,renewal,199.00,monthly
2026-04-13,C006,Mid-Market,"Growth, ""Pro""",CA,renewal,199.00,monthly
2026-04-13,C007,Mid-Market,"Growth, ""Pro""",US,trial,,monthly
2026-04-15,C007,Mid-Market,"Growth, ""Pro""",US,new,219.00,monthly
2026-04-19,C009,Enterprise,Düsseldorf Bundle,DE,renewal,899.00,monthly
2026-04-21,C010,Enterprise,"Growth, ""Pro""",GB,new,999.00,monthly
2026-05-03,C001,SMB,Starter,US,renewal,49.00,monthly
2026-05-05,C002,SMB,Starter,GB,renewal,49.00,monthly
2026-05-05,C013,Enterprise,Düsseldorf Bundle,FR,new,8640.00,annual
2026-05-07,C003,SMB,Starter,DE,renewal,49.00,monthly
2026-05-09,C004,SMB,Starter,FR,new,59.00,monthly
2026-05-11,C005,Mid-Market,"Growth, ""Pro""",US,renewal,199.00,monthly
2026-05-13,C006,Mid-Market,"Growth, ""Pro""",CA,renewal,199.00,monthly
2026-05-15,C007,Mid-Market,"Growth, ""Pro""",US,renewal,219.00,monthly
2026-05-17,C008,Mid-Market,Düsseldorf Bundle,DE,new,249.00,monthly
2026-05-19,C009,Enterprise,Düsseldorf Bundle,DE,renewal,899.00,monthly
2026-05-21,C010,Enterprise,"Growth, ""Pro""",GB,renewal,999.00,monthly
2026-06-03,C001,SMB,Starter,US,renewal,49.00,monthly
2026-06-05,C002,SMB,Starter,GB,renewal,49.00,monthly
2026-06-07,C003,SMB,Starter,DE,renewal,49.00,monthly
2026-06-09,C004,SMB,Starter,FR,renewal,59.00,monthly
2026-06-11,C005,Mid-Market,"Growth, ""Pro""",US,renewal,199.00,monthly
2026-06-13,C006,Mid-Market,"Growth, ""Pro""",CA,renewal,199.00,monthly
2026-06-15,C007,Mid-Market,"Growth, ""Pro""",US,renewal,219.00,monthly
2026-06-17,C008,Mid-Market,Düsseldorf Bundle,DE,renewal,249.00,monthly
2026-06-19,C009,Enterprise,Düsseldorf Bundle,DE,renewal,899.00,monthly
2026-06-21,C010,Enterprise,"Growth, ""Pro""",GB,renewal,999.00,monthly
2026-06-21,C011,Enterprise,Düsseldorf Bundle,US,trial,,monthly
2026-06-23,C011,Enterprise,Düsseldorf Bundle,US,new,1099.00,monthly
2026-07-03,C001,SMB,Starter,US,renewal,49.00,monthly
2026-07-05,C002,SMB,Starter,GB,churn,0,monthly
2026-07-07,C003,SMB,Starter,DE,renewal,49.00,monthly
2026-07-07,C014,SMB,Starter,AU,new,486.00,annual
2026-07-09,C004,SMB,Starter,FR,renewal,59.00,monthly
2026-07-11,C005,Mid-Market,"Growth, ""Pro""",US,renewal,199.00,monthly
2026-07-13,C006,Mid-Market,"Growth, ""Pro""",CA,renewal,199.00,monthly
2026-07-15,C007,Mid-Market,"Growth, ""Pro""",US,renewal,219.00,monthly
2026-07-17,C008,Mid-Market,Düsseldorf Bundle,DE,renewal,249.00,monthly
2026-07-19,C009,Enterprise,Düsseldorf Bundle,DE,renewal,899.00,monthly
2026-07-21,C010,Enterprise,"Growth, ""Pro""",GB,renewal,999.00,monthly
2026-07-23,C011,Enterprise,Düsseldorf Bundle,US,renewal,1099.00,monthly
2026-08-03,C001,SMB,Starter,US,renewal,49.00,monthly
2026-08-07,C003,SMB,Starter,DE,renewal,49.00,monthly
2026-08-09,C004,SMB,Starter,FR,renewal,59.00,monthly
2026-08-11,C005,Mid-Market,"Growth, ""Pro""",US,renewal,199.00,monthly
2026-08-13,C006,Mid-Market,"Growth, ""Pro""",CA,churn,0,monthly
2026-08-15,C007,Mid-Market,"Growth, ""Pro""",US,renewal,219.00,monthly
2026-08-17,C008,Mid-Market,Düsseldorf Bundle,DE,renewal,249.00,monthly
2026-08-19,C009,Enterprise,Düsseldorf Bundle,DE,renewal,899.00,monthly
2026-08-21,C010,Enterprise,"Growth, ""Pro""",GB,renewal,999.00,monthly
2026-08-23,C011,Enterprise,Düsseldorf Bundle,US,renewal,1099.00,monthly
2026-09-03,C001,SMB,Starter,US,renewal,49.00,monthly
2026-09-07,C003,SMB,Starter,DE,renewal,49.00,monthly
2026-09-09,C004,SMB,Starter,FR,renewal,59.00,monthly
2026-09-11,C005,Mid-Market,"Growth, ""Pro""",US,renewal,199.00,monthly
2026-09-15,C007,Mid-Market,"Growth, ""Pro""",US,renewal,219.00,monthly
2026-09-17,C008,Mid-Market,Düsseldorf Bundle,DE,renewal,249.00,monthly
2026-09-19,C009,Enterprise,Düsseldorf Bundle,DE,renewal,899.00,monthly
2026-09-21,C010,Enterprise,"Growth, ""Pro""",GB,churn,0,monthly
2026-09-23,C011,Enterprise,Düsseldorf Bundle,US,renewal,1099.00,monthly
`.trim();

function shift(line: string, n: number) {
  const m = /^(\d{4}-\d{2})(-\d{2})/.exec(line);
  return m ? addMonths(m[1], n) + line.slice(7) : line; // header passes through; days are <= 23 so no overflow
}

export function sampleCsv(now: Date = new Date()) {
  const n = monthsBetween(TEMPLATE_END, latestCompleteMonth(todayIn("UTC", now)));
  return TEMPLATE.split("\n").map((l) => shift(l, n)).join("\n") + "\n";
}

const monthsBetween = (a: string, b: string) => {
  const idx = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1;
  return idx(b) - idx(a);
};
