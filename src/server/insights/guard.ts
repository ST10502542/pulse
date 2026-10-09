// Numeric-consistency guard (AC-S4-3, AC-S4-12). The regex has no nested quantifiers: linear time.
export function numbersIn(text: string): Set<string> {
  return new Set((text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replaceAll(",", "")));
}

/** Every number in the message must appear in the display strings the builder formatted. */
export const isConsistent = (message: string, allowed: string[]) => {
  const ok = numbersIn(allowed.join(" "));
  return [...numbersIn(message)].every((n) => ok.has(n));
};

export function sameNumbers(a: string, b: string): boolean {
  const x = numbersIn(a);
  const y = numbersIn(b);
  return x.size === y.size && [...x].every((n) => y.has(n));
}

/** Registers every display string a builder formats, so the guard can check the finished message against them. */
export function collector() {
  const allowed: string[] = [];
  return { allowed, t: (s: string) => (allowed.push(s), s) };
}
