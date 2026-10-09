// Pure data, no DB access (the sign-in action imports the demo constants from here).
// The demo credentials are deliberately PUBLIC test values shown on the login page: they are not secrets.
export { DEMO_SLUG } from "./constants";

export const DEMO_DOMAIN = "pulse.test";
export const DEMO_EMAIL = `demo@${DEMO_DOMAIN}`;
export const DEMO_PASSWORD = "demo1234";
export const DEMO_NAME = "Northwind Cloud";
export const DEMO_TZ = "America/New_York";

/** The demo domain is reserved: signup rejects it, so only the seed can create (and reset) the demo account. */
export const isDemoDomain = (email: string) => email.trim().toLowerCase().endsWith(`@${DEMO_DOMAIN}`);
export const isDemoEmail = (email: string) => email.trim().toLowerCase() === DEMO_EMAIL;

/** mulberry32: tiny seeded PRNG so every run produces the same demo. */
export function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
