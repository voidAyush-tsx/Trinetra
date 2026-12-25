import "server-only";
import { getConfig } from "./config";

export interface Clock {
  now(): Date;
}

export const fixtureClock: Clock = {
  now: () => new Date("2027-01-15T06:30:00Z"),
};

const wallClock: Clock = { now: () => new Date() };

export function getClock(): Clock {
  return getConfig().CLOCK_MODE === "fixture" ? fixtureClock : wallClock;
}

export function after(clock: Clock, delayMs: number) {
  if (!Number.isSafeInteger(delayMs) || delayMs < 0) throw new RangeError("Invalid delay");
  return new Date(clock.now().getTime() + delayMs);
}

const kolkata = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function localTime(date: Date) {
  return `${kolkata.format(date)} IST`;
}
