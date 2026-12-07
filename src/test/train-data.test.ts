import { describe, expect, it } from "vitest";
import { delayedTime, findTrain } from "@/lib/train-data";
describe("Train search", () => {
  it("finds an exact train number", () => {
    expect(findTrain("12951")?.name).toBe("Mumbai Rajdhani Express");
  });
  it("finds a name without case sensitivity", () => {
    expect(findTrain("  VANDE BHARAT ")?.number).toBe("22436");
  });
  it("does not return a train for empty or unknown input", () => {
    expect(findTrain("")).toBeUndefined();
    expect(findTrain("99999")).toBeUndefined();
  });
});
describe("Journey time calculations", () => {
  it("adds delay to a scheduled arrival", () => {
    expect(delayedTime("21:13", 12)).toBe("21:25");
  });
  it("wraps delayed arrivals across midnight", () => {
    expect(delayedTime("23:55", 12)).toBe("00:07");
  });
  it("preserves origin and destination placeholders", () => {
    expect(delayedTime("—", 12)).toBe("—");
  });
});
