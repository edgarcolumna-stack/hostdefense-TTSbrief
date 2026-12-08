import type { Brand, Tier } from "./types";
import { BRANDS, TIERS } from "./types";

export const BRAND_LABEL: Record<Brand, string> = {
  "optimum-nutrition": "Optimum Nutrition",
  "gat-sport": "GAT Sport",
  "host-defense": "Host Defense",
  "live-durable": "Live Durable",
  "nutrex": "Nutrex",
  "ballboyz": "Ballboyz",
  misc: "Misc",
};

export const BRAND_SHORT: Record<Brand, string> = {
  "optimum-nutrition": "ON",
  "gat-sport": "GAT",
  "host-defense": "HD",
  "live-durable": "LD",
  nutrex: "Nutrex",
  ballboyz: "Ballboyz",
  misc: "Misc",
};

export const TIER_LABEL: Record<Tier, string> = {
  must: "Must do",
  should: "Should do",
  if_time: "If time",
  backlog: "Eventually / backlog",
  week: "This week's priorities",
};

export const TIMEZONE = "America/Denver";

export function isBrand(value: unknown): value is Brand {
  return typeof value === "string" && (BRANDS as readonly string[]).includes(value);
}

export function isTier(value: unknown): value is Tier {
  return typeof value === "string" && (TIERS as readonly string[]).includes(value);
}

export function parseBrands(value: unknown): Brand[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isBrand);
}

export function todayInMountain(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function formatDayLabel(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(utc);
}

export function bumpCarriedDays(current: string | null): string {
  if (!current) return "1";
  const match = current.match(/(\d+)\s*$/);
  if (!match) return "1";
  return String(Number(match[1]) + 1);
}
