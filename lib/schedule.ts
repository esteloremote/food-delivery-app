export const DAYS_OF_WEEK = [
  { key: "Δευτέρα", short: "Δευ", jsDay: 1 },
  { key: "Τρίτη", short: "Τρί", jsDay: 2 },
  { key: "Τετάρτη", short: "Τετ", jsDay: 3 },
  { key: "Πέμπτη", short: "Πέμ", jsDay: 4 },
  { key: "Παρασκευή", short: "Παρ", jsDay: 5 },
  { key: "Σάββατο", short: "Σάβ", jsDay: 6 },
  { key: "Κυριακή", short: "Κυρ", jsDay: 0 },
] as const;

export interface ScheduleSlotLike {
  dayOfWeek?: string;
  specificDate?: string;
  totalTables?: number;
  availableTables?: number;
  dailyBookings?: Record<string, number>;
}

/** Τοπική ημερομηνία σε μορφή YYYY-MM-DD (χωρίς UTC μετατόπιση) */
export function getTodayIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Μετατρέπει ελληνική ημερομηνία "19/12/2026" σε "2026-12-19" (για παλιές κρατήσεις) */
export function elDateToIso(elDate?: string): string | null {
  if (!elDate) return null;
  const parts = elDate.split("/");
  if (parts.length !== 3) return null;
  const [d, m, y] = parts;
  return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/** Επιστρέφει το όνομα της σημερινής ημέρας στα ελληνικά (π.χ. "Σάββατο") */
export function getTodayGreekDayName(date: Date = new Date()): string {
  const found = DAYS_OF_WEEK.find((d) => d.jsDay === date.getDay());
  return found ? found.key : "Δευτέρα";
}

/** Ελέγχει αν ένα slot ισχύει σήμερα */
export function isSlotActiveToday(
  slot: ScheduleSlotLike,
  todayIso: string = getTodayIsoDate(),
  todayGreekDay: string = getTodayGreekDayName()
): boolean {
  const day = slot.dayOfWeek || "Σήμερα";

  if (day === "Σήμερα") {
    // Παλιά slots χωρίς specificDate εμφανίζονται σήμερα, νέα μόνο στη συγκεκριμένη ημερομηνία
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

  // Για επαναλαμβανόμενα εβδομαδιαία slots χωρίς κρατήσεις ακόμα για τη σημερινή ημερομηνία
  const isRecurring = Boolean(slot.dayOfWeek && slot.dayOfWeek !== "Σήμερα");
  if (isRecurring) {
    return total;
  }

  return Math.max(0, slot.availableTables ?? total);
}

/** Μετατρέπει "HH:MM" σε λεπτά. Για ώρα λήξης, το "00:00" λογίζεται ως 1440 (τέλος ημέρας). */
export function timeToMinutes(timeStr: string, isEndTime = false): number {
  const parts = timeStr.trim().split(":");
  if (parts.length < 2) return 0;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return 0;
  if (isEndTime && h === 0 && m === 0) return 24 * 60;
  return h * 60 + m;
}

/** Ελέγχει αν δύο χρονοθυρίδες (π.χ. "22:00 - 00:00") επικαλύπτονται */
export function isTimeOverlapping(windowA: string, windowB: string): boolean {
  const [startAStr, endAStr] = windowA.split("-");
  const [startBStr, endBStr] = windowB.split("-");
  if (!startAStr || !endAStr || !startBStr || !endBStr) return false;

  const startA = timeToMinutes(startAStr, false);
  const endA = timeToMinutes(endAStr, true);
  const startB = timeToMinutes(startBStr, false);
  const endB = timeToMinutes(endBStr, true);

  return Math.max(startA, startB) < Math.min(endA, endB);
}

/** Υπολογίζει τη σωστή Date λήξης για countdown (υποστηρίζει λήξη 00:00 / μετά τα μεσάνυχτα) */
export function parseTimeWindowEndDate(
  timeWindow: string,
  now: Date = new Date()
): Date | null {
  const parts = timeWindow.split("-");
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

  // Αν η ώρα λήξης είναι μεσάνυχτα ή μετά τα μεσάνυχτα (π.χ. 22:00 - 00:00 ή 23:00 - 01:00)
  if (endTotal <= startTotal) {
    const nowTotal = now.getHours() * 60 + now.getMinutes();
    // Αν δεν έχουμε περάσει ακόμα την ώρα λήξης μετά τα μεσάνυχτα, η λήξη είναι αύριο
    if (nowTotal >= endTotal) {
      target.setDate(target.getDate() + 1);
    }
  }

  return target;
}