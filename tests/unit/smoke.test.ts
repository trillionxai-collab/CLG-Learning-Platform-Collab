import { describe, expect, it } from "vitest";
import { formatInr } from "@/lib/money";

describe("formatInr", () => {
  it("formats whole rupees without decimals", () => {
    expect(formatInr(19900)).toBe("₹199");
  });

  it("keeps two decimals for partial rupees and groups lakhs", () => {
    expect(formatInr(19950)).toBe("₹199.50");
    expect(formatInr(12345600)).toBe("₹1,23,456");
  });
});
