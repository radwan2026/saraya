import { describe, it, expect } from "vitest";
import { offerActionAllowed, canTransition, afterDeliveryConfirmation, afterScheduleAgreement, cashPayer } from "@/server/services/workflow";

describe("offer state machine", () => {
  it("only the recipient can accept/reject/counter, only the sender can withdraw", () => {
    expect(offerActionAllowed("pending", "accept", "recipient", false)).toBeNull();
    expect(offerActionAllowed("pending", "accept", "sender", false)).not.toBeNull();
    expect(offerActionAllowed("pending", "withdraw", "sender", false)).toBeNull();
    expect(offerActionAllowed("pending", "withdraw", "recipient", false)).not.toBeNull();
  });
  it("closed or expired offers cannot change", () => {
    for (const s of ["accepted", "rejected", "countered", "withdrawn", "expired"] as const) expect(offerActionAllowed(s, "accept", "recipient", false)).not.toBeNull();
    expect(offerActionAllowed("pending", "accept", "recipient", true)).not.toBeNull();
  });
});

describe("transaction state machine", () => {
  it("allows the documented transitions only", () => {
    expect(canTransition("accepted", "scheduled")).toBe(true);
    expect(canTransition("completed", "cancelled")).toBe(false);
    expect(canTransition("cancelled", "accepted")).toBe(false);
    expect(canTransition("disputed", "completed")).toBe(true);
    expect(canTransition("accepted", "completed")).toBe(false);
  });
  it("completes only when every party confirmed", () => {
    expect(afterDeliveryConfirmation("scheduled", 1, 2)).toBe("inspection");
    expect(afterDeliveryConfirmation("inspection", 2, 2)).toBe("completed");
    expect(afterDeliveryConfirmation("scheduled", 2, 3)).toBe("inspection");
    expect(afterDeliveryConfirmation("inspection", 3, 3)).toBe("completed");
    expect(() => afterDeliveryConfirmation("accepted", 1, 2)).toThrow();
  });
  it("schedules only when every party agreed", () => {
    expect(afterScheduleAgreement("accepted", 1, 2)).toBe("accepted");
    expect(afterScheduleAgreement("accepted", 2, 2)).toBe("scheduled");
    expect(() => afterScheduleAgreement("completed", 2, 2)).toThrow();
  });
  it("cash difference payer is informational", () => {
    expect(cashPayer("offerer_pays", "a", "b")).toBe("a");
    expect(cashPayer("receiver_pays", "a", "b")).toBe("b");
    expect(cashPayer("none", "a", "b")).toBeNull();
  });
});
