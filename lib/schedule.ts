export const DAYS_OF_WEEK = [
  { key: "Δευτέρα", short: "Δευ", jsDay: 1, mondayIndex: 0 },
  { key: "Τρίτη", short: "Τρί", jsDay: 2, mondayIndex: 1 },
  { key: "Τετάρτη", short: "Τετ", jsDay: 3, mondayIndex: 2 },
  { key: "Πέμπτη", short: "Πέμ", jsDay: 4, mondayIndex: 3 },
  { key: "Παρασκευή", short: "Παρ", jsDay: 5, mondayIndex: 4 },
  { key: "Σάββατο", short: "Σάβ", jsDay: 6, mondayIndex: 5 },
  { key: "Κυριακή", short: "Κυρ", jsDay: 0, mondayIndex: 6 },
] as const;

export interface ScheduleSlotLike {
  dayOfWeek?: string;
  days?: number[]; // 0 = Δευτέρα ... 6 = Κυριακή
  isActive?: boolean;
  specificDate?: string;
  totalTables?: number;
  availableTables?: number;
  dailyBookings?: Record<string, number>;
}

/** Τοπική ημερομηνία σε μορφή YYYY-MM-DD */
export function getTodayIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Μετατρέπει "19/12/2026" σε "2026-12-19" */
export function elDateToIso(elDate?: string): string | null {
  if (!elDate) return null;
  const parts = elDate.split("/");
  if (parts.length !== 3) return null;
  const [d, m, y] = parts;
  return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/** Επιστρέφει το όνομα της σημερινής ημέρας στα ελληνικά (π.χ. "Κυριακή") */
export function getTodayGreekDayName(date: Date = new Date()): string {
  const found = DAYS_OF_WEEK.find((d) => d.jsDay === date.getDay());
  return found ? found.key : "Δευτέρα";
}

/** Επιστρέφει index ημέρας με Δευτέρα=0 ... Κυριακή=6 */
export function getTodayMondayIndex(date: Date = new Date()): number {
  return (date.getDay() + 6) % 7;
}

/** Σύνοψη ημερών (π.χ. "Δευ–Παρ", "Σάβ–Κυρ", "Κάθε μέρα") */
export function formatDaysSummary(days?: number[], fallbackDay?: string): string {
  if (!days || days.length === 0) {
    return fallbackDay || "Σήμερα";
  }
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const key = sorted.join(",");
  if (key === "0,1,2,3,4,5,6") return "Κάθε μέρα";
  if (key === "0,1,2,3,4") return "Δευ–Παρ";
  if (key === "5,6") return "Σάβ–Κυρ";
  return sorted.map((i) => DAYS_OF_WEEK[i]?.short || "").filter(Boolean).join(", ");
}

/** Ελέγχει αν ένα slot ισχύει σήμερα και είναι ενεργό */
export function isSlotActiveToday(
  slot: ScheduleSlotLike,
  todayIso: string = getTodayIsoDate(),
  todayGreekDay: string = getTodayGreekDayName()
): boolean {
  if (slot.isActive === false) return false;

  // Νέο multi-day format (0=Δευ ... 6=Κυρ)
  if (Array.isArray(slot.days) && slot.days.length > 0) {
    const todayIdx =
      DAYS_OF_WEEK.find((d) => d.key === todayGreekDay)?.mondayIndex ??
      getTodayMondayIndex();
    return slot.days.includes(todayIdx);
  }

  // Συμβατότητα με το μονό πεδίο dayOfWeek
  const day = slot.dayOfWeek || "Σήμερα";
  if (day === "Σήμερα") {
    return !slot.specificDate || slot.specificDate === todayIso;
  }

  return day === todayGreekDay;
}

/** Επιστρέφει τα διαθέσιμα τραπέζια ενός slot για μια συγκεκριμένη ημερομηνία (YYYY-MM-DD) */
export function getSlotRemainingTables(
  slot: ScheduleSlotLike,
  dateIso: string = getTodayIsoDate()
): number {
  const total = slot.totalTables ?? slot.availableTables ?? 0;

  if (slot.dailyBookings && typeof slot.dailyBookings[dateIso] === "number") {
    return Math.max(0, total - slot.dailyBookings[dateIso]);
  }

  const isRecurring =
    (Array.isArray(slot.days) && slot.days.length > 0) ||
    Boolean(slot.dayOfWeek && slot.dayOfWeek !== "Σήμερα");

  if (isRecurring) {
    return total;
  }

  return Math.max(0, slot.availableTables ?? total);
}

/** Μετατρέπει "HH:MM" σε λεπτά. Για ώρα λήξης, το "00:00" λογίζεται ως 1440. */
export function timeToMinutes(timeStr: string, isEndTime = false): number {
  const parts = timeStr.trim().split(":");
  if (parts.length < 2) return 0;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return 0;
  if (isEndTime && h === 0 && m === 0) return 24 * 60;
  return h * 60 + m;
}

/** Ελέγχει αν δύο χρονοθυρίδες επικαλύπτονται */
export function isTimeOverlapping(windowA: string, windowB: string): boolean {
  const [startAStr, endAStr] = windowA.split(/[-–]/);
  const [startBStr, endBStr] = windowB.split(/[-–]/);
  if (!startAStr || !endAStr || !startBStr || !endBStr) return false;

  const startA = timeToMinutes(startAStr, false);
  const endA = timeToMinutes(endAStr, true);
  const startB = timeToMinutes(startBStr, false);
  const endB = timeToMinutes(endBStr, true);

  return Math.max(startA, startB) < Math.min(endA, endB);
}

/** Υπολογίζει τη Date λήξης για countdown (υποστηρίζει λήξη 00:00 / μετά τα μεσάνυχτα) */
export function parseTimeWindowEndDate(
  timeWindow: string,
  now: Date = new Date()
): Date | null {
  const parts = timeWindow.split(/[-–]/);
  if (parts.length < 2) return null;

  const startMatch = parts[0].trim().match(/^(\d{1,2}):(\d{2})$/);
  const endMatch = parts[1].trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!startMatch || !endMatch) return null;

  const startHour = parseInt(startMatch[1], 10);
  const startMinute = parseInt(startMatch[2], 10);
  const endHour = parseInt(endMatch[1], 10);
  const endMinute = parseInt(endMatch[2], 10);

  const startTotal = startHour * 60 + startMinute;
  const endTotal = endHour * 60 + endMinute;

  const target = new Date(now);
  target.setHours(endHour, endMinute, 0, 0);

  if (endTotal <= startTotal) {
    const nowTotal = now.getHours() * 60 + now.getMinutes();
    if (nowTotal >= endTotal) {
      target.setDate(target.getDate() + 1);
    }
  }

  return target;
}