export const FLASH_DEAL_DURATION_MS = 30 * 60 * 1000; // 30 λεπτά
export const BOUNTY_DURATION_MS = 10 * 60 * 1000; // 10 λεπτά
export const SQUAD_HOLD_DURATION_MS = 15 * 60 * 1000; // 15 λεπτά

export interface LiveDealVenueLike {
  panicDealActive?: boolean;
  panicDealExpiresAt?: number | null;
  panicDealTables?: number;
  bountyActive?: boolean;
  bountyExpiresAt?: number | null;
  bountyTables?: number;
}

export interface SquadMember {
  id: string;
  name: string;
  joinedAt: number;
}

export interface SquadHoldDoc {
  id: string;
  venueId: string;
  venueSlug: string;
  venueName: string;
  venueArea: string;
  bestDiscount: string;
  hostId: string;
  hostName: string;
  targetSize: number;
  members: SquadMember[];
  expiresAt: number;
  status: "active" | "completed" | "cancelled";
}

/** Ελέγχει αν το Flash Deal (30') είναι πραγματικά ενεργό, δεν έχει λήξει και έχει τραπέζια */
export function isFlashDealLive(
  venue?: LiveDealVenueLike | null,
  nowMs: number = Date.now()
): boolean {
  if (!venue?.panicDealActive) return false;
  if (typeof venue.panicDealExpiresAt === "number" && venue.panicDealExpiresAt <= nowMs) {
    return false;
  }
  const tables = venue.panicDealTables ?? 3;
  return tables > 0;
}

/** Ελέγχει αν το No-Show Bounty (10') είναι πραγματικά ενεργό, δεν έχει λήξει και έχει τραπέζι */
export function isBountyLive(
  venue?: LiveDealVenueLike | null,
  nowMs: number = Date.now()
): boolean {
  if (!venue?.bountyActive) return false;
  if (typeof venue.bountyExpiresAt === "number" && venue.bountyExpiresAt <= nowMs) {
    return false;
  }
  const tables = venue.bountyTables ?? 1;
  return tables > 0;
}

/** Μορφοποίηση χιλιοστών δευτερολέπτου σε MM:SS */
export function formatCountdownMs(diffMs: number): string {
  const totalSec = Math.max(0, Math.floor(diffMs / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}