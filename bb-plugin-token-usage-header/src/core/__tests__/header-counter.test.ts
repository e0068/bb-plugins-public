import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { formatPrice, formatTokenCount, headerCounterText } from "../format";

const totals = (total: number, cost: number, unpricedModels: string[] = []) => ({ total, cost, unpricedModels });

describe("headerCounterText", () => {
  it("shows only the thread's cost on a phone — the same figure as the popover's Cost row", () => {
    expect(headerCounterText(totals(1_100_000, 1.43), true)).toBe("$1.43");
  });

  it("shows tokens and cost on a wide screen", () => {
    expect(headerCounterText(totals(1_100_000, 1.43), false)).toBe("1.1M · $1.43");
  });

  it("keeps the lower-bound mark of a partly unpriced session on a phone", () => {
    expect(headerCounterText(totals(5_000, 2, ["kimi-k2"]), true)).toBe("≥ $2.00");
  });

  it("is always the popover's price on a phone and the price behind the tokens on a wide screen", () => {
    fc.assert(
      fc.property(fc.nat(), fc.double({ min: 0, max: 1e6, noNaN: true }), (total, cost) => {
        const t = totals(total, cost);
        expect(headerCounterText(t, true)).toBe(formatPrice(cost, []));
        expect(headerCounterText(t, false)).toBe(`${formatTokenCount(total)} · ${formatPrice(cost, [])}`);
      }),
    );
  });
});
