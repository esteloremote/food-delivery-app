"use client";

import { checkConsumerTicketQuota } from "@/lib/consumerQuota";
import { useState, useEffect, useMemo, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { onAuthStateChanged, User } from "firebase/auth";
import {
  collection,
  query,
  where,
  onSnapshot,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import {
  getTodayIsoDate,
  getTodayGreekDayName,
  isSlotActiveToday,
  getSlotRemainingTables,
  timeToMinutes,
  parseTimeWindowEndDate,
} from "@/lib/schedule";

interface SlotDeal {
  id: string;
  venueId?: string;
  venueName: string;
  timeWindow: string;
  discount: string;
  availableTables: number;
  totalTables: number;
  dayOfWeek?: string;
  specificDate?: string;
  dailyBookings?: Record<string, number>;
  isVipOnly?: boolean;
}

interface VenueDetails {
  id: string;
  name: string;
  slug: string;
  category: string;
  area: string;
  address: string;
  phone: string;
  hours: string;
  description: string;
  image: string;
  highlights: string[];
  isPublished?: boolean;
  subscriptionStatus?: string;
  subscription?: {
    status?: string;
  };
}

function useSlotCountdown(timeWindow: string) {
  const [timeLeft, setTimeLeft] = useState<{ label: string; isExpired: boolean }>({
    label: "",
    isExpired: false,
  });

  useEffect(() => {
    const calculate = () => {
      const now = new Date();
      const target = parseTimeWindowEndDate(timeWindow, now);
      if (!target) {
        setTimeLeft({ label: "", isExpired: false });
        return;
      }

      const diff = target.getTime() - now.getTime();
      if (diff <= 0) {
        setTimeLeft({ label: "Έληξε", isExpired: true });
        return;
      }

      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      if (hours > 0) {
        setTimeLeft({ label: `${hours}ώ ${minutes}λ`, isExpired: false });
      } else {
        setTimeLeft({
          label: `${minutes}λ ${seconds < 10 ? "0" : ""}${seconds}δ`,
          isExpired: false,
        });
      }
    };

    calculate();
    const interval = setInterval(calculate, 1000);
    return () => clearInterval(interval);
  }, [timeWindow]);

  return timeLeft;
}

function VenueSlotCard({
  slot,
  userStreak,
  onSelect,
}: {
  slot: SlotDeal;
  userStreak: number;
  onSelect: () => void;
}) {
  const { label, isExpired } = useSlotCountdown(slot.timeWindow);
  const isLockedVip = Boolean(slot.isVipOnly && userStreak < 3);
  const isAvailable = slot.availableTables > 0 && !isExpired && !isLockedVip;
  const isRecurring = Boolean(slot.dayOfWeek && slot.dayOfWeek !== "Σήμερα");

  return (
    <div className="bg-card border border-border-theme p-5 rounded-2xl flex flex-col justify-between space-y-3 shadow-sm hover:border-brand transition">
      <div className="flex justify-between items-start gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-base font-bold text-text-main">
              {slot.timeWindow}
            </span>
            {slot.isVipOnly && (
              <span className="text-[10px] font-bold bg-brand text-white px-2 py-0.5 rounded-full">
                ⭐ VIP
              </span>
            )}
            {label && (
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold ${
                  isExpired
                    ? "bg-red-100 text-red-700 border border-red-200"
                    : "bg-brand-light text-brand-text border border-brand-border"
                }`}
              >
                ⏳ {label}
              </span>
            )}
          </div>
          <div className="text-sm text-brand-text font-bold">{slot.discount}</div>
          <div className="text-[11px] text-text-muted">
            {isRecurring ? `🔁 Κάθε ${slot.dayOfWeek}` : "⚡ Σημερινή Προσφορά"}
          </div>
        </div>
        <span className="text-xs bg-subtle text-text-main font-medium px-2.5 py-1 rounded-lg border border-border-theme shrink-0">
          {slot.availableTables} τραπέζια
        </span>
      </div>

      <button
        type="button"
        disabled={!isAvailable}
        onClick={onSelect}
        className="w-full py-2 bg-brand hover:bg-brand-hover text-white font-bold rounded-xl text-xs transition disabled:opacity-40 shadow-sm cursor-pointer disabled:cursor-not-allowed"
      >
        {isLockedVip
          ? "🔒 Μόνο για VIPs (Streak 3+)"
          : isExpired
          ? "Έληξε"
          : slot.availableTables > 0
          ? "Κράτηση Θέσης"
          : "Εξαντλήθηκε"}
      </button>
    </div>
  );
}

export default function VenueProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const resolvedParams = use(params);
  const venueIdOrSlug = resolvedParams.id;

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userStreak, setUserStreak] = useState(0);
  const [venue, setVenue] = useState<VenueDetails | null>(null);
  const [venueLoading, setVenueLoading] = useState(true);
  const [rawSlots, setRawSlots] = useState<SlotDeal[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<SlotDeal | null>(null);
  const [partySize, setPartySize] = useState(2);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bookingSuccessCode, setBookingSuccessCode] = useState<string | null>(null);

  useEffect(() => {
    let unsubUser = () => {};

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      unsubUser();

      if (user) {
        unsubUser = onSnapshot(
          doc(db, "users", user.uid),
          (snap) => {
            setUserStreak(snap.exists() ? snap.data().streak ?? 0 : 0);
          },
          () => setUserStreak(0)
        );
      } else {
        setUserStreak(0);
      }
    });

    return () => {
      unsubAuth();
      unsubUser();
    };
  }, []);

  useEffect(() => {
    const fetchVenue = async () => {
      setVenueLoading(true);
      try {
        const docRef = doc(db, "venues", venueIdOrSlug);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          setVenue({ id: docSnap.id, ...(docSnap.data() as Omit<VenueDetails, "id">) });
        } else {
          const qSlug = query(collection(db, "venues"), where("slug", "==", venueIdOrSlug));
          const querySnap = await getDocs(qSlug);
          if (!querySnap.empty) {
            const firstDoc = querySnap.docs[0];
            setVenue({ id: firstDoc.id, ...(firstDoc.data() as Omit<VenueDetails, "id">) });
          } else {
            setVenue(null);
          }
        }
      } catch (err) {
        console.error("Σφάλμα φόρτωσης καταστήματος:", err);
      } finally {
        setVenueLoading(false);
      }
    };

    fetchVenue();
  }, [venueIdOrSlug]);

  // Real-time slots με venueId + fallback venueName
  useEffect(() => {
    if (!venue) return;

    const byIdMap = new Map<string, SlotDeal>();
    const byNameMap = new Map<string, SlotDeal>();

    const syncMerged = () => {
      const merged = new Map<string, SlotDeal>([...byNameMap, ...byIdMap]);
      setRawSlots(Array.from(merged.values()));
    };

    const unsubById = onSnapshot(
      query(collection(db, "slots"), where("venueId", "==", venue.id)),
      (snapshot) => {
        byIdMap.clear();
        snapshot.forEach((d) => {
          byIdMap.set(d.id, { id: d.id, ...(d.data() as Omit<SlotDeal, "id">) });
        });
        syncMerged();
      }
    );

    const unsubByName = onSnapshot(
      query(collection(db, "slots"), where("venueName", "==", venue.name)),
      (snapshot) => {
        byNameMap.clear();
        snapshot.forEach((d) => {
          byNameMap.set(d.id, { id: d.id, ...(d.data() as Omit<SlotDeal, "id">) });
        });
        syncMerged();
      }
    );

    return () => {
      unsubById();
      unsubByName();
    };
  }, [venue]);

  // Φιλτράρισμα μόνο των σημερινών slots + σωστή διαθεσιμότητα + χρονολογική ταξινόμηση
  const todaySlots = useMemo(() => {
    const todayIso = getTodayIsoDate();
    const todayGreekDay = getTodayGreekDayName();

    return rawSlots
      .filter((s) => isSlotActiveToday(s, todayIso, todayGreekDay))
      .map((s) => ({
        ...s,
        availableTables: getSlotRemainingTables(s, todayIso),
      }))
      .sort(
        (a, b) =>
          timeToMinutes(a.timeWindow.split("-")[0] || "00:00") -
          timeToMinutes(b.timeWindow.split("-")[0] || "00:00")
      );
  }, [rawSlots]);

  const handleBooking = async () => {
    if (!venue || !selectedSlot || selectedSlot.availableTables <= 0) return;

    if (!currentUser) {
      alert("Παρακαλώ συνδεθείτε για να ολοκληρώσετε την κράτηση.");
      router.push("/login");
      return;
    }

    setIsSubmitting(true);

    try {
      const quota = await checkConsumerTicketQuota(currentUser.uid);
      if (!quota.canBook) {
        alert(
          quota.reason ||
            "Έφτασες το μηνιαίο όριο εισιτηρίων. Αναβάθμισε σε Απεριόριστα (€3/μήνα) από τις Ρυθμίσεις Λογαριασμού!"
        );
        router.push("/account");
        return;
      }

      const todayIso = getTodayIsoDate();
      const todayDate = new Date().toLocaleDateString("el-GR");

      // Έλεγχος ορίου 3 ενεργών κρατήσεων/ημέρα & διπλής κράτησης στην ίδια ώρα
      const qExisting = query(
        collection(db, "bookings"),
        where("customerId", "==", currentUser.uid),
        where("date", "==", todayDate)
      );
      const snapExisting = await getDocs(qExisting);
      const userTodayBookings = snapExisting.docs.map((d) => d.data());

      const activeTodayCount = userTodayBookings.filter(
        (b) => b.status === "confirmed"
      ).length;
      if (activeTodayCount >= 3) {
        alert(
          "Έχετε φτάσει το μέγιστο όριο (3 ενεργά tickets ανά ημέρα). Εξαργυρώστε ή ακυρώστε μία κράτηση για να συνεχίσετε."
        );
        return;
      }

      const hasConflict = userTodayBookings.some(
        (b) =>
          b.status === "confirmed" && b.timeWindow === selectedSlot.timeWindow
      );
      if (hasConflict) {
        alert(
          `Έχετε ήδη κράτηση για τη χρονοθυρίδα "${selectedSlot.timeWindow}".`
        );
        return;
      }

      const cleanPrefix = venue.name.substring(0, 3).toUpperCase();
      const code = `${cleanPrefix}-${Math.floor(1000 + Math.random() * 9000)}`;
      const slotRef = doc(db, "slots", selectedSlot.id);
      const newBookingRef = doc(collection(db, "bookings"));

      await runTransaction(db, async (transaction) => {
        const slotSnap = await transaction.get(slotRef);
        if (!slotSnap.exists()) throw new Error("Το slot δεν υπάρχει πλέον!");

        const slotData = slotSnap.data();
        const totalTables = slotData.totalTables ?? slotData.availableTables ?? 0;
        const isRecurring = Boolean(
          slotData.dayOfWeek && slotData.dayOfWeek !== "Σήμερα"
        );

        const bookedToday =
          typeof slotData.dailyBookings?.[todayIso] === "number"
            ? slotData.dailyBookings[todayIso]
            : isRecurring
            ? 0
            : Math.max(0, totalTables - (slotData.availableTables ?? totalTables));

        if (bookedToday >= totalTables) {
          throw new Error("Εξαντλήθηκαν τα τραπέζια!");
        }

        const nextBooked = bookedToday + 1;
        const nextAvailable = Math.max(0, totalTables - nextBooked);

        transaction.update(slotRef, {
          [`dailyBookings.${todayIso}`]: nextBooked,
          ...(!isRecurring ? { availableTables: nextAvailable } : {}),
        });

        transaction.set(newBookingRef, {
          ticketCode: code,
          venueId: venue.id,
          venueName: venue.name,
          slotId: selectedSlot.id,
          timeWindow: selectedSlot.timeWindow,
          discount: selectedSlot.discount,
          partySize,
          date: todayDate,
          isoDate: todayIso,
          status: "confirmed",
          customerId: currentUser.uid,
          customerEmail: currentUser.email,
          customerName:
            currentUser.displayName || currentUser.email || "Πελάτης",
          createdAt: serverTimestamp(),
        });
      });

      setBookingSuccessCode(code);
      setSelectedSlot(null);
    } catch (err) {
      console.error(err);
      const msg =
        err instanceof Error ? err.message : "Παρουσιάστηκε σφάλμα κατά την κράτηση.";
      alert(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (venueLoading) {
    return (
      <div className="min-h-screen bg-surface text-text-muted flex items-center justify-center text-sm">
        Φόρτωση καταστήματος...
      </div>
    );
  }

  const effectiveSubStatus =
    venue?.subscription?.status || venue?.subscriptionStatus || "active";

  if (!venue || venue.isPublished === false || effectiveSubStatus === "past_due") {
    return (
      <div className="min-h-screen bg-surface text-text-main flex flex-col items-center justify-center p-6 space-y-4">
        <h1 className="text-2xl font-bold">Το κατάστημα δεν είναι διαθέσιμο</h1>
        <p className="text-text-muted text-sm text-center max-w-md">
          Το κατάστημα που αναζητάτε δεν δέχεται κρατήσεις αυτή τη στιγμή ή έχει αφαιρεθεί.
        </p>
        <Link
          href="/explore"
          className="px-4 py-2 bg-brand text-white rounded-xl text-xs font-bold shadow-sm"
        >
          ← Επιστροφή
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface text-text-main pb-16">
      <div className="relative w-full h-72 md:h-96">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={
            venue.image ||
            "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80"
          }
          alt={venue.name}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
        <div className="absolute top-6 left-6 right-6 max-w-5xl mx-auto flex justify-between items-center">
          <Link
            href="/explore"
            className="px-3.5 py-2 bg-card/90 hover:bg-card text-text-main backdrop-blur-md rounded-xl text-xs font-semibold border border-border-theme transition shadow-sm"
          >
            ← Επιστροφή
          </Link>
          <Link
            href="/my-tickets"
            className="px-3.5 py-2 bg-card/90 hover:bg-card text-text-main backdrop-blur-md rounded-xl text-xs font-semibold border border-border-theme transition shadow-sm"
          >
            🎟️ Τα Εισιτήριά μου
          </Link>
        </div>
      </div>

      <main className="max-w-4xl mx-auto px-6 -mt-16 relative z-10 space-y-8">
        <div className="bg-card border border-border-theme p-6 md:p-8 rounded-3xl shadow-lg space-y-4">
          <div className="flex flex-col md:flex-row justify-between md:items-start gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-brand-text bg-brand-light px-2.5 py-1 rounded-md border border-brand-border">
                {venue.category}
              </span>
              <h1 className="text-3xl font-black text-text-main mt-2">{venue.name}</h1>
              <p className="text-sm text-text-muted mt-1">📍 {venue.area}</p>
            </div>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${venue.name} ${venue.address}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 bg-subtle hover:bg-border-theme text-text-main rounded-xl text-xs font-semibold border border-border-theme transition flex items-center justify-center gap-1.5 self-start shadow-sm"
            >
              <span>📍</span> Οδηγίες στο Google Maps
            </a>
          </div>

          {venue.description && (
            <p className="text-sm text-text-muted leading-relaxed pt-2 border-t border-border-theme">
              {venue.description}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-border-theme text-xs text-text-muted">
            <div>
              <span className="text-text-muted block">Διεύθυνση:</span>
              <strong className="text-text-main">{venue.address}</strong>
            </div>
            <div>
              <span className="text-text-muted block">Τηλέφωνο Επικοινωνίας:</span>
              <strong className="text-text-main">{venue.phone}</strong>
            </div>
            <div>
              <span className="text-text-muted block">Ωράριο Λειτουργίας:</span>
              <strong className="text-text-main">{venue.hours}</strong>
            </div>
          </div>
        </div>

        {bookingSuccessCode && (
          <div className="p-6 bg-card border-2 border-brand rounded-3xl flex justify-between items-center shadow-md">
            <div>
              <span className="text-xs font-bold bg-brand-light text-brand-text border border-brand-border px-3 py-1 rounded-full uppercase">
                ✓ Η κράτηση ολοκληρώθηκε!
              </span>
              <p className="text-sm text-text-muted mt-2">
                Ο κωδικός σου είναι:{" "}
                <strong className="text-text-main font-mono text-base">
                  {bookingSuccessCode}
                </strong>
              </p>
            </div>
            <Link
              href="/my-tickets"
              className="px-4 py-2 bg-brand text-white font-bold text-xs rounded-xl hover:bg-brand-hover transition shadow-sm"
            >
              Δες το e-Ticket →
            </Link>
          </div>
        )}

        <section className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-bold text-text-main">
              Διαθέσιμα Happy Hour Slots (Σήμερα)
            </h2>
            <span className="text-xs text-text-muted">
              {todaySlots.length} διαθέσιμα
            </span>
          </div>

          {todaySlots.length === 0 ? (
            <div className="p-8 bg-card border border-border-theme rounded-3xl text-center text-xs text-text-muted">
              Δεν υπάρχουν ενεργές προσφορές για σήμερα σε αυτό το κατάστημα.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {todaySlots.map((s) => (
                <VenueSlotCard
                  key={s.id}
                  slot={s}
                  userStreak={userStreak}
                  onSelect={() => setSelectedSlot(s)}
                />
              ))}
            </div>
          )}
        </section>

        {venue.highlights && venue.highlights.length > 0 && (
          <section className="bg-card border border-border-theme p-6 rounded-3xl space-y-3 shadow-sm">
            <h3 className="text-base font-bold text-text-main">
              Δημοφιλή Πιάτα & Επιλογές
            </h3>
            <div className="flex flex-wrap gap-2 pt-1">
              {venue.highlights.map((item) => (
                <span
                  key={item}
                  className="px-3 py-1.5 bg-subtle border border-border-theme text-xs font-medium text-text-main rounded-xl"
                >
                  🍴 {item}
                </span>
              ))}
            </div>
          </section>
        )}
      </main>

      {selectedSlot && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border-theme p-6 rounded-3xl max-w-sm w-full space-y-4 shadow-2xl">
            <h3 className="font-bold text-lg text-text-main">
              Επιβεβαίωση Κράτησης
            </h3>
            <p className="text-sm text-text-muted">
              {venue.name} ({selectedSlot.timeWindow})
            </p>
            <div className="text-xs text-brand-text font-bold">
              {selectedSlot.discount}
            </div>

            <div>
              <label className="block text-xs text-text-muted mb-1">
                Αριθμός Ατόμων:
              </label>
              <select
                value={partySize}
                onChange={(e) => setPartySize(Number(e.target.value))}
                className="w-full bg-subtle border border-border-theme rounded-xl p-2.5 text-sm text-text-main focus:outline-none focus:border-brand cursor-pointer"
              >
                {[1, 2, 3, 4, 5, 6, 8].map((num) => (
                  <option key={num} value={num}>
                    {num} άτομα
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedSlot(null)}
                className="flex-1 py-2.5 bg-subtle rounded-xl text-sm font-semibold hover:bg-border-theme text-text-main transition cursor-pointer"
              >
                Άκυρο
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleBooking}
                className="flex-1 py-2.5 bg-brand text-white rounded-xl text-sm font-bold hover:bg-brand-hover transition disabled:opacity-50 shadow-sm cursor-pointer"
              >
                {isSubmitting ? "Έκδοση..." : "Έκδοση Ticket"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}