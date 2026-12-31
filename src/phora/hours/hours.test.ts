import { describe, expect, it } from "vitest";
import { drivingInWindow, scheduleTrip } from "./hours";

const drive = (driving: number, before = 0, after = 0) => scheduleTrip({ before, driving, after });

describe("driving hours", () => {
  it("bounds all work before computing shifts", () => {
    expect(() => drive(1, 366 * 24)).toThrow(RangeError);
    expect(() => drive(1, 0, 366 * 24)).toThrow(RangeError);
    expect(() => drive(366 * 24 + 1)).toThrow(RangeError);
  });

  it("fits 7.25 h of driving in an 8-hour window with one break", () => {
    expect(drivingInWindow(8)).toBe(7.25);
    expect(drivingInWindow(5)).toBe(4.5);
    expect(drivingInWindow(24)).toBe(9);
    expect(drivingInWindow(0)).toBe(0);
  });

  it("needs a break after 4.5 h and a daily rest after 9 h", () => {
    expect(drive(4.5)).toMatchObject({ elapsedHours: 4.5, breaks: 0, days: 1 });
    expect(drive(5)).toMatchObject({ elapsedHours: 5.75, breaks: 1, days: 1 });
    expect(drive(9)).toMatchObject({ elapsedHours: 9.75, breaks: 1, dailyRests: 0 });
    expect(drive(10)).toMatchObject({ elapsedHours: 21.75, breaks: 1, dailyRests: 1, days: 2, workHours: 10 });
  });

  it("ends the shift 13 hours after it began, loading included", () => {
    expect(drive(9, 5)).toMatchObject({ dailyRests: 1, elapsedHours: 9 + 5 + 0.75 + 11 });
    expect(drive(0, 13)).toMatchObject({ dailyRests: 0, elapsedHours: 13 });
    expect(drive(0, 14)).toMatchObject({ dailyRests: 1 });
  });

  it("flags more driving than a week allows, and leaves exempt vans alone", () => {
    expect(drive(57).overWeeklyLimit).toBe(true);
    expect(scheduleTrip({ before: 1, driving: 10, after: 1 }, "exempt")).toMatchObject({ elapsedHours: 12, breaks: 0, days: 1 });
  });
});
