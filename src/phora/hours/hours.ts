/**
 * Driving time turned into elapsed time under Regulation (EC) No 561/2006, for
 * one driver. Only the ordinary limits: the 10-hour day, the 9-hour rest, split
 * breaks and ferry rules are exceptions a planner may use, not something to
 * promise a customer. Weekly rest and weekend truck bans are not modelled.
 */
export const LIMITS = {
  drivingBeforeBreak: 4.5,
  breakHours: 0.75,
  drivingPerDay: 9,
  dailyRest: 11,
  drivingPerWeek: 56,
} as const;

/** `exempt` is a van outside the rules; vans over 2.5 t on international work have been inside them since 1 July 2026. */
export type DriverRules = "eu-561" | "exempt";
export const MAX_TRIP_DAYS = 366;
export const MAX_WORK_HOURS = MAX_TRIP_DAYS * 24;

/** Most driving that fits a window, breaks included. */
export function drivingInWindow(windowHours: number): number {
  const cycle = LIMITS.drivingBeforeBreak + LIMITS.breakHours;
  const full = Math.floor(windowHours / cycle);
  const driving = full * LIMITS.drivingBeforeBreak + Math.min(windowHours - full * cycle, LIMITS.drivingBeforeBreak);
  return Math.max(0, Math.min(driving, LIMITS.drivingPerDay));
}

export interface Schedule {
  elapsedHours: number;
  /** Driving and other work: what the driver is paid for. */
  workHours: number;
  breaks: number;
  dailyRests: number;
  /** Shifts started, a fair first guess at the days the truck is taken up. */
  days: number;
  /** Too long for one week, so a weekly rest the schedule leaves out will be needed. */
  overWeeklyLimit: boolean;
}

export function scheduleTrip(work: { before: number; driving: number; after: number }, rules: DriverRules = "eu-561"): Schedule {
  const workHours = work.before + work.driving + work.after;
  if (!(work.before >= 0 && work.driving >= 0 && work.after >= 0 && workHours <= MAX_WORK_HOURS)) {
    throw new RangeError(`Expected 0 to ${MAX_WORK_HOURS} hours of work`);
  }
  if (rules === "exempt") {
    return { elapsedHours: workHours, workHours, breaks: 0, dailyRests: 0, days: Math.max(1, Math.ceil(workHours / 24)), overWeeklyLimit: false };
  }
  const EPS = 1e-9;
  const longestShift = 24 - LIMITS.dailyRest;
  let elapsed = 0;
  let shift = 0;
  let drivenToday = 0;
  let sinceBreak = 0;
  let breaks = 0;
  let dailyRests = 0;
  const spend = (hours: number) => {
    elapsed += hours;
    shift += hours;
  };
  const rest = () => {
    elapsed += LIMITS.dailyRest;
    dailyRests += 1;
    shift = drivenToday = sinceBreak = 0;
  };
  const otherWork = (hours: number) => {
    for (let left = hours; left > EPS; ) {
      if (longestShift - shift <= EPS) rest();
      const now = Math.min(left, longestShift - shift);
      spend(now);
      left -= now;
    }
  };

  otherWork(work.before);
  for (let left = work.driving; left > EPS; ) {
    if (LIMITS.drivingPerDay - drivenToday <= EPS || longestShift - shift <= EPS) {
      rest();
    } else if (LIMITS.drivingBeforeBreak - sinceBreak <= EPS) {
      if (longestShift - shift <= LIMITS.breakHours + EPS) {
        rest();
      } else {
        spend(LIMITS.breakHours);
        breaks += 1;
        sinceBreak = 0;
      }
    } else {
      const now = Math.min(left, LIMITS.drivingBeforeBreak - sinceBreak, LIMITS.drivingPerDay - drivenToday, longestShift - shift);
      spend(now);
      drivenToday += now;
      sinceBreak += now;
      left -= now;
    }
  }
  otherWork(work.after);
  return { elapsedHours: elapsed, workHours, breaks, dailyRests, days: dailyRests + 1, overWeeklyLimit: work.driving > LIMITS.drivingPerWeek };
}
