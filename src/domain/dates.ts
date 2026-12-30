import { z } from "zod";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH = /^(\d{4})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return (
    year >= 1900 &&
    year <= 2999 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

export function isValidIsoMonth(value: string): boolean {
  const m = ISO_MONTH.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  return year >= 1900 && year <= 2999 && month >= 1 && month <= 12;
}

export const IsoDateSchema = z
  .string()
  .refine(isValidIsoDate, "Must be a real calendar date in YYYY-MM-DD form.");
export const IsoMonthSchema = z
  .string()
  .refine(isValidIsoMonth, "Must be a real month in YYYY-MM form.");
export const IsoDateTimeSchema = z
  .string()
  .refine((v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) && !Number.isNaN(Date.parse(v)), {
    message: "Must be an ISO-8601 date-time.",
  });

export type IsoDate = string;
export type IsoMonth = string;
export type IsoDateTime = string;

export function toCsvMonthYear(isoMonth: IsoMonth): string {
  const m = ISO_MONTH.exec(isoMonth);
  if (!m || !isValidIsoMonth(isoMonth)) throw new Error(`Invalid ISO month: ${isoMonth}`);
  return `${m[2]}/${m[1]}`;
}

export function toCsvDate(isoDate: IsoDate): string {
  const m = ISO_DATE.exec(isoDate);
  if (!m || !isValidIsoDate(isoDate)) throw new Error(`Invalid ISO date: ${isoDate}`);
  return `${m[2]}/${m[3]}/${m[1]}`;
}

export function parseCsvMonthYear(value: string): IsoMonth | null {
  const m = /^(\d{2})\/(\d{4})$/.exec(value);
  if (!m) return null;
  const iso = `${m[2]}-${m[1]}`;
  return isValidIsoMonth(iso) ? iso : null;
}

export function parseCsvDate(value: string): IsoDate | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!m) return null;
  const iso = `${m[3]}-${m[1]}-${m[2]}`;
  return isValidIsoDate(iso) ? iso : null;
}

export function addYearsClamped(isoDate: IsoDate, years: number): IsoDate {
  const m = ISO_DATE.exec(isoDate);
  if (!m || !isValidIsoDate(isoDate)) throw new Error(`Invalid ISO date: ${isoDate}`);
  const year = Number(m[1]) + years;
  const month = Number(m[2]);
  const day = Math.min(Number(m[3]), daysInMonth(year, month));
  return `${year}-${m[2]}-${String(day).padStart(2, "0")}`;
}

export function hoursBetween(fromIso: IsoDateTime, toIso: IsoDateTime): number {
  return (Date.parse(toIso) - Date.parse(fromIso)) / 3_600_000;
}

export function addHours(iso: IsoDateTime, hours: number): IsoDateTime {
  return new Date(Date.parse(iso) + hours * 3_600_000).toISOString();
}
