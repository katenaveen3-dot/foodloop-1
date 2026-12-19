import type { Donation } from '../types';

export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  const raw = `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
  return raw.slice(0, 64);
}

export function generateOtp(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function truncate(str: string, maxLen: number): string {
  return str.trim().slice(0, maxLen);
}

/** Round coordinates to ~500m neighborhood precision so public listings protect exact donor addresses */
export function fuzzCoordinate(coord: number): number {
  return Math.round(coord * 200) / 200;
}

/** Haversine distance in kilometers */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(km: number | null): string {
  if (km == null || Number.isNaN(km)) return 'Distance unavailable';
  if (km < 1) return `${Math.max(100, Math.round(km * 1000))} m away`;
  return `${km.toFixed(1)} km away`;
}

export function getCountdownInfo(expiresAt: string, nowMs: number = Date.now()): {
  label: string;
  isExpired: boolean;
  isUrgent: boolean;
  hoursLeft: number;
} {
  const exp = new Date(expiresAt).getTime();
  if (Number.isNaN(exp)) {
    return { label: 'Check deadline', isExpired: false, isUrgent: false, hoursLeft: 99 };
  }
  const diffMs = exp - nowMs;
  if (diffMs <= 0) {
    return { label: 'Expired', isExpired: true, isUrgent: false, hoursLeft: 0 };
  }
  const totalMins = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const isUrgent = diffMs <= 3 * 60 * 60 * 1000;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return {
      label: `${days}d ${remHours}h left`,
      isExpired: false,
      isUrgent: false,
      hoursLeft: diffMs / 3600000,
    };
  }
  if (hours >= 1) {
    return {
      label: `${hours}h ${mins}m left`,
      isExpired: false,
      isUrgent,
      hoursLeft: diffMs / 3600000,
    };
  }
  return {
    label: `${Math.max(1, mins)}m left`,
    isExpired: false,
    isUrgent: true,
    hoursLeft: diffMs / 3600000,
  };
}

export function isDonationLive(d: Donation, nowMs: number = Date.now()): boolean {
  if (d.status !== 'Available' && d.status !== 'Requested') return false;
  if (d.remainingQuantity <= 0) return false;
  return !getCountdownInfo(d.expiresAt, nowMs).isExpired;
}

export function getHeroBadge(mealsShared: number): { title: string; nextAt: number; tier: number } {
  if (mealsShared >= 250) return { title: 'Community Guardian', nextAt: 500, tier: 4 };
  if (mealsShared >= 100) return { title: 'Hope Champion', nextAt: 250, tier: 3 };
  if (mealsShared >= 25) return { title: 'Food Rescuer', nextAt: 100, tier: 2 };
  return { title: 'Seed Sharer', nextAt: 25, tier: 1 };
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
