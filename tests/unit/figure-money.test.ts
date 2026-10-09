import { describe, expect, it } from "vitest";
import { figureMoney } from "@/lib/format";

describe("figureMoney", () => {
  it.each([
    [204_000_00, "$204K"],
    [2_040_000_00, "$2.04M"],
    [812_000_00, "$812K"],
    [9_400_00, "$9.40K"],
    [999_600_00, "$1.00M"],
    [1_234_00, "$1.23K"],
    [12_34, "$12.34"],
    [99_949, "$999.49"],
    [99_950, "$1.00K"],
    [-99_949, "-$999.49"],
    [0, "$0.00"],
    [-2_040_000_00, "-$2.04M"],
    [3_500_000_000_00, "$3.50B"],
  ])("%i cents -> %s", (cents, out) => expect(figureMoney(cents)).toBe(out));
});
