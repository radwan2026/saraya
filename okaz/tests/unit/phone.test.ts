import { describe, it, expect } from "vitest";
import { normalizeLibyanPhone, maskPhone } from "@/server/lib/phone";

describe("Libyan phone normalisation", () => {
  it.each([["0912345678", "+218912345678"], ["912345678", "+218912345678"], ["+218 92 345 6789", "+218923456789"], ["00218943456789", "+218943456789"], ["218953456789", "+218953456789"]])(
    "%s → %s", (i, o) => expect(normalizeLibyanPhone(i)).toBe(o));
  it.each(["0812345678", "091234567", "+201001234567", "abc", "", "0972345678"])("rejects %s", (i) => expect(normalizeLibyanPhone(i)).toBeNull());
  it("masks for display", () => expect(maskPhone("+218912345678")).not.toContain("2345"));
});
