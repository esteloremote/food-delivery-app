"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import {
  collection,
  onSnapshot,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
  runTransaction,
  serverTimestamp,
  query,
  where,
  getDocs,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { BoostOutLogo } from "@/components/BoostOutLogo";
import { ConsumerPlanCard } from "@/components/ConsumerPlanCard";
import { checkConsumerTicketQuota } from "@/lib/consumerQuota";
import type { TableStatus } from "@/components/VenueMap";
import {
  getTodayIsoDate,
  getTodayGreekDayName,
  isSlotActiveToday,
  getSlotRemainingTables,
  parseTimeWindowEndDate,
  elDateToIso,
  timeToMinutes,
} from "@/lib/schedule";
import {
  FEATURE_GROUPS,
  CONSUMER_CATEGORIES,
  CAROUSEL_SECTIONS,
  normalizeConsumerCategory,
  calculateDistanceMeters,
  formatDistanceEl,
} from "@/lib/venueFeatures";

// Κρατάμε το export για συμβατότητα με το app/merchant/page.tsx μέχρι τη Φάση Γ
export const VIBE_OPTIONS = [
  "☀️ Έχει ήλιο έξω",
  "🔥 Σόμπες αναμμένες",
  "💻 Χαλαρό για δουλειά",
  "⚽ Δείχνει αγώνα",
];

const ADMIN_EMAILS = [
  "skampanar@gmail.com",
  "olga_dre@yahoo.gr",
  "tommyanastaso@gmail.com",
];

const VenueMap = dynamic(() => import("@/components/VenueMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-96 bg-[#18181B] rounded-2xl border border-[#2A2A2E] flex items-center justify-center text-xs text-[#9B9BA3]">
      Φόρτωση χάρτη...
    </div>
  ),
});

type BottomTab = "home" | "map" | "bookings" | "favorites" | "profile";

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

interface VenueDoc {
  id: string;
  slug: string;
  name: string;
  category: string;
  normalizedCategory: string;
  area: string;
  address: string;
  image: string;
  lat: number;
  lng: number;
  tableStatus: TableStatus;
  takeawayReady: boolean;
  features: string[];
}

interface VenueWithDeals extends VenueDoc {
  slots: SlotDeal[];
  bestSlot: SlotDeal | null;
  bestDiscountNum: number;
  distanceMeters: number | null;
}

interface BookingRecord {
  id: string;
  ticketCode: string;
  venueId?: string;
  venueName: string;
  slotId?: string;
  timeWindow: string;
  discount: string;
  partySize: number;
  date: string;
  isoDate?: string;
  orderMode?: "dine-in" | "takeaway";
  status: "confirmed" | "used" | "checked_in" | "cancelled";
  createdAt?: { toMillis?: () => number };
}

function extractDiscountNumber(discountStr?: string): number {
  if (!discountStr) return 0;
  const match = discountStr.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

function isSlotStillOpen(timeWindow: string, now: Date): boolean {
  const end = parseTimeWindowEndDate(timeWindow, now);
  if (!end) return true;
  return end.getTime() > now.getTime();
}

export default function ExploreMobileAppPage() {
  const router = useRouter();

  // Auth & User Profile Data
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isMerchantUser, setIsMerchantUser] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [userBookings, setUserBookings] = useState<BookingRecord[]>([]);
  const [notifSettings, setNotifSettings] = useState({
    nearbyDeals: true,
    bookingReminder: true,
  });

  // Firestore Venues & Slots
  const [venueList, setVenueList] = useState<VenueDoc[]>([]);
  const [slotList, setSlotList] = useState<SlotDeal[]>([]);
  const [loading, setLoading] = useState(true);

  // Navigation & View States
  const [activeTab, setActiveTab] = useState<BottomTab>("home");
  const [audienceMode, setAudienceMode] = useState<"consumer" | "business">(
    "consumer"
  );

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Όλα");
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<"dine-in" | "takeaway">(
    "dine-in"
  );
  const [filterMinDiscount, setFilterMinDiscount] = useState<number>(0);
  const [filterAreas, setFilterAreas] = useState<string[]>([]);
  const [filterFeatures, setFilterFeatures] = useState<string[]>([]);
  const [filterPartySize, setFilterPartySize] = useState<number>(2);
  const [sortByDistance, setSortByDistance] = useState(false);
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  // Modals: Booking, QR, Paywall
  const [bookingVenue, setBookingVenue] = useState<VenueWithDeals | null>(null);
  const [bookingSlotId, setBookingSlotId] = useState<string>("");
  const [bookingPartySize, setBookingPartySize] = useState<number>(2);
  const [bookingOrderMode, setBookingOrderMode] = useState<
    "dine-in" | "takeaway"
  >("dine-in");
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);

  const [qrModalBooking, setQrModalBooking] = useState<BookingRecord | null>(
    null
  );
  const [paywallVenueName, setPaywallVenueName] = useState<string | null>(null);
  const [paywallLoading, setPaywallLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const carouselRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // 1. Auth + User doc (favorites, notifications) + User bookings
  useEffect(() => {
    let unsubUserDoc = () => {};
    let unsubBookings = () => {};

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      unsubUserDoc();
      unsubBookings();

      if (!user) {
        setIsMerchantUser(false);
        setFavorites([]);
        setUserBookings([]);
        return;
      }

      try {
        const mSnap = await getDoc(doc(db, "merchants", user.uid));
        setIsMerchantUser(mSnap.exists());
      } catch {
        setIsMerchantUser(false);
      }

      unsubUserDoc = onSnapshot(
        doc(db, "users", user.uid),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            setFavorites(Array.isArray(data.favorites) ? data.favorites : []);
            if (data.notifications) {
              setNotifSettings({
                nearbyDeals: data.notifications.nearbyDeals !== false,
                bookingReminder: data.notifications.bookingReminder !== false,
              });
            }
          } else {
            setFavorites([]);
          }
        },
        (err) => {
          if (err.code !== "permission-denied") console.error(err);
        }
      );

      unsubBookings = onSnapshot(
        query(collection(db, "bookings"), where("customerId", "==", user.uid)),
        (snap) => {
          const list: BookingRecord[] = [];
          snap.forEach((d) => {
            list.push({ id: d.id, ...(d.data() as Omit<BookingRecord, "id">) });
          });
          setUserBookings(list);
        },
        (err) => {
          if (err.code !== "permission-denied") console.error(err);
        }
      );
    });

    return () => {
      unsubAuth();
      unsubUserDoc();
      unsubBookings();
    };
  }, []);

  // 2. Real-time Venues
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "venues"), (snap) => {
      const list: VenueDoc[] = [];
      snap.docs.forEach((d, idx) => {
        const data = d.data();
        const subStatus =
          data.subscription?.status || data.subscriptionStatus || "active";
        if (data.isPublished === false || subStatus === "past_due") return;

        const category = data.category || "Εστίαση";
        list.push({
          id: d.id,
          slug: data.slug || d.id,
          name: data.name || "Κατάστημα",
          category,
          normalizedCategory: normalizeConsumerCategory(category),
          area: data.area || "Αθήνα",
          address: data.address || "",
          image:
            data.image ||
            data.imageUrl ||
            "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=600&q=80",
          lat: Number(data.lat) || 37.9753 + idx * 0.004,
          lng: Number(data.lng) || 23.7361 + idx * 0.004,
          tableStatus: (data.tableStatus as TableStatus) || "plenty",
          takeawayReady:
            data.takeawayReady !== undefined
              ? Boolean(data.takeawayReady)
              : true,
          features: Array.isArray(data.features) ? data.features : [],
        });
      });
      setVenueList(list);
      setLoading(false);
    });

    return () => unsub();
  }, []);

  // 3. Real-time Slots
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "slots"), (snap) => {
      const list: SlotDeal[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...(d.data() as Omit<SlotDeal, "id">) });
      });
      setSlotList(list);
    });
    return () => unsub();
  }, []);

  // Venues εμπλουτισμένα με τα σημερινά ανοιχτά slots & απόσταση
  const venuesWithDeals: VenueWithDeals[] = useMemo(() => {
    const now = new Date();
    const todayIso = getTodayIsoDate(now);
    const todayGreekDay = getTodayGreekDayName(now);

    return venueList.map((v) => {
      const activeSlots = slotList
        .filter(
          (s) =>
            (s.venueId === v.id || s.venueName === v.name) &&
            isSlotActiveToday(s, todayIso, todayGreekDay)
        )
        .map((s) => ({
          ...s,
          availableTables: getSlotRemainingTables(s, todayIso),
        }))
        .filter(
          (s) => s.availableTables > 0 && isSlotStillOpen(s.timeWindow, now)
        )
        .sort(
          (a, b) =>
            timeToMinutes(a.timeWindow.split(/[-–]/)[0] || "00:00") -
            timeToMinutes(b.timeWindow.split(/[-–]/)[0] || "00:00")
        );

      let bestSlot: SlotDeal | null = null;
      let bestDiscountNum = 0;
      activeSlots.forEach((s) => {
        const dNum = extractDiscountNumber(s.discount);
        if (!bestSlot || dNum > bestDiscountNum) {
          bestSlot = s;
          bestDiscountNum = dNum;
        }
      });

      const distanceMeters = userCoords
        ? calculateDistanceMeters(userCoords.lat, userCoords.lng, v.lat, v.lng)
        : null;

      return {
        ...v,
        slots: activeSlots,
        bestSlot,
        bestDiscountNum,
        distanceMeters,
      };
    });
  }, [venueList, slotList, userCoords]);

  const availableAreas = useMemo(() => {
    const set = new Set<string>();
    venueList.forEach((v) => {
      if (v.area) set.add(v.area);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "el"));
  }, [venueList]);

  const hasExtraFilters =
    filterMode === "takeaway" ||
    filterMinDiscount > 0 ||
    filterAreas.length > 0 ||
    filterFeatures.length > 0 ||
    sortByDistance;

  const isPlainBrowse =
    selectedCategory === "Όλα" && !searchTerm.trim() && !hasExtraFilters;

  // Φιλτραρισμένα καταστήματα
  const filteredVenues = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();

    const list = venuesWithDeals.filter((v) => {
      if (
        selectedCategory !== "Όλα" &&
        v.normalizedCategory !== selectedCategory
      ) {
        return false;
      }
      if (filterMode === "takeaway" && !v.takeawayReady) {
        return false;
      }
      if (filterMinDiscount > 0 && v.bestDiscountNum < filterMinDiscount) {
        return false;
      }
      if (filterAreas.length > 0 && !filterAreas.includes(v.area)) {
        return false;
      }
      if (
        filterFeatures.length > 0 &&
        !filterFeatures.every((f) => v.features.includes(f))
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${v.name} ${v.area} ${v.category} ${v.normalizedCategory}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      // Όσα έχουν ενεργή προσφορά σήμερα πάντα πρώτα
      const aActive = a.bestSlot ? 1 : 0;
      const bActive = b.bestSlot ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      if (
        sortByDistance &&
        a.distanceMeters !== null &&
        b.distanceMeters !== null
      ) {
        return a.distanceMeters - b.distanceMeters;
      }
      return b.bestDiscountNum - a.bestDiscountNum;
    });
  }, [
    venuesWithDeals,
    selectedCategory,
    filterMode,
    filterMinDiscount,
    filterAreas,
    filterFeatures,
    searchTerm,
    sortByDistance,
  ]);

  const featuredDeals = useMemo(() => {
    return venuesWithDeals
      .filter((v) => v.bestSlot !== null)
      .sort((a, b) => b.bestDiscountNum - a.bestDiscountNum)
      .slice(0, 6);
  }, [venuesWithDeals]);

  const sortedBookings = useMemo(() => {
    const rank = (s: BookingRecord["status"]) =>
      s === "confirmed" ? 0 : s === "checked_in" || s === "used" ? 1 : 2;
    return [...userBookings].sort((a, b) => {
      const r = rank(a.status) - rank(b.status);
      if (r !== 0) return r;
      return (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
    });
  }, [userBookings]);

  const activeBookingsCount = useMemo(
    () => userBookings.filter((b) => b.status === "confirmed").length,
    [userBookings]
  );

  const visitedCount = useMemo(
    () =>
      userBookings.filter(
        (b) => b.status === "checked_in" || b.status === "used"
      ).length,
    [userBookings]
  );

  const favoriteVenues = useMemo(
    () => venuesWithDeals.filter((v) => favorites.includes(v.id)),
    [venuesWithDeals, favorites]
  );

  const mapVenuesData = useMemo(() => {
    return filteredVenues.map((v) => ({
      name: v.name,
      category: v.category,
      area: v.area,
      address: v.address || v.area,
      lat: v.lat,
      lng: v.lng,
      bestDiscount: v.bestDiscountNum > 0 ? `-${v.bestDiscountNum}%` : "Deal",
      tableStatus: v.tableStatus,
      takeawayReady: v.takeawayReady,
    }));
  }, [filteredVenues]);

  // --- ACTIONS ---

  const requestUserLocation = () => {
    if (!navigator.geolocation) {
      alert("Ο browser σου δεν υποστηρίζει εντοπισμό τοποθεσίας.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortByDistance(true);
      },
      () => {
        alert("Ενεργοποίησε την τοποθεσία στον browser για να δεις τα κοντινότερα.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const toggleFavorite = async (venueId: string) => {
    if (!currentUser) {
      router.push("/login");
      return;
    }
    const isFav = favorites.includes(venueId);
    try {
      await setDoc(
        doc(db, "users", currentUser.uid),
        {
          favorites: isFav ? arrayRemove(venueId) : arrayUnion(venueId),
        },
        { merge: true }
      );
    } catch (err) {
      console.error("Favorite toggle error:", err);
    }
  };

  const toggleNotification = async (key: "nearbyDeals" | "bookingReminder") => {
    const next = { ...notifSettings, [key]: !notifSettings[key] };
    setNotifSettings(next);
    if (!currentUser) return;
    try {
      await setDoc(
        doc(db, "users", currentUser.uid),
        { notifications: next },
        { merge: true }
      );
    } catch (err) {
      console.error("Notif save error:", err);
    }
  };

  const openBookingModal = (venue: VenueWithDeals) => {
    if (!venue.bestSlot) {
      router.push(`/venue/${venue.slug}`);
      return;
    }
    if (!currentUser) {
      router.push("/login");
      return;
    }
    setBookingVenue(venue);
    setBookingSlotId(venue.bestSlot.id);
    setBookingPartySize(filterPartySize);
    setBookingOrderMode(
      venue.tableStatus === "full" && venue.takeawayReady
        ? "takeaway"
        : filterMode
    );
  };

  const handleConfirmBooking = async () => {
    if (!bookingVenue || !currentUser) return;
    const chosenSlot =
      bookingVenue.slots.find((s) => s.id === bookingSlotId) ||
      bookingVenue.bestSlot;
    if (!chosenSlot) return;

    setIsSubmittingBooking(true);
    try {
      // 1. Έλεγχος μηνιαίου πλάνου (3 μήνες δωρεάν / 3 εισιτήρια / €2,99 Unlimited)
      const quota = await checkConsumerTicketQuota(currentUser.uid);
      if (!quota.canBook) {
        setBookingVenue(null);
        setPaywallVenueName(bookingVenue.name);
        return;
      }

      const todayIso = getTodayIsoDate();
      const todayDate = new Date().toLocaleDateString("el-GR");

      // 2. Έλεγχος ορίου 3 ενεργών κρατήσεων/ημέρα & διπλής κράτησης ίδιας ώρας
      const qExisting = query(
        collection(db, "bookings"),
        where("customerId", "==", currentUser.uid),
        where("date", "==", todayDate)
      );
      const snapExisting = await getDocs(qExisting);
      const todayBookings = snapExisting.docs.map((d) => d.data());

      if (todayBookings.filter((b) => b.status === "confirmed").length >= 3) {
        alert(
          "Έχεις φτάσει το μέγιστο όριο (3 ενεργές κρατήσεις σήμερα). Ακύρωσε ή εξαργύρωσε μία για να συνεχίσεις."
        );
        return;
      }

      if (
        todayBookings.some(
          (b) =>
            b.status === "confirmed" && b.timeWindow === chosenSlot.timeWindow
        )
      ) {
        alert(
          `Έχεις ήδη κράτηση για τη χρονοθυρίδα "${chosenSlot.timeWindow}".`
        );
        return;
      }

      const cleanPrefix = bookingVenue.name
        .replace(/[^A-Za-zΑ-Ωα-ω0-9]/g, "")
        .substring(0, 3)
        .toUpperCase() || "BO";
      const ticketCode = `${cleanPrefix}-${Math.floor(1000 + Math.random() * 9000)}`;

      const slotRef = doc(db, "slots", chosenSlot.id);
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
          throw new Error("Εξαντλήθηκαν τα τραπέζια για αυτή τη χρονοθυρίδα.");
        }

        const nextBooked = bookedToday + 1;
        const nextAvailable = Math.max(0, totalTables - nextBooked);

        transaction.update(slotRef, {
          [`dailyBookings.${todayIso}`]: nextBooked,
          ...(!isRecurring ? { availableTables: nextAvailable } : {}),
        });

        transaction.set(newBookingRef, {
          ticketCode,
          venueId: bookingVenue.id,
          venueName: bookingVenue.name,
          slotId: chosenSlot.id,
          timeWindow: chosenSlot.timeWindow,
          discount: chosenSlot.discount,
          partySize: bookingPartySize,
          orderMode: bookingOrderMode,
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

      const createdRecord: BookingRecord = {
        id: newBookingRef.id,
        ticketCode,
        venueId: bookingVenue.id,
        venueName: bookingVenue.name,
        slotId: chosenSlot.id,
        timeWindow: chosenSlot.timeWindow,
        discount: chosenSlot.discount,
        partySize: bookingPartySize,
        orderMode: bookingOrderMode,
        date: todayDate,
        isoDate: todayIso,
        status: "confirmed",
      };

      setBookingVenue(null);
      setQrModalBooking(createdRecord);
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : "Σφάλμα κατά την κράτηση.");
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const handleCancelBooking = async (booking: BookingRecord) => {
    if (
      !window.confirm(
        `Ακύρωση της κράτησης ${booking.ticketCode} στο "${booking.venueName}";`
      )
    ) {
      return;
    }

    setCancellingId(booking.id);
    try {
      const bookingRef = doc(db, "bookings", booking.id);
      const isRealSlot =
        Boolean(booking.slotId) &&
        !booking.slotId!.startsWith("panic-") &&
        !booking.slotId!.startsWith("bounty-") &&
        !booking.slotId!.startsWith("rain-") &&
        !booking.slotId!.startsWith("microzone-");

      await runTransaction(db, async (transaction) => {
        const bSnap = await transaction.get(bookingRef);
        if (!bSnap.exists()) throw new Error("Η κράτηση δεν βρέθηκε.");
        if (bSnap.data().status !== "confirmed") {
          throw new Error("Μόνο ενεργές κρατήσεις μπορούν να ακυρωθούν.");
        }

        let slotRef = null;
        let slotSnap = null;
        if (isRealSlot && booking.slotId) {
          slotRef = doc(db, "slots", booking.slotId);
          slotSnap = await transaction.get(slotRef);
        }

        transaction.update(bookingRef, {
          status: "cancelled",
          cancelledAt: serverTimestamp(),
          cancelledBy: "customer",
        });

        if (slotRef && slotSnap && slotSnap.exists()) {
          const slotData = slotSnap.data();
          const totalTables = slotData.totalTables ?? slotData.availableTables ?? 1;
          const bookingIso =
            booking.isoDate || elDateToIso(booking.date) || getTodayIsoDate();
          const isRecurring =
            (Array.isArray(slotData.days) && slotData.days.length > 0) ||
            Boolean(slotData.dayOfWeek && slotData.dayOfWeek !== "Σήμερα");

          if (typeof slotData.dailyBookings?.[bookingIso] === "number") {
            const nextBooked = Math.max(
              0,
              slotData.dailyBookings[bookingIso] - 1
            );
            const nextAvailable = Math.min(
              totalTables,
              totalTables - nextBooked
            );
            transaction.update(slotRef, {
              [`dailyBookings.${bookingIso}`]: nextBooked,
              ...(!isRecurring ? { availableTables: nextAvailable } : {}),
            });
          } else if (!isRecurring) {
            transaction.update(slotRef, {
              availableTables: Math.min(
                totalTables,
                (slotData.availableTables ?? 0) + 1
              ),
            });
          }
        }
      });
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : "Σφάλμα ακύρωσης.");
    } finally {
      setCancellingId(null);
    }
  };

  const handlePaywallUpgrade = async () => {
    if (!currentUser) return;
    setPaywallLoading(true);
    try {
      const res = await fetch("/api/checkout/consumer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.uid,
          userEmail: currentUser.email,
        }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        alert(data.error || "Σφάλμα σύνδεσης με το Stripe.");
      }
    } catch (err) {
      console.error(err);
      alert("Σφάλμα εκκίνησης πληρωμής.");
    } finally {
      setPaywallLoading(false);
    }
  };

  const scrollCarousel = (key: string, dir: number) => {
    const el = carouselRefs.current[key];
    if (el) {
      el.scrollBy({ left: dir * 300, behavior: "smooth" });
    }
  };

  const isAdminUser = Boolean(
    currentUser?.email &&
      ADMIN_EMAILS.includes(currentUser.email.toLowerCase().trim())
  );

  // --- REUSABLE ROW CARD (όπως το .row στο νέο design) ---
  const renderVenueRow = (v: VenueWithDeals) => {
    const isFav = favorites.includes(v.id);
    const activeBookingForVenue = userBookings.find(
      (b) =>
        b.status === "confirmed" &&
        (b.venueId === v.id || b.venueName === v.name)
    );

    return (
      <div
        key={v.id}
        onClick={() => router.push(`/venue/${v.slug}`)}
        className="flex items-center gap-3 bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00]/60 rounded-2xl p-2.5 transition cursor-pointer"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={v.image}
          alt={v.name}
          className="w-16 h-[58px] rounded-xl object-cover shrink-0 bg-[#2A2A2E]"
        />

        <div className="flex-1 min-w-0">
          <div className="font-bold text-sm text-white truncate">{v.name}</div>
          <div className="text-xs text-[#9B9BA3] truncate mt-0.5">
            {v.area}
            {v.distanceMeters !== null
              ? ` · ${formatDistanceEl(v.distanceMeters)}`
              : ` · ${v.category}`}
          </div>
          {v.bestSlot ? (
            <div className="text-xs text-[#FF6D00] font-semibold mt-0.5 truncate">
              {v.bestSlot.discount} · ⏰ {v.bestSlot.timeWindow}
            </div>
          ) : (
            <div className="text-xs text-[#9B9BA3] mt-0.5">
              Η προσφορά δεν είναι ενεργή τώρα
            </div>
          )}
          {v.features.length > 0 && (
            <div className="text-[11px] text-[#9B9BA3] truncate mt-0.5">
              {v.features.slice(0, 2).join(" · ")}
              {v.features.length > 2 ? ` +${v.features.length - 2}` : ""}
            </div>
          )}
        </div>

        <div
          className="flex items-center gap-1.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label="Αγαπημένο"
            onClick={() => toggleFavorite(v.id)}
            className={`w-9 h-9 rounded-xl border text-base grid place-items-center transition cursor-pointer ${
              isFav
                ? "border-[#FF6D00] text-[#FF6D00] bg-[#FF6D00]/10"
                : "border-[#2A2A2E] text-[#9B9BA3] bg-[#0A0A0C] hover:text-white"
            }`}
          >
            {isFav ? "♥" : "♡"}
          </button>

          {activeBookingForVenue ? (
            <button
              type="button"
              onClick={() => setQrModalBooking(activeBookingForVenue)}
              className="px-3 py-2 rounded-xl border border-[#FF6D00] text-[#FF6D00] bg-[#0A0A0C] text-xs font-bold cursor-pointer"
            >
              QR
            </button>
          ) : (
            <button
              type="button"
              disabled={!v.bestSlot}
              onClick={() => openBookingModal(v)}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                v.bestSlot
                  ? "bg-[#FF6D00] hover:bg-[#F05100] text-black"
                  : "bg-[#2A2A2E] text-[#9B9BA3] cursor-not-allowed"
              }`}
            >
              Κράτηση
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-white antialiased">
      {/* MAIN CONTENT (Mobile-first container, clean centered on desktop) */}
      <main className="max-w-2xl mx-auto px-4 pt-4 pb-28">
        {/* ================= TAB 1: ΑΡΧΙΚΗ ================= */}
        {activeTab === "home" && (
          <div className="space-y-4">
            {/* Top Bar */}
            <div className="flex items-center gap-2.5">
              <Link href="/" className="mr-auto shrink-0">
                <BoostOutLogo className="h-11 w-auto" />
              </Link>

              <button
                type="button"
                onClick={() => setActiveTab("map")}
                className="px-3.5 py-2 rounded-[14px] bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] text-xs font-semibold text-white transition cursor-pointer"
              >
                🗺️ Χάρτης
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("profile")}
                aria-label="Προφίλ"
                className="relative w-11 h-11 rounded-full border-2 border-white bg-white grid place-items-center shadow-[0_0_0_4px_rgba(255,255,255,0.16)] cursor-pointer shrink-0"
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#111"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5" />
                </svg>
                {!currentUser && (
                  <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#FF6D00] border-2 border-[#0A0A0C]" />
                )}
              </button>
            </div>

            {/* Search + Φίλτρα */}
            <div className="flex items-center gap-2.5">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Κατάστημα, κουζίνα ή περιοχή"
                className="flex-1 min-w-0 bg-[#18181B] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white placeholder:text-[#9B9BA3]"
              />
              <button
                type="button"
                onClick={() => setFilterModalOpen(true)}
                className={`px-4 py-2.5 rounded-[14px] border text-sm font-semibold transition cursor-pointer shrink-0 ${
                  hasExtraFilters
                    ? "border-[#FF6D00] text-[#FF6D00] bg-[#FF6D00]/10"
                    : "border-[#2A2A2E] text-white bg-[#18181B] hover:border-[#FF6D00]"
                }`}
              >
                Φίλτρα
                {hasExtraFilters ? " ●" : ""}
              </button>
            </div>

            {/* Κυκλικές Κατηγορίες */}
            <div className="flex gap-3 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {CONSUMER_CATEGORIES.map((c) => {
                const isOn = selectedCategory === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => {
                      setAudienceMode("consumer");
                      setSelectedCategory(c.key);
                    }}
                    className={`flex-none w-[60px] text-center text-xs transition cursor-pointer ${
                      isOn ? "text-[#FF6D00] font-bold" : "text-[#9B9BA3]"
                    }`}
                  >
                    <span
                      className={`grid place-items-center w-[52px] h-[52px] rounded-full bg-[#18181B] border text-2xl mx-auto mb-1.5 transition ${
                        isOn ? "border-[#FF6D00]" : "border-[#2A2A2E]"
                      }`}
                    >
                      {c.icon}
                    </span>
                    {c.key}
                  </button>
                );
              })}
            </div>

            {/* Switcher: Καταναλωτές / Επιχειρήσεις */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setAudienceMode("consumer")}
                className={`py-2.5 rounded-[14px] text-sm font-bold border transition cursor-pointer ${
                  audienceMode === "consumer"
                    ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                    : "bg-[#18181B] border-[#2A2A2E] text-white"
                }`}
              >
                Καταναλωτές
              </button>
              <button
                type="button"
                onClick={() => setAudienceMode("business")}
                className={`py-2.5 rounded-[14px] text-sm font-bold border transition cursor-pointer ${
                  audienceMode === "business"
                    ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                    : "bg-[#18181B] border-[#2A2A2E] text-white"
                }`}
              >
                Επιχειρήσεις
              </button>
            </div>

            {audienceMode === "business" ? (
              <div className="pt-2 space-y-3">
                <h1 className="text-center text-[26px] leading-[1.15] font-extrabold my-5">
                  Γέμισε τα άδεια τραπέζια σου.
                </h1>

                <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-4 space-y-1">
                  <b className="text-sm text-white block">
                    1. Βάλε μια προσφορά
                  </b>
                  <p className="text-xs text-[#9B9BA3]">
                    Διάλεξε ποσοστό και ώρες που θέλεις κόσμο.
                  </p>
                </div>

                <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-4 space-y-1">
                  <b className="text-sm text-white block">
                    2. Σκάναρε το QR τους
                  </b>
                  <p className="text-xs text-[#9B9BA3]">
                    Επιβεβαίωσε την κράτηση στο κατάστημα σε δευτερόλεπτα.
                  </p>
                </div>

                <div className="pt-2 space-y-2.5">
                  {isMerchantUser ? (
                    <Link
                      href="/merchant"
                      className="block w-full text-center py-3.5 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm transition"
                    >
                      Άνοιγμα Merchant Panel →
                    </Link>
                  ) : (
                    <>
                      <Link
                        href="/merchant/apply"
                        className="block w-full text-center py-3.5 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm transition"
                      >
                        Γράψε το κατάστημά σου →
                      </Link>
                      <Link
                        href="/login?role=merchant"
                        className="block w-full text-center py-3 rounded-[14px] bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] text-white font-bold text-sm transition"
                      >
                        Έχω ήδη λογαριασμό
                      </Link>
                    </>
                  )}
                </div>
              </div>
            ) : loading ? (
              <div className="text-center py-16 text-sm text-[#9B9BA3]">
                Φόρτωση προσφορών...
              </div>
            ) : isPlainBrowse ? (
              <div className="space-y-6">
                {/* Headline */}
                <h1 className="text-center text-[26px] leading-[1.15] font-extrabold my-5">
                  Δυναμικές εκπτώσεις σε{" "}
                  <b className="text-[#FF6D00]">πραγματικό χρόνο</b> για
                  εστιατόρια, καφέ &amp; μπαρ.
                </h1>

                {/* Κορυφαίες Ζωντανές Προσφορές */}
                {featuredDeals.length > 0 && (
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-[17px] font-bold">
                        🔥 Ζωντανά τώρα
                      </h2>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => scrollCarousel("featured", -1)}
                          aria-label="Προηγούμενα"
                          className="w-7 h-7 rounded-full bg-[#18181B] border border-[#2A2A2E] text-lg leading-none grid place-items-center cursor-pointer"
                        >
                          ‹
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollCarousel("featured", 1)}
                          aria-label="Επόμενα"
                          className="w-7 h-7 rounded-full bg-[#18181B] border border-[#2A2A2E] text-lg leading-none grid place-items-center cursor-pointer"
                        >
                          ›
                        </button>
                      </div>
                    </div>

                    <div
                      ref={(el) => {
                        carouselRefs.current["featured"] = el;
                      }}
                      className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    >
                      {featuredDeals.map((v) => (
                        <div
                          key={`feat-${v.id}`}
                          onClick={() => router.push(`/venue/${v.slug}`)}
                          className="flex-none w-[164px] bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] rounded-2xl p-2 flex flex-col cursor-pointer transition relative"
                        >
                          <span className="absolute top-3.5 left-3.5 bg-[#FF6D00] text-black font-extrabold rounded-full px-2.5 py-0.5 text-xs shadow">
                            {v.bestSlot?.discount}
                          </span>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={v.image}
                            alt={v.name}
                            className="w-full h-[100px] object-cover rounded-xl mb-2"
                          />
                          <b className="text-[13px] text-white truncate">
                            {v.name}
                          </b>
                          <small className="text-[11px] text-[#9B9BA3] truncate mt-0.5">
                            {v.area}
                            {v.distanceMeters !== null
                              ? ` · ${formatDistanceEl(v.distanceMeters)}`
                              : ""}
                          </small>
                          <small className="text-[11px] text-[#FF6D00] font-semibold mt-0.5 truncate">
                            ⏰ {v.bestSlot?.timeWindow}
                          </small>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openBookingModal(v);
                            }}
                            className="mt-2.5 w-full py-1.5 rounded-xl bg-[#FF6D00] hover:bg-[#F05100] text-black font-bold text-xs cursor-pointer"
                          >
                            Κράτηση
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Carousels ανά Κατηγορία */}
                {CAROUSEL_SECTIONS.map((sec) => {
                  const items = venuesWithDeals.filter(
                    (v) =>
                      v.normalizedCategory === sec.catKey && v.bestSlot !== null
                  );
                  if (items.length === 0) return null;

                  return (
                    <section key={sec.catKey} className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h2 className="text-[17px] font-bold">
                          {sec.icon} {sec.title}
                        </h2>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => scrollCarousel(sec.catKey, -1)}
                            aria-label="Προηγούμενα"
                            className="w-7 h-7 rounded-full bg-[#18181B] border border-[#2A2A2E] text-lg leading-none grid place-items-center cursor-pointer"
                          >
                            ‹
                          </button>
                          <button
                            type="button"
                            onClick={() => scrollCarousel(sec.catKey, 1)}
                            aria-label="Επόμενα"
                            className="w-7 h-7 rounded-full bg-[#18181B] border border-[#2A2A2E] text-lg leading-none grid place-items-center cursor-pointer"
                          >
                            ›
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedCategory(sec.catKey)}
                            className="text-xs font-bold text-[#FF6D00] pl-1 cursor-pointer"
                          >
                            Όλα ›
                          </button>
                        </div>
                      </div>

                      <div
                        ref={(el) => {
                          carouselRefs.current[sec.catKey] = el;
                        }}
                        className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                      >
                        {items.map((v) => (
                          <div
                            key={v.id}
                            onClick={() => router.push(`/venue/${v.slug}`)}
                            className="flex-none w-[164px] bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] rounded-2xl p-2 flex flex-col cursor-pointer transition relative"
                          >
                            <span className="absolute top-3.5 left-3.5 bg-[#FF6D00] text-black font-extrabold rounded-full px-2.5 py-0.5 text-xs shadow">
                              {v.bestSlot?.discount}
                            </span>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={v.image}
                              alt={v.name}
                              className="w-full h-[100px] object-cover rounded-xl mb-2"
                            />
                            <b className="text-[13px] text-white truncate">
                              {v.name}
                            </b>
                            <small className="text-[11px] text-[#9B9BA3] truncate mt-0.5">
                              {v.area}
                              {v.distanceMeters !== null
                                ? ` · ${formatDistanceEl(v.distanceMeters)}`
                                : ""}
                            </small>
                            <small className="text-[11px] text-[#FF6D00] font-semibold mt-0.5 truncate">
                              ⏰ {v.bestSlot?.timeWindow}
                            </small>
                            {v.features.length > 0 && (
                              <small className="text-[10px] text-[#9B9BA3] truncate mt-0.5">
                                {v.features.slice(0, 2).join(" · ")}
                              </small>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openBookingModal(v);
                              }}
                              className="mt-auto pt-2"
                            >
                              <span className="block w-full py-1.5 rounded-xl bg-[#FF6D00] hover:bg-[#F05100] text-black font-bold text-xs">
                                Κράτηση
                              </span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })}

                {/* Όλα τα συνεργαζόμενα καταστήματα (ώστε να φαίνονται και όσα δεν έχουν slot αυτή την ώρα) */}
                <section className="space-y-2.5 pt-2">
                  <h2 className="text-[17px] font-bold">
                    Όλα τα καταστήματα ({venuesWithDeals.length})
                  </h2>
                  {venuesWithDeals.length === 0 ? (
                    <p className="text-xs text-[#9B9BA3]">
                      Δεν υπάρχουν καταχωρημένα καταστήματα ακόμα.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {venuesWithDeals.map(renderVenueRow)}
                    </div>
                  )}
                </section>
              </div>
            ) : (
              /* Φιλτραρισμένα Αποτελέσματα */
              <section className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-[17px] font-bold">
                    {selectedCategory === "Όλα"
                      ? `Αποτελέσματα (${filteredVenues.length})`
                      : `${selectedCategory} (${filteredVenues.length})`}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory("Όλα");
                      setSearchTerm("");
                      setFilterMode("dine-in");
                      setFilterMinDiscount(0);
                      setFilterAreas([]);
                      setFilterFeatures([]);
                      setSortByDistance(false);
                    }}
                    className="text-xs font-bold text-[#FF6D00] cursor-pointer"
                  >
                    Καθαρισμός
                  </button>
                </div>

                {filteredVenues.length === 0 ? (
                  <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-8 text-center space-y-2">
                    <div className="text-3xl">🍽️</div>
                    <p className="text-xs text-[#9B9BA3]">
                      Καμία προσφορά. Δοκίμασε άλλη κατηγορία ή λιγότερα φίλτρα.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredVenues.map(renderVenueRow)}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* ================= TAB 2: ΧΑΡΤΗΣ ================= */}
        {activeTab === "map" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">🗺️ Χάρτης Προσφορών</h2>
              <button
                type="button"
                onClick={() => setFilterModalOpen(true)}
                className="px-3.5 py-1.5 rounded-xl bg-[#18181B] border border-[#2A2A2E] text-xs font-bold cursor-pointer"
              >
                Φίλτρα
              </button>
            </div>

            <VenueMap venues={mapVenuesData} />

            <div className="space-y-2.5 pt-2">
              <h3 className="text-sm font-bold text-[#9B9BA3]">
                Καταστήματα στον χάρτη ({filteredVenues.length})
              </h3>
              {filteredVenues.map(renderVenueRow)}
            </div>
          </div>
        )}

        {/* ================= TAB 3: ΚΡΑΤΗΣΕΙΣ ================= */}
        {activeTab === "bookings" && (
          <div className="space-y-4">
            <h2 className="text-lg font-extrabold">📋 Οι κρατήσεις μου</h2>

            {!currentUser ? (
              <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-8 text-center space-y-3">
                <div className="text-4xl">🎟️</div>
                <p className="text-sm text-[#9B9BA3]">
                  Συνδέσου για να βλέπεις τις κρατήσεις και τα QR codes σου.
                </p>
                <Link
                  href="/login"
                  className="inline-block px-5 py-2.5 rounded-xl bg-[#FF6D00] text-black font-bold text-sm"
                >
                  Σύνδεση / Εγγραφή
                </Link>
              </div>
            ) : sortedBookings.length === 0 ? (
              <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-8 text-center space-y-3">
                <div className="text-4xl">📋</div>
                <p className="text-sm text-[#9B9BA3]">
                  Δεν έχεις κρατήσεις ακόμα. Διάλεξε μια προσφορά από την Αρχική.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("home")}
                  className="px-5 py-2.5 rounded-xl bg-[#FF6D00] text-black font-bold text-sm cursor-pointer"
                >
                  Δες Προσφορές
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {sortedBookings.map((b) => {
                  const isActive = b.status === "confirmed";
                  const isUsed =
                    b.status === "checked_in" || b.status === "used";

                  return (
                    <div
                      key={b.id}
                      className={`bg-[#18181B] border rounded-2xl p-4 space-y-3 ${
                        isActive
                          ? "border-[#2A2A2E]"
                          : "border-[#2A2A2E] opacity-60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span
                            className={`inline-block text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                              isActive
                                ? "bg-[#4caf50]/15 text-[#4caf50] border border-[#4caf50]/30"
                                : isUsed
                                ? "bg-[#2A2A2E] text-[#9B9BA3]"
                                : "bg-red-500/15 text-red-400 border border-red-500/30"
                            }`}
                          >
                            {isActive
                              ? "✓ Ενεργή"
                              : isUsed
                              ? "Εξαργυρώθηκε"
                              : "✕ Ακυρώθηκε"}
                          </span>
                          <h3 className="font-bold text-base text-white mt-1.5">
                            {b.venueName}
                          </h3>
                          <p className="text-xs text-[#9B9BA3]">
                            📅 {b.date} · ⏰ {b.timeWindow} · {b.partySize}{" "}
                            άτομα
                          </p>
                          <p className="text-xs text-[#FF6D00] font-bold mt-0.5">
                            {b.discount} · Κωδικός:{" "}
                            <span className="font-mono">{b.ticketCode}</span>
                          </p>
                        </div>
                      </div>

                      {isActive && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setQrModalBooking(b)}
                            className="flex-1 py-2.5 rounded-xl bg-[#FF6D00] hover:bg-[#F05100] text-black font-bold text-xs cursor-pointer"
                          >
                            Δες το QR της κράτησης
                          </button>
                          <button
                            type="button"
                            disabled={cancellingId === b.id}
                            onClick={() => handleCancelBooking(b)}
                            className="px-3.5 py-2.5 rounded-xl bg-[#0A0A0C] border border-[#2A2A2E] hover:border-red-500 text-red-400 font-bold text-xs cursor-pointer disabled:opacity-50"
                          >
                            {cancellingId === b.id ? "..." : "Ακύρωση"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 4: ΑΓΑΠΗΜΕΝΑ ================= */}
        {activeTab === "favorites" && (
          <div className="space-y-4">
            <h2 className="text-lg font-extrabold">♥ Αγαπημένα</h2>

            {!currentUser ? (
              <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-8 text-center space-y-3">
                <div className="text-4xl">♡</div>
                <p className="text-sm text-[#9B9BA3]">
                  Συνδέσου για να αποθηκεύεις τα αγαπημένα σου καταστήματα.
                </p>
                <Link
                  href="/login"
                  className="inline-block px-5 py-2.5 rounded-xl bg-[#FF6D00] text-black font-bold text-sm"
                >
                  Σύνδεση / Εγγραφή
                </Link>
              </div>
            ) : favoriteVenues.length === 0 ? (
              <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-8 text-center space-y-3">
                <div className="text-4xl">♡</div>
                <p className="text-sm text-[#9B9BA3]">
                  Δεν έχεις αγαπημένα ακόμα. Πάτα την καρδούλα σε ένα κατάστημα
                  στην Αρχική.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("home")}
                  className="px-5 py-2.5 rounded-xl bg-[#FF6D00] text-black font-bold text-sm cursor-pointer"
                >
                  Εξερεύνηση
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {favoriteVenues.map(renderVenueRow)}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 5: ΠΡΟΦΙΛ ================= */}
        {activeTab === "profile" && (
          <div className="space-y-5">
            {/* Avatar Header */}
            <div className="text-center py-3 space-y-2">
              <div className="w-[84px] h-[84px] rounded-full bg-[#18181B] border-2 border-[#FF6D00] grid place-items-center text-4xl mx-auto">
                👤
              </div>
              <h2 className="text-lg font-extrabold">
                {currentUser
                  ? currentUser.displayName || currentUser.email?.split("@")[0]
                  : "Το προφίλ σου"}
              </h2>
              {currentUser ? (
                <p className="text-xs text-[#9B9BA3]">{currentUser.email}</p>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-[#9B9BA3]">
                    Συνδέσου για να κρατάς και να αποθηκεύεις προσφορές
                  </p>
                  <Link
                    href="/login"
                    className="inline-block px-6 py-2.5 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-bold text-sm"
                  >
                    Σύνδεση / Εγγραφή
                  </Link>
                </div>
              )}
            </div>

            {/* 3-Dots Quota Card */}
            {currentUser && (
              <ConsumerPlanCard
                userId={currentUser.uid}
                userEmail={currentUser.email || ""}
              />
            )}

            {/* Stats Row */}
            <div className="grid grid-cols-3 bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-3.5 text-center">
              <div>
                <b className="text-[22px] text-[#FF6D00] block leading-tight">
                  {activeBookingsCount}
                </b>
                <small className="text-[11px] text-[#9B9BA3]">Κρατήσεις</small>
              </div>
              <div>
                <b className="text-[22px] text-[#FF6D00] block leading-tight">
                  {favorites.length}
                </b>
                <small className="text-[11px] text-[#9B9BA3]">Αγαπημένα</small>
              </div>
              <div>
                <b className="text-[22px] text-[#FF6D00] block leading-tight">
                  {visitedCount}
                </b>
                <small className="text-[11px] text-[#9B9BA3]">Επισκέψεις</small>
              </div>
            </div>

            {/* Η δραστηριότητά μου */}
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-[#9B9BA3] uppercase tracking-wider px-1">
                Η δραστηριότητά μου
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab("bookings")}
                className="w-full flex items-center gap-3 bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-3.5 text-left cursor-pointer"
              >
                <span className="text-xl">📋</span>
                <div className="flex-1">
                  <b className="text-sm block">Οι κρατήσεις μου</b>
                  <small className="text-xs text-[#9B9BA3]">
                    {activeBookingsCount} ενεργές
                  </small>
                </div>
                <span className="text-[#9B9BA3]">›</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("favorites")}
                className="w-full flex items-center gap-3 bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-3.5 text-left cursor-pointer"
              >
                <span className="text-xl">♡</span>
                <div className="flex-1">
                  <b className="text-sm block">Αγαπημένα</b>
                  <small className="text-xs text-[#9B9BA3]">
                    {favorites.length} μέρη
                  </small>
                </div>
                <span className="text-[#9B9BA3]">›</span>
              </button>
            </div>

            {/* Ειδοποιήσεις */}
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-[#9B9BA3] uppercase tracking-wider px-1">
                Ειδοποιήσεις
              </h3>
              <div className="flex items-center gap-3 bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-3.5">
                <div className="flex-1">
                  <b className="text-sm block">Νέες προσφορές κοντά μου</b>
                  <small className="text-xs text-[#9B9BA3]">
                    Μόλις ανοίξει μια έκπτωση
                  </small>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={notifSettings.nearbyDeals}
                  onClick={() => toggleNotification("nearbyDeals")}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    notifSettings.nearbyDeals
                      ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                      : "bg-[#0A0A0C] border-[#2A2A2E] text-white"
                  }`}
                >
                  {notifSettings.nearbyDeals ? "Ναι" : "Όχι"}
                </button>
              </div>
              <div className="flex items-center gap-3 bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-3.5">
                <div className="flex-1">
                  <b className="text-sm block">Υπενθύμιση κράτησης</b>
                  <small className="text-xs text-[#9B9BA3]">1 ώρα πριν</small>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={notifSettings.bookingReminder}
                  onClick={() => toggleNotification("bookingReminder")}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    notifSettings.bookingReminder
                      ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                      : "bg-[#0A0A0C] border-[#2A2A2E] text-white"
                  }`}
                >
                  {notifSettings.bookingReminder ? "Ναι" : "Όχι"}
                </button>
              </div>
            </div>

            {/* Γενικά & Ρόλοι */}
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-[#9B9BA3] uppercase tracking-wider px-1">
                Γενικά
              </h3>

              {isMerchantUser ? (
                <Link
                  href="/merchant"
                  className="w-full flex items-center gap-3 bg-[#18181B] border border-[#FF6D00]/50 rounded-2xl p-3.5 text-left"
                >
                  <span className="text-xl">🏪</span>
                  <div className="flex-1">
                    <b className="text-sm block text-[#FF6D00]">
                      Το Κατάστημά μου (Merchant Panel)
                    </b>
                    <small className="text-xs text-[#9B9BA3]">
                      Διαχείριση προσφορών, ημερολογίου &amp; QR σάρωσης
                    </small>
                  </div>
                  <span className="text-[#FF6D00]">›</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAudienceMode("business");
                    setActiveTab("home");
                  }}
                  className="w-full flex items-center gap-3 bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-3.5 text-left cursor-pointer"
                >
                  <span className="text-xl">🏪</span>
                  <div className="flex-1">
                    <b className="text-sm block">Έχεις επιχείρηση;</b>
                    <small className="text-xs text-[#9B9BA3]">
                      Δες το Boost Out για επιχειρήσεις
                    </small>
                  </div>
                  <span className="text-[#9B9BA3]">›</span>
                </button>
              )}

              {isAdminUser && (
                <Link
                  href="/admin"
                  className="w-full flex items-center gap-3 bg-[#18181B] border border-red-500/40 rounded-2xl p-3.5 text-left"
                >
                  <span className="text-xl">🛡️</span>
                  <div className="flex-1">
                    <b className="text-sm block text-red-400">Admin Panel</b>
                    <small className="text-xs text-[#9B9BA3]">
                      Διαχείριση αιτήσεων &amp; συνδρομών
                    </small>
                  </div>
                  <span className="text-red-400">›</span>
                </Link>
              )}

              {currentUser && (
                <>
                  <Link
                    href="/account"
                    className="w-full flex items-center gap-3 bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-3.5 text-left"
                  >
                    <span className="text-xl">⚙️</span>
                    <div className="flex-1">
                      <b className="text-sm block">
                        Λογαριασμός &amp; απόρρητο (GDPR)
                      </b>
                      <small className="text-xs text-[#9B9BA3]">
                        Όνομα, αλλαγή κωδικού, διαγραφή λογαριασμού
                      </small>
                    </div>
                    <span className="text-[#9B9BA3]">›</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => signOut(auth)}
                    className="w-full flex items-center gap-3 bg-[#18181B] border border-[#2A2A2E] hover:border-red-500/50 rounded-2xl p-3.5 text-left cursor-pointer"
                  >
                    <span className="text-xl">🚪</span>
                    <div className="flex-1">
                      <b className="text-sm block text-red-400">Αποσύνδεση</b>
                    </div>
                    <span className="text-[#9B9BA3]">›</span>
                  </button>
                </>
              )}
            </div>

            <p className="text-center text-xs text-[#9B9BA3] pt-2">
              Boost Out · Eat · Drink · Save
            </p>
          </div>
        )}
      </main>

      {/* ================= BOTTOM NAVIGATION (5 TABS) ================= */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-[#0A0A0C]/95 backdrop-blur-md border-t border-[#2A2A2E]">
        <div className="max-w-2xl mx-auto grid grid-cols-5 py-1.5 pb-[calc(6px+env(safe-area-inset-bottom,0px))]">
          {(
            [
              { id: "home", icon: "🏠", label: "Αρχική" },
              { id: "map", icon: "🗺️", label: "Χάρτης" },
              {
                id: "bookings",
                icon: "📋",
                label: "Κρατήσεις",
                badge: activeBookingsCount,
              },
              { id: "favorites", icon: "♡", label: "Αγαπημένα" },
              { id: "profile", icon: "👤", label: "Προφίλ" },
            ] as const
          ).map((item) => {
            const isOn = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={`relative flex flex-col items-center justify-center py-1 text-[11px] font-semibold transition cursor-pointer ${
                  isOn ? "text-[#FF6D00]" : "text-[#9B9BA3] hover:text-white"
                }`}
              >
                <span className="text-xl leading-none mb-1">{item.icon}</span>
                <span>{item.label}</span>
                {"badge" in item && item.badge > 0 && (
                  <span className="absolute top-0.5 right-1/4 bg-[#FF6D00] text-black text-[9px] font-extrabold rounded-full min-w-[16px] h-4 px-1 grid place-items-center">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* ================= FULL-SCREEN MODAL ΦΙΛΤΡΩΝ ================= */}
      {filterModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex justify-center">
          <div className="w-full max-w-2xl h-full bg-[#0A0A0C] border-x border-[#2A2A2E] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-[#2A2A2E]">
              <button
                type="button"
                onClick={() => setFilterModalOpen(false)}
                aria-label="Κλείσιμο"
                className="w-9 h-9 rounded-xl bg-[#18181B] border border-[#2A2A2E] text-sm cursor-pointer"
              >
                ✕
              </button>
              <b className="text-base">Φίλτρα</b>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory("Όλα");
                  setFilterMode("dine-in");
                  setFilterMinDiscount(0);
                  setFilterAreas([]);
                  setFilterFeatures([]);
                  setFilterPartySize(2);
                  setSortByDistance(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#18181B] border border-[#2A2A2E] text-xs font-semibold text-[#9B9BA3] hover:text-white cursor-pointer"
              >
                Καθαρισμός
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-6">
              {/* Τρόπος */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">Τρόπος</h3>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: "dine-in", label: "Στο κατάστημα" },
                      { id: "takeaway", label: "Take away" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setFilterMode(m.id)}
                      className={`px-3.5 py-2 rounded-[14px] text-xs font-bold border transition cursor-pointer ${
                        filterMode === m.id
                          ? "border-[#FF6D00] text-[#FF6D00] bg-[#FF6D00]/10"
                          : "border-[#2A2A2E] text-white bg-[#18181B]"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Τι θέλεις */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">Τι θέλεις</h3>
                <div className="flex flex-wrap gap-2">
                  {CONSUMER_CATEGORIES.filter((c) => c.key !== "Όλα").map(
                    (c) => {
                      const on = selectedCategory === c.key;
                      return (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() =>
                            setSelectedCategory(on ? "Όλα" : c.key)
                          }
                          className={`px-3.5 py-2 rounded-[14px] text-xs font-bold border transition cursor-pointer ${
                            on
                              ? "border-[#FF6D00] text-[#FF6D00] bg-[#FF6D00]/10"
                              : "border-[#2A2A2E] text-white bg-[#18181B]"
                          }`}
                        >
                          {c.icon} {c.key}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Έκπτωση */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">Έκπτωση</h3>
                <div className="flex flex-wrap gap-2">
                  {[20, 30, 40, 50].map((v) => {
                    const on = filterMinDiscount === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setFilterMinDiscount(on ? 0 : v)}
                        className={`px-3.5 py-2 rounded-[14px] text-xs font-bold border transition cursor-pointer ${
                          on
                            ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                            : "bg-[#18181B] border-[#2A2A2E] text-white"
                        }`}
                      >
                        {v}%{v < 50 ? " και πάνω" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Περιοχή */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">Περιοχή</h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (sortByDistance) {
                        setSortByDistance(false);
                      } else if (userCoords) {
                        setSortByDistance(true);
                      } else {
                        requestUserLocation();
                      }
                    }}
                    className={`px-3.5 py-2 rounded-[14px] text-xs font-bold border transition cursor-pointer ${
                      sortByDistance
                        ? "border-[#FF6D00] text-[#FF6D00] bg-[#FF6D00]/10"
                        : "border-[#2A2A2E] text-white bg-[#18181B]"
                    }`}
                  >
                    📍 Κοντά μου
                  </button>
                  {availableAreas.map((area) => {
                    const on = filterAreas.includes(area);
                    return (
                      <button
                        key={area}
                        type="button"
                        onClick={() =>
                          setFilterAreas((prev) =>
                            on
                              ? prev.filter((a) => a !== area)
                              : [...prev, area]
                          )
                        }
                        className={`px-3.5 py-2 rounded-[14px] text-xs font-bold border transition cursor-pointer ${
                          on
                            ? "border-[#FF6D00] text-[#FF6D00] bg-[#FF6D00]/10"
                            : "border-[#2A2A2E] text-white bg-[#18181B]"
                        }`}
                      >
                        {area}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Άτομα */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">Άτομα</h3>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setFilterPartySize((p) => Math.max(1, p - 1))
                    }
                    className="w-10 h-10 rounded-xl bg-[#18181B] border border-[#2A2A2E] text-lg font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <b className="w-8 text-center text-base">{filterPartySize}</b>
                  <button
                    type="button"
                    onClick={() =>
                      setFilterPartySize((p) => Math.min(12, p + 1))
                    }
                    className="w-10 h-10 rounded-xl bg-[#18181B] border border-[#2A2A2E] text-lg font-bold cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* 17 Χαρακτηριστικά Καταστήματος σε 4 Ομάδες */}
              {FEATURE_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2.5">
                  <h3 className="text-sm font-bold">{group.title}</h3>
                  <div className="flex flex-wrap gap-2">
                    {group.items.map((feat) => {
                      const on = filterFeatures.includes(feat);
                      return (
                        <button
                          key={feat}
                          type="button"
                          onClick={() =>
                            setFilterFeatures((prev) =>
                              on
                                ? prev.filter((f) => f !== feat)
                                : [...prev, feat]
                            )
                          }
                          className={`px-3.5 py-2 rounded-[14px] text-xs font-semibold border transition cursor-pointer ${
                            on
                              ? "border-[#FF6D00] text-[#FF6D00] bg-[#FF6D00]/10"
                              : "border-[#2A2A2E] text-white bg-[#18181B]"
                          }`}
                        >
                          {on ? "✓ " : ""}
                          {feat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Sticky Bottom CTA */}
            <div className="p-4 border-t border-[#2A2A2E] bg-[#0A0A0C]">
              <button
                type="button"
                onClick={() => setFilterModalOpen(false)}
                className="w-full py-3.5 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm cursor-pointer"
              >
                Δες{" "}
                {filteredVenues.length === 1
                  ? "1 προσφορά"
                  : `${filteredVenues.length} προσφορές`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL ΕΠΙΒΕΒΑΙΩΣΗΣ ΚΡΑΤΗΣΗΣ ================= */}
      {bookingVenue && (
        <div
          onClick={() => setBookingVenue(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-6 max-w-sm w-full space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-extrabold text-lg">{bookingVenue.name}</h3>
                <p className="text-xs text-[#9B9BA3]">{bookingVenue.area}</p>
              </div>
              <button
                type="button"
                onClick={() => setBookingVenue(null)}
                className="text-[#9B9BA3] hover:text-white text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Επιλογή Χρονοθυρίδας */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#9B9BA3] block">
                Επίλεξε προσφορά &amp; ώρα
              </label>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {bookingVenue.slots.map((s) => {
                  const selected = s.id === bookingSlotId;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setBookingSlotId(s.id)}
                      className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition cursor-pointer ${
                        selected
                          ? "border-[#FF6D00] bg-[#FF6D00]/10"
                          : "border-[#2A2A2E] bg-[#0A0A0C]"
                      }`}
                    >
                      <div>
                        <b className="text-sm text-white block">
                          ⏰ {s.timeWindow}
                        </b>
                        <small className="text-[11px] text-[#9B9BA3]">
                          {s.availableTables} τραπέζια διαθέσιμα
                        </small>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-[#FF6D00] text-black font-extrabold text-xs">
                        {s.discount}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Τρόπος */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={bookingVenue.tableStatus === "full"}
                onClick={() => setBookingOrderMode("dine-in")}
                className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-40 ${
                  bookingOrderMode === "dine-in"
                    ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                    : "bg-[#0A0A0C] border-[#2A2A2E] text-white"
                }`}
              >
                🍽️ Στο κατάστημα
              </button>
              <button
                type="button"
                disabled={!bookingVenue.takeawayReady}
                onClick={() => setBookingOrderMode("takeaway")}
                className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-40 ${
                  bookingOrderMode === "takeaway"
                    ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                    : "bg-[#0A0A0C] border-[#2A2A2E] text-white"
                }`}
              >
                🛍️ Take away
              </button>
            </div>

            {/* Άτομα */}
            {bookingOrderMode === "dine-in" && (
              <div className="flex items-center justify-between bg-[#0A0A0C] border border-[#2A2A2E] rounded-xl px-4 py-2.5">
                <span className="text-xs font-bold text-[#9B9BA3]">Άτομα</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setBookingPartySize((p) => Math.max(1, p - 1))
                    }
                    className="w-8 h-8 rounded-lg bg-[#18181B] border border-[#2A2A2E] font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <b className="w-5 text-center text-sm">{bookingPartySize}</b>
                  <button
                    type="button"
                    onClick={() =>
                      setBookingPartySize((p) => Math.min(12, p + 1))
                    }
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
              disabled={isSubmittingBooking}
              onClick={handleConfirmBooking}
              className="w-full py-3.5 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm cursor-pointer disabled:opacity-50"
            >
              {isSubmittingBooking
                ? "Έκδοση κωδικού..."
                : "Ολοκλήρωση κράτησης"}
            </button>
          </div>
        </div>
      )}

      {/* ================= MODAL QR ΚΡΑΤΗΣΗΣ ================= */}
      {qrModalBooking && (
        <div
          onClick={() => setQrModalBooking(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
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
                onClick={() => setQrModalBooking(null)}
                className="w-8 h-8 rounded-xl bg-[#18181B] border border-[#2A2A2E] text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div>
              <h3 className="text-lg font-extrabold text-white">
                {qrModalBooking.venueName}
              </h3>
              <p className="text-xs text-[#9B9BA3] mt-0.5">
                {qrModalBooking.discount} · ⏰ {qrModalBooking.timeWindow} ·{" "}
                {qrModalBooking.partySize} άτομα
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 w-[220px] mx-auto flex items-center justify-center">
              <QRCodeSVG
                value={`Boost Out:${qrModalBooking.ticketCode}|${qrModalBooking.venueName}|${qrModalBooking.partySize}P`}
                size={188}
              />
            </div>

            <div className="font-mono font-extrabold text-2xl tracking-[0.2em] text-white">
              {qrModalBooking.ticketCode}
            </div>

            <p className="text-xs text-[#9B9BA3] leading-relaxed">
              Δείξε το QR στο κατάστημα. Αν δεν σκανάρει, πες τον κωδικό. Ισχύει
              για μία χρήση.
            </p>

            <button
              type="button"
              onClick={() => setQrModalBooking(null)}
              className="w-full py-3 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm cursor-pointer"
            >
              Εντάξει
            </button>
          </div>
        </div>
      )}

      {/* ================= PAYWALL MODAL (ΕΞΑΝΤΛΗΣΗ 3 ΕΙΣΙΤΗΡΙΩΝ) ================= */}
      {paywallVenueName && (
        <div
          onClick={() => setPaywallVenueName(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0A0A0C] border border-[#2A2A2E] rounded-3xl p-6 max-w-sm w-full space-y-4"
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPaywallVenueName(null)}
                className="w-8 h-8 rounded-xl bg-[#18181B] border border-[#2A2A2E] text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <h3 className="text-lg font-extrabold">
              Χρησιμοποίησες και τα 3 εισιτήρια
            </h3>
            <p className="text-sm text-[#9B9BA3]">
              Τα εισιτήρια ανανεώνονται τον επόμενο μήνα. Αν θες να κλείσεις
              τώρα στο <b className="text-white">{paywallVenueName}</b>, πάρε
              απεριόριστα εισιτήρια.
            </p>

            <div className="bg-[#18181B] border border-[#FF6D00] rounded-2xl p-4 space-y-1">
              <b className="text-sm block">♾️ Απεριόριστα εισιτήρια</b>
              <small className="text-xs text-[#9B9BA3]">
                2,99 € τον μήνα. Ακυρώνεις όποτε θες.
              </small>
            </div>

            <button
              type="button"
              disabled={paywallLoading}
              onClick={handlePaywallUpgrade}
              className="w-full py-3.5 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm cursor-pointer disabled:opacity-50"
            >
              {paywallLoading
                ? "Μετάβαση στο Stripe..."
                : "Απεριόριστα για 2,99 € τον μήνα"}
            </button>
            <button
              type="button"
              onClick={() => setPaywallVenueName(null)}
              className="w-full py-2.5 rounded-[14px] bg-[#18181B] border border-[#2A2A2E] text-sm font-semibold cursor-pointer"
            >
              Όχι τώρα
            </button>
          </div>
        </div>
      )}
    </div>
  );
}