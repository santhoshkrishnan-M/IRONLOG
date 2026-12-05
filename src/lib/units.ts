import type { DistanceUnit, Unit } from '@/db/types';

export const KG_PER_LB = 0.45359237;
export const M_PER_MI = 1609.344;

export function round(n: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** Converts a stored kilogram value to the user's unit. */
export function toDisplayWeight(kg: number, unit: Unit): number {
  return unit === 'kg' ? round(kg, 2) : round(kg / KG_PER_LB, 1);
}

/** Converts a value entered in the user's unit into kilograms for storage. */
export function fromDisplayWeight(value: number, unit: Unit): number {
  return unit === 'kg' ? value : value * KG_PER_LB;
}

export function formatNumber(n: number, maxDigits = 1): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: maxDigits }).format(n);
}

export function formatWeight(kg: number | null | undefined, unit: Unit, withUnit = true): string {
  if (kg == null) return '-';
  const v = formatNumber(toDisplayWeight(kg, unit), unit === 'kg' ? 2 : 1);
  return withUnit ? `${v} ${unit}` : v;
}

/** Large volumes are abbreviated: 12,400 kg -> 12.4k kg. */
export function formatVolume(kg: number, unit: Unit): string {
  const v = toDisplayWeight(kg, unit);
  if (Math.abs(v) >= 1_000_000) return `${formatNumber(v / 1_000_000, 2)}M ${unit}`;
  if (Math.abs(v) >= 10_000) return `${formatNumber(v / 1000, 1)}k ${unit}`;
  return `${formatNumber(v, 0)} ${unit}`;
}

export function toDisplayDistance(m: number, unit: DistanceUnit): number {
  return unit === 'km' ? round(m / 1000, 3) : round(m / M_PER_MI, 3);
}

export function fromDisplayDistance(value: number, unit: DistanceUnit): number {
  return unit === 'km' ? value * 1000 : value * M_PER_MI;
}

export function formatDistance(m: number | null | undefined, unit: DistanceUnit): string {
  if (m == null) return '-';
  return `${formatNumber(toDisplayDistance(m, unit), 2)} ${unit}`;
}

/** 3725 -> "1:02:05", 95 -> "1:35" */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

/** 3725 -> "1h 2m", 95 -> "1m 35s", 40 -> "40s" */
export function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return sec && m < 10 ? `${m}m ${sec}s` : `${m}m`;
  return `${sec}s`;
}

/** Parses "1:30", "90", "1:02:03" into seconds. Returns null for invalid input. */
export function parseClock(input: string): number | null {
  const t = input.trim();
  if (!t) return null;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return null;
  const parts = t.split(':').map(Number);
  let sec = 0;
  for (const p of parts) sec = sec * 60 + p;
  return sec;
}
