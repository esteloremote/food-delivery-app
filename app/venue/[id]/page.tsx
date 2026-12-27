"use client";

import { useState, useEffect, useMemo, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { onAuthStateChanged, User } from "firebase/auth";
import {
  collection,
  query,
  where,
  onSnapshot,
  doc,
  getDoc,
  getDocs,
  setDoc,
  arrayUnion,
  arrayRemove,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { checkConsumerTicketQuota } from "@/lib/consumerQuota";
import type { TableStatus } from "@/components/VenueMap";
import {
  getTodayIsoDate,
  getTodayGreekDayName,
  isSlotActiveToday,
  getSlotRemainingTables,
  timeToMinutes,
  parseTimeWindowEndDate,
  formatDaysSummary,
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
  days?: number[];
  isActive?: boolean;
  specificDate?: string;
  dailyBookings?: Record<string, number>;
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
  highlights?: string[];
  features?: string[];
  tableStatus?: TableStatus;
  takeawayReady?: boolean;
  isPublished?: boolean;
  subscriptionStatus?: string;
  subscription?: {
    status?: string;
  };
}

interface CreatedTicket {
  ticketCode: string;
  venueName: string;
  timeWindow: string;
  discount: string;
  partySize: number;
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
  onSelect,
}: {
  slot: SlotDeal;
  onSelect: () => void;
}) {
  const { label, isExpired } = useSlotCountdown(slot.timeWindow);
  const isAvailable = slot.availableTables > 0 && !isExpired;

  return (
    <div className="bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] p-4 rounded-2xl flex flex-col justify-between space-y-3 transition">
      <div className="flex justify-between items-start gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-base font-extrabold text-white">
              ⏰ {slot.timeWindow}
            </span>
            {label && (
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold ${
                  isExpired
                    ? "bg-red-500/15 text-red-400 border border-red-500/30"
                    : "bg-[#FF6D00]/15 text-[#FF6D00] border border-[#FF6D00]/40"
                }`}
              >
                ⏳ {label}
              </span>
            )}
          </div>
          <div className="text-sm text-[#FF6D00] font-extrabold">
            {slot.discount}
          </div>
          <div className="text-[11px] text-[#9B9BA3]">
            {formatDaysSummary(slot.days, slot.dayOfWeek)}
          </div>
        </div>
        <span className="text-xs bg-[#0A0A0C] text-white font-semibold px-2.5 py-1 rounded-lg border border-[#2A2A2E] shrink-0">
          {slot.availableTables} τραπέζια
        </span>
      </div>

      <button
        type="button"
        disabled={!isAvailable}
        onClick={onSelect}
        className="w-full py-2.5 bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold rounded-xl text-xs transition disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
      >
        {isExpired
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
  const [isFavorite, setIsFavorite] = useState(false);
  const [venue, setVenue] = useState<VenueDetails | null>(null);
  const [venueLoading, setVenueLoading] = useState(true);
  const [rawSlots, setRawSlots] = useState<SlotDeal[]>([]);

  const [selectedSlot, setSelectedSlot] = useState<SlotDeal | null>(null);
  const [partySize, setPartySize] = useState(2);
  const [orderMode, setOrderMode] = useState<"dine-in" | "takeaway">("dine-in");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdTicket, setCreatedTicket] = useState<CreatedTicket | null>(null);

  useEffect(() => {
    let unsubUser = () => {};
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      unsubUser();
      if (user) {
        unsubUser = onSnapshot(doc(db, "users", user.uid), (snap) => {
          const favs = snap.exists() ? snap.data().favorites : [];
          setIsFavorite(
            Array.isArray(favs) && venue ? favs.includes(venue.id) : false
          );
        });
      } else {
        setIsFavorite(false);
      }
    });
    return () => {
      unsubAuth();
      unsubUser();
    };
  }, [venue]);

  useEffect(() => {
    const fetchVenue = async () => {
      setVenueLoading(true);
      try {
        const docRef = doc(db, "venues", venueIdOrSlug);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          setVenue({
            id: docSnap.id,
            ...(docSnap.data() as Omit<VenueDetails, "id">),
          });
        } else {
          const qSlug = query(
            collection(db, "venues"),
            where("slug", "==", venueIdOrSlug)
          );
          const querySnap = await getDocs(qSlug);
          if (!querySnap.empty) {
            const firstDoc = querySnap.docs[0];
            setVenue({
              id: firstDoc.id,
              ...(firstDoc.data() as Omit<VenueDetails, "id">),
            });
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
          byNameMap.set(d.id, {
            id: d.id,
            ...(d.data() as Omit<SlotDeal, "id">),
          });
        });
        syncMerged();
      }
    );

    return () => {
      unsubById();
      unsubByName();
    };
  }, [venue]);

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
          timeToMinutes(a.timeWindow.split(/[-–]/)[0] || "00:00") -
          timeToMinutes(b.timeWindow.split(/[-–]/)[0] || "00:00")
      );
  }, [rawSlots]);

  const toggleFavorite = async () => {
    if (!venue) return;
    if (!currentUser) {
      router.push("/login");
      return;
    }
    try {
      await setDoc(
        doc(db, "users", currentUser.uid),
        {
          favorites: isFavorite ? arrayRemove(venue.id) : arrayUnion(venue.id),
        },
        { merge: true }
      );
    } catch (err) {
      console.error("Favorite toggle error:", err);
    }
  };

  const handleBooking = async () => {
    if (!venue || !selectedSlot || selectedSlot.availableTables <= 0) return;

    if (!currentUser) {
      router.push("/login");
      return;
    }

    setIsSubmitting(true);

    try {
      const quota = await checkConsumerTicketQuota(currentUser.uid);
      if (!quota.canBook) {
        alert(
          quota.reason ||
            "Έφτασες το μηνιαίο όριο εισιτηρίων. Αναβάθμισε σε Απεριόριστα (€2,99/μήνα) από το Προφίλ!"
        );
        router.push("/account");
        return;
      }

      const todayIso = getTodayIsoDate();
      const todayDate = new Date().toLocaleDateString("el-GR");

      const qExisting = query(
        collection(db, "bookings"),
        where("customerId", "==", currentUser.uid),
        where("date", "==", todayDate)
      );
      const snapExisting = await getDocs(qExisting);
      const userTodayBookings = snapExisting.docs.map((d) => d.data());

      if (userTodayBookings.filter((b) => b.status === "confirmed").length >= 3) {
        alert(
          "Έχεις φτάσει το μέγιστο όριο (3 ενεργές κρατήσεις σήμερα). Ακύρωσε ή εξαργύρωσε μία για να συνεχίσεις."
        );
        return;
      }

      if (
        userTodayBookings.some(
          (b) =>
            b.status === "confirmed" && b.timeWindow === selectedSlot.timeWindow
        )
      ) {
        alert(
          `Έχεις ήδη κράτηση για τη χρονοθυρίδα "${selectedSlot.timeWindow}".`
        );
        return;
      }

      const cleanPrefix =
        venue.name
          .replace(/[^A-Za-zΑ-Ωα-ω0-9]/g, "")
          .substring(0, 3)
          .toUpperCase() || "BO";
      const code = `${cleanPrefix}-${Math.floor(1000 + Math.random() * 9000)}`;
      const slotRef = doc(db, "slots", selectedSlot.id);
      const newBookingRef = doc(collection(db, "bookings"));

      await runTransaction(db, async (transaction) => {
        const slotSnap = await transaction.get(slotRef);
        if (!slotSnap.exists()) throw new Error("Η προσφορά δεν υπάρχει πλέον.");

        const slotData = slotSnap.data();
        const totalTables = slotData.totalTables ?? slotData.availableTables ?? 0;
        const isRecurring =
          (Array.isArray(slotData.days) && slotData.days.length > 0) ||
          Boolean(slotData.dayOfWeek && slotData.dayOfWeek !== "Σήμερα");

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
          orderMode,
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

      setCreatedTicket({
        ticketCode: code,
        venueName: venue.name,
        timeWindow: selectedSlot.timeWindow,
        discount: selectedSlot.discount,
        partySize,
      });
      setSelectedSlot(null);
    } catch (err) {
      console.error(err);
      alert(
        err instanceof Error ? err.message : "Σφάλμα κατά την κράτηση."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (venueLoading) {
    return (
      <div className="min-h-screen bg-[#0A0A0C] text-[#9B9BA3] flex items-center justify-center text-sm">
        Φόρτωση καταστήματος...
      </div>
    );
  }

  const effectiveSubStatus =
    venue?.subscription?.status || venue?.subscriptionStatus || "active";

  if (!venue || venue.isPublished === false || effectiveSubStatus === "past_due") {
    return (
      <div className="min-h-screen bg-[#0A0A0C] text-white flex flex-col items-center justify-center p-6 space-y-4">
        <h1 className="text-2xl font-extrabold">
          Το κατάστημα δεν είναι διαθέσιμο
        </h1>
        <p className="text-[#9B9BA3] text-sm text-center max-w-md">
          Το κατάστημα που αναζητάς δεν δέχεται κρατήσεις αυτή τη στιγμή.
        </p>
        <Link
          href="/explore"
          className="px-5 py-2.5 bg-[#FF6D00] text-black rounded-xl text-xs font-extrabold"
        >
          ← Επιστροφή στις προσφορές
        </Link>
      </div>
    );
  }

  const features = Array.isArray(venue.features) ? venue.features : [];
  const highlights = Array.isArray(venue.highlights) ? venue.highlights : [];
  const takeawayReady = venue.takeawayReady !== false;

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-white pb-16 antialiased">
      {/* Hero Image */}
      <div className="relative w-full h-64 md:h-80">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={
            venue.image ||
            "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80"
          }
          alt={venue.name}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0C] via-black/35 to-transparent" />
        <div className="absolute top-4 left-4 right-4 max-w-2xl mx-auto flex justify-between items-center">
          <Link
            href="/explore"
            className="px-3.5 py-2 bg-[#0A0A0C]/85 hover:bg-[#18181B] text-white backdrop-blur-md rounded-xl text-xs font-bold border border-[#2A2A2E] transition"
          >
            ← Πίσω
          </Link>
          <button
            type="button"
            onClick={toggleFavorite}
            aria-label="Αγαπημένο"
            className={`w-10 h-10 rounded-xl backdrop-blur-md border text-lg grid place-items-center cursor-pointer transition ${
              isFavorite
                ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                : "bg-[#0A0A0C]/85 border-[#2A2A2E] text-white"
            }`}
          >
            {isFavorite ? "♥" : "♡"}
          </button>
        </div>
      </div>

      <main className="max-w-2xl mx-auto px-4 -mt-12 relative z-10 space-y-6">
        {/* Κάρτα Πληροφοριών Καταστήματος */}
        <div className="bg-[#18181B] border border-[#2A2A2E] p-5 sm:p-6 rounded-3xl space-y-4">
          <div className="flex flex-col sm:flex-row justify-between sm:items-start gap-3">
            <div>
              <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-[#FF6D00] bg-[#FF6D00]/15 px-2.5 py-1 rounded-full border border-[#FF6D00]/35">
                {venue.category}
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-white mt-2">
                {venue.name}
              </h1>
              <p className="text-xs text-[#9B9BA3] mt-1">📍 {venue.area}</p>
            </div>

            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${venue.name} ${venue.address || venue.area}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 bg-[#0A0A0C] hover:border-[#FF6D00] text-white rounded-xl text-xs font-bold border border-[#2A2A2E] transition inline-flex items-center gap-1.5 self-start"
            >
              <span>🗺️</span> Οδηγίες
            </a>
          </div>

          {venue.description && (
            <p className="text-sm text-[#9B9BA3] leading-relaxed pt-3 border-t border-[#2A2A2E]">
              {venue.description}
            </p>
          )}

          {/* Χαρακτηριστικά Καταστήματος (17 features) */}
          {features.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {features.map((feat) => (
                <span
                  key={feat}
                  className="text-[11px] bg-[#0A0A0C] border border-[#2A2A2E] text-white px-2.5 py-1 rounded-full"
                >
                  ✓ {feat}
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#2A2A2E] text-xs">
            <div>
              <span className="text-[#9B9BA3] block">Διεύθυνση</span>
              <strong className="text-white">{venue.address || "—"}</strong>
            </div>
            <div>
              <span className="text-[#9B9BA3] block">Τηλέφωνο</span>
              <strong className="text-white">{venue.phone || "—"}</strong>
            </div>
            <div>
              <span className="text-[#9B9BA3] block">Ωράριο</span>
              <strong className="text-white">{venue.hours || "—"}</strong>
            </div>
          </div>
        </div>

        {/* Σημερινές Προσφορές */}
        <section className="space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-extrabold">
              Διαθέσιμες Προσφορές Σήμερα
            </h2>
            <span className="text-xs text-[#9B9BA3]">
              {todaySlots.length} διαθέσιμες
            </span>
          </div>

          {todaySlots.length === 0 ? (
            <div className="p-8 bg-[#18181B] border border-[#2A2A2E] rounded-2xl text-center text-xs text-[#9B9BA3]">
              Δεν υπάρχουν ενεργές προσφορές για σήμερα σε αυτό το κατάστημα.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {todaySlots.map((s) => (
                <VenueSlotCard
                  key={s.id}
                  slot={s}
                  onSelect={() => {
                    setSelectedSlot(s);
                    setOrderMode(
                      venue.tableStatus === "full" && takeawayReady
                        ? "takeaway"
                        : "dine-in"
                    );
                  }}
                />
              ))}
            </div>
          )}
        </section>

        {/* Δημοφιλή Πιάτα */}
        {highlights.length > 0 && (
          <section className="bg-[#18181B] border border-[#2A2A2E] p-5 rounded-3xl space-y-3">
            <h3 className="text-sm font-extrabold">Δημοφιλή Πιάτα &amp; Επιλογές</h3>
            <div className="flex flex-wrap gap-2">
              {highlights.map((item) => (
                <span
                  key={item}
                  className="px-3 py-1.5 bg-[#0A0A0C] border border-[#2A2A2E] text-xs font-medium text-white rounded-xl"
                >
                  🍴 {item}
                </span>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Modal Επιβεβαίωσης Κράτησης */}
      {selectedSlot && (
        <div
          onClick={() => setSelectedSlot(null)}
          className="fixed inset-0 bg-black/75 flex items-end sm:items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#18181B] border border-[#2A2A2E] p-6 rounded-3xl max-w-sm w-full space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-extrabold text-lg">{venue.name}</h3>
                <p className="text-xs text-[#9B9BA3]">
                  ⏰ {selectedSlot.timeWindow} ·{" "}
                  <strong className="text-[#FF6D00]">
                    {selectedSlot.discount}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSlot(null)}
                className="text-[#9B9BA3] hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={venue.tableStatus === "full"}
                onClick={() => setOrderMode("dine-in")}
                className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-40 ${
                  orderMode === "dine-in"
                    ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                    : "bg-[#0A0A0C] border-[#2A2A2E] text-white"
                }`}
              >
                🍽️ Στο κατάστημα
              </button>
              <button
                type="button"
                disabled={!takeawayReady}
                onClick={() => setOrderMode("takeaway")}
                className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-40 ${
                  orderMode === "takeaway"
                    ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                    : "bg-[#0A0A0C] border-[#2A2A2E] text-white"
                }`}
              >
                🛍️ Take away
              </button>
            </div>

            {orderMode === "dine-in" && (
              <div className="flex items-center justify-between bg-[#0A0A0C] border border-[#2A2A2E] rounded-xl px-4 py-2.5">
                <span className="text-xs font-bold text-[#9B9BA3]">Άτομα</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPartySize((p) => Math.max(1, p - 1))}
                    className="w-8 h-8 rounded-lg bg-[#18181B] border border-[#2A2A2E] font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <b className="w-5 text-center text-sm">{partySize}</b>
                  <button
                    type="button"
                    onClick={() => setPartySize((p) => Math.min(12, p + 1))}
                    className="w-8 h-8 rounded-lg bg-[#18181B] border border-[#2A2A2E] font-bold cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            <p className="text-[11px] text-[#9B9BA3]">
              🛡️ Διακριτική κράτηση: το κατάστημα βλέπει μόνο άτομα, ώρα και
              κωδικό.
            </p>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleBooking}
              className="w-full py-3.5 bg-[#FF6D00] hover:bg-[#F05100] text-black rounded-[14px] text-sm font-extrabold transition disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? "Έκδοση κωδικού..." : "Ολοκλήρωση κράτησης"}
            </button>
          </div>
        </div>
      )}

      {/* Modal QR Κράτησης */}
      {createdTicket && (
        <div
          onClick={() => setCreatedTicket(null)}
          className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0A0A0C] border border-[#2A2A2E] rounded-3xl p-6 max-w-sm w-full space-y-4 text-center"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#FF6D00]">
                Η κράτησή σου
              </span>
              <button
                type="button"
                onClick={() => setCreatedTicket(null)}
                className="w-8 h-8 rounded-xl bg-[#18181B] border border-[#2A2A2E] text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div>
              <h3 className="text-lg font-extrabold">{createdTicket.venueName}</h3>
              <p className="text-xs text-[#9B9BA3] mt-0.5">
                {createdTicket.discount} · ⏰ {createdTicket.timeWindow} ·{" "}
                {createdTicket.partySize} άτομα
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 w-[220px] mx-auto flex items-center justify-center">
              <QRCodeSVG
                value={`Boost Out:${createdTicket.ticketCode}|${createdTicket.venueName}|${createdTicket.partySize}P`}
                size={188}
              />
            </div>

            <div className="font-mono font-extrabold text-2xl tracking-[0.2em]">
              {createdTicket.ticketCode}
            </div>

            <p className="text-xs text-[#9B9BA3]">
              Δείξε το QR στο κατάστημα. Αν δεν σκανάρει, πες τον κωδικό. Ισχύει
              για μία χρήση.
            </p>

            <button
              type="button"
              onClick={() => setCreatedTicket(null)}
              className="w-full py-3 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm cursor-pointer"
            >
              Εντάξει
            </button>
          </div>
        </div>
      )}
    </div>
  );
}