"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Scanner } from "@yudiel/react-qr-scanner";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import {
  collection,
  onSnapshot,
  addDoc,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  setDoc,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import type { TableStatus } from "@/components/VenueMap";
import { SUBSCRIPTION_PLANS, SubscriptionPlanId } from "@/lib/plans";
import {
  DAYS_OF_WEEK,
  getTodayIsoDate,
  getTodayGreekDayName,
  elDateToIso,
  formatDaysSummary,
  getSlotRemainingTables,
  isSlotActiveToday,
  timeToMinutes,
  isTimeOverlapping,
} from "@/lib/schedule";
import { FEATURE_GROUPS } from "@/lib/venueFeatures";

type MerchantTab = "offers" | "calendar" | "scan" | "shop";

interface MerchantProfile {
  companyName?: string;
  vatNumber?: string;
  taxOffice?: string;
  contactName?: string;
  phone?: string;
  email?: string;
}

interface VenueSubscription {
  plan?: SubscriptionPlanId;
  planLabel?: string;
  status: "active" | "past_due" | "canceled" | "trial";
  price?: number;
  validUntil?: string;
}

interface VenueDoc {
  id: string;
  name: string;
  slug: string;
  area: string;
  category: string;
  tableStatus: TableStatus;
  takeawayReady: boolean;
  features: string[];
  isPublished: boolean;
  subscriptionStatus: "active" | "past_due" | "canceled";
  monthlyPrice: number;
  validUntil: string;
  subscription?: VenueSubscription;
}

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
  status: "confirmed" | "used" | "checked_in" | "cancelled" | "no_show";
  orderMode?: "dine-in" | "takeaway";
  customerId?: string;
}

interface OfferFormState {
  editingId: string | null;
  discountNum: number;
  days: number[];
  startTime: string;
  endTime: string;
  seats: number;
  error: string;
  confirmDelete: boolean;
}

type VerifyResult =
  | { kind: "error"; message: string }
  | { kind: "valid"; booking: BookingRecord }
  | { kind: "done"; booking: BookingRecord };

const DISCOUNT_OPTIONS = [10, 15, 20, 25, 30, 35, 40, 45, 50];

const GREEK_MONTHS = [
  "Ιανουάριος",
  "Φεβρουάριος",
  "Μάρτιος",
  "Απρίλιος",
  "Μάιος",
  "Ιούνιος",
  "Ιούλιος",
  "Αύγουστος",
  "Σεπτέμβριος",
  "Οκτώβριος",
  "Νοέμβριος",
  "Δεκέμβριος",
];

const GREEK_DAYS_FULL = [
  "Κυριακή",
  "Δευτέρα",
  "Τρίτη",
  "Τετάρτη",
  "Πέμπτη",
  "Παρασκευή",
  "Σάββατο",
];

const CATEGORIES = [
  "Ελληνική Ταβέρνα",
  "Καφές",
  "Brunch",
  "Μπαρ / Κοκτέιλ",
  "Πιτσαρία",
  "Sushi / Ασιατική",
  "Ζαχαροπλαστείο",
  "Άλλο",
];

const TIME_SLOTS_15M: string[] = [];
for (let h = 0; h < 24; h++) {
  for (const m of [0, 15, 30, 45]) {
    TIME_SLOTS_15M.push(
      `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
    );
  }
}
const END_TIME_SLOTS = [...TIME_SLOTS_15M.slice(1), "00:00"];

function parseDiscountNum(discountStr: string): number {
  const m = discountStr.match(/\d+/);
  return m ? parseInt(m[0], 10) : 30;
}

function getSlotDaysArray(slot: SlotDeal): number[] {
  if (Array.isArray(slot.days) && slot.days.length > 0) {
    return [...new Set(slot.days)].sort((a, b) => a - b);
  }
  if (slot.dayOfWeek && slot.dayOfWeek !== "Σήμερα") {
    const found = DAYS_OF_WEEK.find((d) => d.key === slot.dayOfWeek);
    if (found) return [found.mondayIndex];
  }
  return [0, 1, 2, 3, 4, 5, 6];
}

function getBookingStatusMeta(status: BookingRecord["status"]) {
  if (status === "checked_in" || status === "used") {
    return { label: "Ήρθαν", color: "#4caf50" };
  }
  if (status === "no_show") {
    return { label: "Δεν ήρθαν", color: "#e53935" };
  }
  if (status === "cancelled") {
    return { label: "Ακυρώθηκε", color: "#9b9ba3" };
  }
  return { label: "Εκκρεμεί", color: "#ff6d00" };
}

export default function MerchantMobileDashboard() {
  const router = useRouter();

  // Auth & Merchant Profile
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isAuthorizedMerchant, setIsAuthorizedMerchant] = useState<
    boolean | null
  >(null);
  const [merchantProfile, setMerchantProfile] =
    useState<MerchantProfile | null>(null);

  // Venues, Slots, Bookings
  const [venues, setVenues] = useState<VenueDoc[]>([]);
  const [selectedVenueId, setSelectedVenueId] = useState<string>("");
  const [venuesLoading, setVenuesLoading] = useState(true);
  const [slots, setSlots] = useState<SlotDeal[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);

  // Navigation & Banners
  const [activeTab, setActiveTab] = useState<MerchantTab>("offers");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Tab 1: Offers Form
  const [offerForm, setOfferForm] = useState<OfferFormState | null>(null);
  const [savingOffer, setSavingOffer] = useState(false);

  // Tab 2: Calendar
  const todayIso = getTodayIsoDate();
  const todayGreekDay = getTodayGreekDayName();
  const nowDate = useMemo(() => new Date(), []);
  const [calYear, setCalYear] = useState(nowDate.getFullYear());
  const [calMonth, setCalMonth] = useState(nowDate.getMonth());
  const [calSelectedDate, setCalSelectedDate] = useState(todayIso);

  // Tab 3: Scan
  const [cameraOpen, setCameraOpen] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [checkingCode, setCheckingCode] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);

  // Tab 4: Shop (Features auto-save, Stripe, Add Venue Modal)
  const [savingFeatureMsg, setSavingFeatureMsg] = useState<string | null>(null);
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
  const [showAddVenueModal, setShowAddVenueModal] = useState(false);
  const [addVenueName, setAddVenueName] = useState("");
  const [addVenueArea, setAddVenueArea] = useState("");
  const [addVenueAddress, setAddVenueAddress] = useState("");
  const [addVenueCategory, setAddVenueCategory] = useState(CATEGORIES[0]);
  const [submittingVenue, setSubmittingVenue] = useState(false);

  const selectedVenue = useMemo(
    () => venues.find((v) => v.id === selectedVenueId) || venues[0] || null,
    [venues, selectedVenueId]
  );

  // Stripe return message
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const subParam = params.get("subscription");
    if (subParam === "success") {
      setToastMsg("✅ Η συνδρομή καταστήματος ενημερώθηκε επιτυχώς!");
    } else if (subParam === "cancelled") {
      setToastMsg("Η πληρωμή ακυρώθηκε.");
    }
  }, []);

  // 1. Merchant Auth Guard
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setIsAuthorizedMerchant(false);
        setAuthLoading(false);
        router.push("/login?role=merchant");
        return;
      }

      try {
        const mSnap = await getDoc(doc(db, "merchants", user.uid));
        let merchantData = mSnap.exists() ? mSnap.data() : null;

        if (!merchantData && user.email) {
          const qEmail = query(
            collection(db, "merchants"),
            where("email", "==", user.email.toLowerCase().trim())
          );
          const emailSnap = await getDocs(qEmail);
          if (!emailSnap.empty) {
            merchantData = emailSnap.docs[0].data();
          }
        }

        if (!merchantData) {
          setIsAuthorizedMerchant(false);
          setAuthLoading(false);
          return;
        }

        setCurrentUser(user);
        setIsAuthorizedMerchant(true);
        setMerchantProfile({
          companyName: merchantData.companyName || "",
          vatNumber: merchantData.vatNumber || "",
          taxOffice: merchantData.taxOffice || "",
          contactName: merchantData.contactName || user.displayName || "",
          phone: merchantData.phone || "",
          email: merchantData.email || user.email || "",
        });
      } catch (err) {
        console.error("Merchant auth guard error:", err);
        setIsAuthorizedMerchant(false);
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsub();
  }, [router]);

  // 2. Real-time Venues του Συνεργάτη
  useEffect(() => {
    if (!currentUser) return;

    const unsub = onSnapshot(
      collection(db, "venues"),
      (snap) => {
        const list: VenueDoc[] = [];
        snap.forEach((d) => {
          const data = d.data();
          const matchesOwner =
            data.ownerId === currentUser.uid ||
            (currentUser.email &&
              data.ownerEmail?.toLowerCase().trim() ===
                currentUser.email.toLowerCase().trim());

          if (!matchesOwner) return;

          list.push({
            id: d.id,
            name: data.name || d.id,
            slug: data.slug || d.id,
            area: data.area || "Αθήνα",
            category: data.category || "Εστίαση",
            tableStatus: (data.tableStatus as TableStatus) || "plenty",
            takeawayReady:
              data.takeawayReady !== undefined
                ? Boolean(data.takeawayReady)
                : true,
            features: Array.isArray(data.features) ? data.features : [],
            isPublished:
              data.isPublished !== undefined ? Boolean(data.isPublished) : true,
            subscriptionStatus: data.subscriptionStatus || "active",
            monthlyPrice: data.monthlyPrice ?? 9.99,
            validUntil: data.validUntil || "",
            subscription: data.subscription,
          });
        });

        setVenues(list);
        setVenuesLoading(false);

        if (list.length > 0) {
          setSelectedVenueId((prev) => {
            if (prev && list.some((v) => v.id === prev)) return prev;
            const savedId =
              typeof window !== "undefined"
                ? localStorage.getItem("Boost Out_merchant_venueId")
                : null;
            return list.find((v) => v.id === savedId)?.id || list[0].id;
          });
        }
      },
      (err) => {
        if (err.code !== "permission-denied") console.error(err);
      }
    );

    return () => unsub();
  }, [currentUser]);

  // 3. Real-time Slots για το επιλεγμένο κατάστημα
  useEffect(() => {
    if (!selectedVenue) return;

    const byIdMap = new Map<string, SlotDeal>();
    const byNameMap = new Map<string, SlotDeal>();

    const syncMerged = () => {
      const merged = new Map<string, SlotDeal>([...byNameMap, ...byIdMap]);
      setSlots(Array.from(merged.values()));
    };

    const unsubById = onSnapshot(
      query(collection(db, "slots"), where("venueId", "==", selectedVenue.id)),
      (snap) => {
        byIdMap.clear();
        snap.forEach((d) => {
          byIdMap.set(d.id, { id: d.id, ...(d.data() as Omit<SlotDeal, "id">) });
        });
        syncMerged();
      }
    );

    const unsubByName = onSnapshot(
      query(
        collection(db, "slots"),
        where("venueName", "==", selectedVenue.name)
      ),
      (snap) => {
        byNameMap.clear();
        snap.forEach((d) => {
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
  }, [selectedVenue]);

  // 4. Real-time Bookings για το επιλεγμένο κατάστημα
  useEffect(() => {
    if (!selectedVenue) return;

    const byIdMap = new Map<string, BookingRecord>();
    const byNameMap = new Map<string, BookingRecord>();

    const syncMerged = () => {
      const merged = new Map<string, BookingRecord>([
        ...byNameMap,
        ...byIdMap,
      ]);
      setBookings(Array.from(merged.values()));
    };

    const unsubById = onSnapshot(
      query(
        collection(db, "bookings"),
        where("venueId", "==", selectedVenue.id)
      ),
      (snap) => {
        byIdMap.clear();
        snap.forEach((d) => {
          byIdMap.set(d.id, {
            id: d.id,
            ...(d.data() as Omit<BookingRecord, "id">),
          });
        });
        syncMerged();
      }
    );

    const unsubByName = onSnapshot(
      query(
        collection(db, "bookings"),
        where("venueName", "==", selectedVenue.name)
      ),
      (snap) => {
        byNameMap.clear();
        snap.forEach((d) => {
          byNameMap.set(d.id, {
            id: d.id,
            ...(d.data() as Omit<BookingRecord, "id">),
          });
        });
        syncMerged();
      }
    );

    return () => {
      unsubById();
      unsubByName();
    };
  }, [selectedVenue]);

  // Συνδρομή επιλεγμένου καταστήματος
  const activeVenueSub = useMemo(() => {
    const status =
      selectedVenue?.subscription?.status ||
      selectedVenue?.subscriptionStatus ||
      "active";
    const planLabel =
      selectedVenue?.subscription?.planLabel || "Πρώτοι 6 Μήνες Δωρεάν";
    const validUntil =
      selectedVenue?.subscription?.validUntil ||
      selectedVenue?.validUntil ||
      "";
    const isActive =
      status === "active" && selectedVenue?.isPublished !== false;

    return { status, planLabel, validUntil, isActive };
  }, [selectedVenue]);

  // Ομαδοποίηση κρατήσεων ανά ISO ημερομηνία για το Ημερολόγιο
  const bookingsByIsoDate = useMemo(() => {
    const map = new Map<string, BookingRecord[]>();
    bookings.forEach((b) => {
      const key = b.isoDate || elDateToIso(b.date) || "";
      if (!key) return;
      const arr = map.get(key) || [];
      arr.push(b);
      map.set(key, arr);
    });
    map.forEach((arr, key) => {
      arr.sort(
        (a, b) =>
          timeToMinutes(a.timeWindow.split(/[-–]/)[0] || "00:00") -
          timeToMinutes(b.timeWindow.split(/[-–]/)[0] || "00:00")
      );
      map.set(key, arr);
    });
    return map;
  }, [bookings]);

  // --- OFFER FORM HANDLERS ---

  const openNewOfferForm = () => {
    setOfferForm({
      editingId: null,
      discountNum: 30,
      days: [0, 1, 2, 3, 4],
      startTime: "12:00",
      endTime: "14:00",
      seats: 10,
      error: "",
      confirmDelete: false,
    });
  };

  const openEditOfferForm = (slot: SlotDeal) => {
    const parts = slot.timeWindow.split(/[-–]/).map((p) => p.trim());
    setOfferForm({
      editingId: slot.id,
      discountNum: parseDiscountNum(slot.discount),
      days: getSlotDaysArray(slot),
      startTime: parts[0] || "12:00",
      endTime: parts[1] || "14:00",
      seats: slot.totalTables || slot.availableTables || 6,
      error: "",
      confirmDelete: false,
    });
  };

  const handleToggleOfferActive = async (slot: SlotDeal) => {
    const nextActive = slot.isActive === false ? true : false;
    try {
      await updateDoc(doc(db, "slots", slot.id), {
        isActive: nextActive,
      });
    } catch (err) {
      console.error("Toggle offer error:", err);
      alert("Σφάλμα ενημέρωσης προσφοράς.");
    }
  };

  const handleSaveOffer = async () => {
    if (!offerForm || !selectedVenue) return;

    if (!activeVenueSub.isActive) {
      setOfferForm({
        ...offerForm,
        error:
          "Η συνδρομή του καταστήματος είναι σε αναστολή. Ενεργοποίησέ την από το tab «Κατάστημα».",
      });
      return;
    }

    if (offerForm.days.length === 0) {
      setOfferForm({ ...offerForm, error: "Διάλεξε τουλάχιστον μία μέρα." });
      return;
    }

    const startMin = timeToMinutes(offerForm.startTime, false);
    const endMin = timeToMinutes(offerForm.endTime, true);
    if (endMin <= startMin) {
      setOfferForm({
        ...offerForm,
        error: "Η ώρα λήξης πρέπει να είναι μετά την έναρξη.",
      });
      return;
    }

    const timeWindow = `${offerForm.startTime} – ${offerForm.endTime}`;
    const sortedDays = [...new Set(offerForm.days)].sort((a, b) => a - b);

    // Έλεγχος επικάλυψης με άλλες ΕΝΕΡΓΕΣ προσφορές στις ίδιες ημέρες
    const hasOverlap = slots.some((s) => {
      if (s.id === offerForm.editingId) return false;
      if (s.isActive === false) return false;
      const otherDays = getSlotDaysArray(s);
      const sharesDay = sortedDays.some((d) => otherDays.includes(d));
      return sharesDay && isTimeOverlapping(s.timeWindow, timeWindow);
    });

    if (hasOverlap) {
      setOfferForm({
        ...offerForm,
        error:
          "Υπάρχει ήδη ενεργή προσφορά που επικαλύπτει αυτές τις ώρες στις ίδιες ημέρες.",
      });
      return;
    }

    setSavingOffer(true);
    try {
      const discountLabel = `-${offerForm.discountNum}%`;
      const dayOfWeekFallback =
        sortedDays.length === 1
          ? DAYS_OF_WEEK[sortedDays[0]]?.key || "Δευτέρα"
          : formatDaysSummary(sortedDays);

      if (offerForm.editingId) {
        await updateDoc(doc(db, "slots", offerForm.editingId), {
          venueId: selectedVenue.id,
          venueName: selectedVenue.name,
          timeWindow,
          discount: discountLabel,
          totalTables: offerForm.seats,
          availableTables: offerForm.seats,
          days: sortedDays,
          dayOfWeek: dayOfWeekFallback,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, "slots"), {
          venueId: selectedVenue.id,
          venueName: selectedVenue.name,
          timeWindow,
          discount: discountLabel,
          totalTables: offerForm.seats,
          availableTables: offerForm.seats,
          days: sortedDays,
          dayOfWeek: dayOfWeekFallback,
          isActive: true,
          dailyBookings: {},
          createdAt: serverTimestamp(),
        });
      }

      setOfferForm(null);
      setToastMsg("✓ Η προσφορά αποθηκεύτηκε!");
    } catch (err) {
      console.error("Save offer error:", err);
      setOfferForm({
        ...offerForm,
        error: "Σφάλμα κατά την αποθήκευση της προσφοράς.",
      });
    } finally {
      setSavingOffer(false);
    }
  };

  const handleDeleteOffer = async () => {
    if (!offerForm?.editingId) return;
    if (!offerForm.confirmDelete) {
      setOfferForm({ ...offerForm, confirmDelete: true });
      return;
    }
    setSavingOffer(true);
    try {
      await deleteDoc(doc(db, "slots", offerForm.editingId));
      setOfferForm(null);
      setToastMsg("Η προσφορά διαγράφηκε.");
    } catch (err) {
      console.error("Delete offer error:", err);
      setOfferForm({ ...offerForm, error: "Σφάλμα διαγραφής προσφοράς." });
    } finally {
      setSavingOffer(false);
    }
  };

  // --- QR SCAN / VERIFY (2-STEP FLOW) ---

  const handleLookupTicket = async (rawValue: string) => {
    let clean = rawValue.trim();
    if (clean.toLowerCase().startsWith("boost out:")) {
      clean = clean.slice("boost out:".length).split("|")[0];
    } else if (clean.includes("/")) {
      clean = clean.split("/").pop() || clean;
    }
    clean = clean.trim().toUpperCase();

    if (!clean) {
      setVerifyResult({ kind: "error", message: "Γράψε έναν κωδικό." });
      return;
    }

    setCheckingCode(true);
    setVerifyResult(null);
    setCameraOpen(false);

    try {
      const q = query(
        collection(db, "bookings"),
        where("ticketCode", "==", clean)
      );
      const snap = await getDocs(q);

      if (snap.empty) {
        setVerifyResult({
          kind: "error",
          message: `Μη έγκυρος κωδικός (${clean}). Έλεγξέ τον και ξαναδοκίμασε.`,
        });
        return;
      }

      const bDoc = snap.docs[0];
      const booking: BookingRecord = {
        id: bDoc.id,
        ...(bDoc.data() as Omit<BookingRecord, "id">),
      };

      const belongsToMerchant = venues.some(
        (v) => v.id === booking.venueId || v.name === booking.venueName
      );
      if (venues.length > 0 && !belongsToMerchant) {
        setVerifyResult({
          kind: "error",
          message: `Αυτή η κράτηση ανήκει σε άλλο κατάστημα (${booking.venueName}).`,
        });
        return;
      }

      if (booking.status === "cancelled") {
        setVerifyResult({
          kind: "error",
          message: `Η κράτηση ${clean} έχει ακυρωθεί από τον πελάτη.`,
        });
        return;
      }

      if (booking.status === "used" || booking.status === "checked_in") {
        setVerifyResult({
          kind: "error",
          message: `Η κράτηση ${clean} έχει ήδη χρησιμοποιηθεί.`,
        });
        return;
      }

      setVerifyResult({ kind: "valid", booking });
    } catch (err) {
      console.error("Verify ticket error:", err);
      setVerifyResult({
        kind: "error",
        message: "Σφάλμα επικοινωνίας με τη βάση δεδομένων.",
      });
    } finally {
      setCheckingCode(false);
    }
  };

  const handleConfirmCheckIn = async (booking: BookingRecord) => {
    setCheckingCode(true);
    try {
      await updateDoc(doc(db, "bookings", booking.id), {
        status: "checked_in",
        checkedInAt: serverTimestamp(),
        checkedInBy: currentUser?.email || "",
      });

      // Προαιρετική ενημέρωση streak πελάτη (αν επιτρέπεται από rules)
      if (booking.customerId && booking.customerId !== "guest") {
        try {
          const userRef = doc(db, "users", booking.customerId);
          const userSnap = await getDoc(userRef);
          const nextStreak = Math.min((userSnap.data()?.streak || 0) + 1, 3);
          await setDoc(userRef, { streak: nextStreak }, { merge: true });
        } catch {
          // ignore if restricted
        }
      }

      setVerifyResult({ kind: "done", booking });
      setManualCode("");
    } catch (err) {
      console.error("Confirm check-in error:", err);
      setVerifyResult({
        kind: "error",
        message: "Σφάλμα κατά την επιβεβαίωση παρουσίας.",
      });
    } finally {
      setCheckingCode(false);
    }
  };

  const handleCalendarStatusChange = async (
    booking: BookingRecord,
    nextStatus: "checked_in" | "no_show"
  ) => {
    try {
      await updateDoc(doc(db, "bookings", booking.id), {
        status: nextStatus,
        ...(nextStatus === "checked_in"
          ? {
              checkedInAt: serverTimestamp(),
              checkedInBy: currentUser?.email || "",
            }
          : {}),
      });
    } catch (err) {
      console.error("Status update error:", err);
      alert("Σφάλμα ενημέρωσης κατάστασης.");
    }
  };

  // --- SHOP FEATURES & STATUS AUTO-SAVE ---

  const updateVenueFields = async (updates: Partial<VenueDoc>) => {
    if (!selectedVenue) return;
    setSavingFeatureMsg("Αποθήκευση...");
    try {
      await updateDoc(doc(db, "venues", selectedVenue.id), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
      setSavingFeatureMsg("Οι αλλαγές αποθηκεύτηκαν ✓");
      setTimeout(() => setSavingFeatureMsg(null), 2200);
    } catch (err) {
      console.error("Update venue error:", err);
      setSavingFeatureMsg("Σφάλμα αποθήκευσης");
    }
  };

  const toggleVenueFeature = (feat: string) => {
    if (!selectedVenue) return;
    const current = selectedVenue.features || [];
    const next = current.includes(feat)
      ? current.filter((f) => f !== feat)
      : [...current, feat];
    updateVenueFields({ features: next });
  };

  const handleStripeCheckout = async (planId: "monthly" | "annual_12m") => {
    if (!currentUser || !selectedVenue) return;
    setCheckoutLoading(planId);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchantId: currentUser.uid,
          merchantEmail: currentUser.email,
          venueId: selectedVenue.id,
          venueName: selectedVenue.name,
          planId,
        }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        alert(data.error || "Σφάλμα εκκίνησης πληρωμής Stripe.");
      }
    } catch (err) {
      console.error(err);
      alert("Σφάλμα σύνδεσης με το Stripe.");
    } finally {
      setCheckoutLoading(null);
    }
  };

  const handleApplyNewVenue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSubmittingVenue(true);

    const plan = SUBSCRIPTION_PLANS.launch_free_6m;
    const cleanEmail = (
      merchantProfile?.email ||
      currentUser.email ||
      ""
    ).toLowerCase();
    const paymentReference = `BO-${new Date().getFullYear()}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

    try {
      await addDoc(collection(db, "partner_applications"), {
        companyName: merchantProfile?.companyName || "Υπάρχων Συνεργάτης",
        vatNumber: merchantProfile?.vatNumber || "—",
        taxOffice: merchantProfile?.taxOffice || "—",
        contactName:
          merchantProfile?.contactName || currentUser.displayName || "Συνεργάτης",
        phone: merchantProfile?.phone || "—",
        email: cleanEmail,
        venueName: addVenueName.trim(),
        venueArea: addVenueArea.trim(),
        venueAddress: addVenueAddress.trim(),
        venueCategory: addVenueCategory,
        notes: "Αίτημα προσθήκης επιπλέον καταστήματος από υπάρχοντα συνεργάτη.",
        planId: plan.id,
        planLabel: plan.label,
        durationMonths: plan.durationMonths,
        price: plan.price,
        paymentReference,
        status: "pending",
        createdAt: serverTimestamp(),
      });

      await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "application_received",
          to: cleanEmail,
          contactName: merchantProfile?.contactName || "Συνεργάτη",
          companyName: merchantProfile?.companyName || "",
          venueName: addVenueName.trim(),
          venueArea: addVenueArea.trim(),
          phone: merchantProfile?.phone,
          vatNumber: merchantProfile?.vatNumber,
          planLabel: plan.label,
          price: plan.price,
          paymentReference,
        }),
      }).catch(() => {});

      setShowAddVenueModal(false);
      setAddVenueName("");
      setAddVenueArea("");
      setAddVenueAddress("");
      setToastMsg(
        `✓ Η αίτηση για το "${addVenueName.trim()}" στάλθηκε (6 μήνες δωρεάν)!`
      );
    } catch (err) {
      console.error(err);
      alert("Σφάλμα κατά την υποβολή της αίτησης.");
    } finally {
      setSubmittingVenue(false);
    }
  };

  // --- LOADING / GUARD STATES ---

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0A0A0C] text-[#9B9BA3] flex items-center justify-center text-sm">
        Έλεγχος διαπιστευτηρίων επιχείρησης...
      </div>
    );
  }

  if (isAuthorizedMerchant === false) {
    return (
      <div className="min-h-screen bg-[#0A0A0C] text-white flex flex-col items-center justify-center p-6 space-y-4">
        <div className="w-16 h-16 bg-red-500/15 border border-red-500/40 text-red-400 rounded-3xl flex items-center justify-center text-2xl">
          🚫
        </div>
        <h1 className="text-xl font-black">Μη Εξουσιοδοτημένη Πρόσβαση</h1>
        <p className="text-xs text-[#9B9BA3] text-center max-w-sm">
          Ο λογαριασμός σου δεν είναι ενεργός συνεργάτης. Συνδέσου με εταιρικό
          λογαριασμό ή υπέβαλε αίτηση συνεργασίας.
        </p>
        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => {
              signOut(auth);
              router.push("/login?role=merchant");
            }}
            className="px-4 py-2.5 bg-[#FF6D00] text-black font-bold rounded-xl text-xs cursor-pointer"
          >
            Σύνδεση Επιχείρησης
          </button>
          <Link
            href="/merchant/apply"
            className="px-4 py-2.5 bg-[#18181B] border border-[#2A2A2E] text-white font-semibold rounded-xl text-xs"
          >
            Αίτηση Συνεργασίας
          </Link>
        </div>
      </div>
    );
  }

  if (venuesLoading) {
    return (
      <div className="min-h-screen bg-[#0A0A0C] text-[#9B9BA3] flex items-center justify-center text-sm">
        Φόρτωση στοιχείων καταστήματος...
      </div>
    );
  }

  // --- CALENDAR COMPUTATION ---
  const calFirstDay = new Date(calYear, calMonth, 1);
  const calDaysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const calLead = (calFirstDay.getDay() + 6) % 7;

  let monthReservations = 0;
  let monthPeople = 0;
  const calCells: { iso: string; day: number; count: number }[] = [];

  for (let d = 1; d <= calDaysInMonth; d++) {
    const iso = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(
      d
    ).padStart(2, "0")}`;
    const dayList = bookingsByIsoDate.get(iso) || [];
    monthReservations += dayList.length;
    monthPeople += dayList.reduce(
      (sum, b) => sum + (b.status === "cancelled" ? 0 : b.partySize || 0),
      0
    );
    calCells.push({ iso, day: d, count: dayList.length });
  }

  const selectedDayBookings = bookingsByIsoDate.get(calSelectedDate) || [];
  const selectedDateObj = new Date(`${calSelectedDate}T12:00:00`);
  const countDayStatus = (matcher: (s: BookingRecord["status"]) => boolean) =>
    selectedDayBookings.filter((b) => matcher(b.status)).length;

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-white antialiased">
      <main className="max-w-2xl mx-auto px-4 pt-4 pb-28 space-y-4">
        {/* TOP BAR */}
        <header className="flex items-center gap-2.5 pb-3 border-b border-[#2A2A2E]">
          <div className="flex-1 min-w-0">
            {venues.length > 1 ? (
              <select
                value={selectedVenue?.id || ""}
                onChange={(e) => {
                  setSelectedVenueId(e.target.value);
                  localStorage.setItem(
                    "Boost Out_merchant_venueId",
                    e.target.value
                  );
                }}
                className="bg-[#18181B] border border-[#FF6D00] text-white font-bold text-sm rounded-xl px-3 py-1.5 max-w-full cursor-pointer"
              >
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.area})
                  </option>
                ))}
              </select>
            ) : (
              <div className="font-extrabold text-[17px] truncate">
                {selectedVenue?.name || "Κατάστημα"}{" "}
                <span className="text-[#FF6D00] font-bold">· Επιχείρηση</span>
              </div>
            )}
          </div>

          <Link
            href="/explore"
            className="px-3 py-2 rounded-[14px] bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] text-xs font-semibold text-white transition shrink-0"
          >
            Πελάτες
          </Link>

          <button
            type="button"
            onClick={() => signOut(auth)}
            className="px-3 py-2 rounded-[14px] bg-[#18181B] border border-[#2A2A2E] hover:border-red-500 text-xs font-semibold text-[#9B9BA3] hover:text-red-400 transition cursor-pointer shrink-0"
          >
            Έξοδος
          </button>
        </header>

        {/* TOAST MESSAGE */}
        {toastMsg && (
          <div className="p-3 bg-[#FF6D00]/15 border border-[#FF6D00] text-white rounded-2xl text-xs font-bold flex items-center justify-between gap-2">
            <span>{toastMsg}</span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              className="text-[#9B9BA3] hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* SUBSCRIPTION WARNING BANNER */}
        {selectedVenue && !activeVenueSub.isActive && (
          <div className="p-4 bg-red-500/10 border border-red-500/40 rounded-2xl flex items-center justify-between gap-3">
            <div className="text-xs">
              <b className="text-red-400 block">
                ⚠️ Η συνδρομή δεν είναι ενεργή
              </b>
              <span className="text-[#9B9BA3]">
                Το κατάστημα δεν εμφανίζεται στους πελάτες μέχρι να ανανεωθεί.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("shop")}
              className="px-3 py-2 bg-[#FF6D00] text-black font-bold text-xs rounded-xl shrink-0 cursor-pointer"
            >
              Ανανέωση
            </button>
          </div>
        )}

        {/* ================= TAB 1: ΠΡΟΣΦΟΡΕΣ ================= */}
        {activeTab === "offers" && (
          <div className="space-y-4">
            {offerForm ? (
              /* ΦΟΡΜΑ ΝΕΑΣ / ΕΠΕΞΕΡΓΑΣΙΑΣ ΠΡΟΣΦΟΡΑΣ */
              <div className="space-y-5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setOfferForm(null)}
                    className="px-3 py-1.5 rounded-xl bg-[#18181B] border border-[#2A2A2E] text-xs font-semibold cursor-pointer"
                  >
                    ← Πίσω
                  </button>
                  <h2 className="flex-1 text-center font-extrabold text-base pr-12">
                    {offerForm.editingId ? "Επεξεργασία" : "Νέα προσφορά"}
                  </h2>
                </div>

                {/* Έκπτωση */}
                <div className="space-y-2">
                  <div className="text-[11px] uppercase tracking-[0.08em] text-[#9B9BA3] font-semibold">
                    Έκπτωση
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {DISCOUNT_OPTIONS.map((v) => {
                      const on = offerForm.discountNum === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() =>
                            setOfferForm({
                              ...offerForm,
                              discountNum: v,
                              error: "",
                            })
                          }
                          className={`px-3.5 py-2 rounded-[14px] text-sm font-bold border transition cursor-pointer ${
                            on
                              ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                              : "bg-[#18181B] border-[#2A2A2E] text-white"
                          }`}
                        >
                          -{v}%
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Ημέρες */}
                <div className="space-y-2">
                  <div className="text-[11px] uppercase tracking-[0.08em] text-[#9B9BA3] font-semibold">
                    Ημέρες
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {DAYS_OF_WEEK.map((d) => {
                      const on = offerForm.days.includes(d.mondayIndex);
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => {
                            const next = on
                              ? offerForm.days.filter(
                                  (i) => i !== d.mondayIndex
                                )
                              : [...offerForm.days, d.mondayIndex];
                            setOfferForm({
                              ...offerForm,
                              days: next,
                              error: "",
                            });
                          }}
                          className={`px-3.5 py-2 rounded-[14px] text-sm font-bold border transition cursor-pointer ${
                            on
                              ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                              : "bg-[#18181B] border-[#2A2A2E] text-white"
                          }`}
                        >
                          {d.short}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setOfferForm({
                          ...offerForm,
                          days: [0, 1, 2, 3, 4],
                          error: "",
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] text-xs font-semibold cursor-pointer"
                    >
                      Δευ–Παρ
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOfferForm({
                          ...offerForm,
                          days: [5, 6],
                          error: "",
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] text-xs font-semibold cursor-pointer"
                    >
                      Σάβ–Κυρ
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOfferForm({
                          ...offerForm,
                          days: [0, 1, 2, 3, 4, 5, 6],
                          error: "",
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] text-xs font-semibold cursor-pointer"
                    >
                      Κάθε μέρα
                    </button>
                  </div>
                </div>

                {/* Ώρες */}
                <div className="space-y-2">
                  <div className="text-[11px] uppercase tracking-[0.08em] text-[#9B9BA3] font-semibold">
                    Ώρες
                  </div>
                  <div className="flex items-center gap-2.5">
                    <select
                      aria-label="Από"
                      value={offerForm.startTime}
                      onChange={(e) =>
                        setOfferForm({
                          ...offerForm,
                          startTime: e.target.value,
                          error: "",
                        })
                      }
                      className="flex-1 bg-[#18181B] border border-[#2A2A2E] focus:border-[#FF6D00] rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                    >
                      {TIME_SLOTS_15M.map((t) => (
                        <option key={`s-${t}`} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <span className="text-[#9B9BA3]">–</span>
                    <select
                      aria-label="Έως"
                      value={offerForm.endTime}
                      onChange={(e) =>
                        setOfferForm({
                          ...offerForm,
                          endTime: e.target.value,
                          error: "",
                        })
                      }
                      className="flex-1 bg-[#18181B] border border-[#2A2A2E] focus:border-[#FF6D00] rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                    >
                      {END_TIME_SLOTS.map((t) => (
                        <option key={`e-${t}`} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Διαθέσιμα τραπέζια */}
                <div className="space-y-2">
                  <div className="text-[11px] uppercase tracking-[0.08em] text-[#9B9BA3] font-semibold">
                    Διαθέσιμα τραπέζια
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setOfferForm({
                          ...offerForm,
                          seats: Math.max(1, offerForm.seats - 1),
                        })
                      }
                      className="w-11 h-11 rounded-[14px] bg-[#18181B] border border-[#2A2A2E] text-lg font-bold cursor-pointer"
                    >
                      −
                    </button>
                    <b className="min-w-[36px] text-center text-lg">
                      {offerForm.seats}
                    </b>
                    <button
                      type="button"
                      onClick={() =>
                        setOfferForm({
                          ...offerForm,
                          seats: Math.min(50, offerForm.seats + 1),
                        })
                      }
                      className="w-11 h-11 rounded-[14px] bg-[#18181B] border border-[#2A2A2E] text-lg font-bold cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Ζωντανή Προεπισκόπηση */}
                <div className="bg-[#18181B] border border-[#FF6D00] rounded-2xl p-4 space-y-1.5">
                  <div className="text-[11px] text-[#9B9BA3]">
                    Έτσι θα το δουν οι πελάτες
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="bg-[#FF6D00] text-black font-extrabold rounded-full px-2.5 py-0.5 text-xs">
                      -{offerForm.discountNum}%
                    </span>
                    <b className="text-sm text-white">
                      {selectedVenue?.name || "Κατάστημα"}
                    </b>
                  </div>
                  <div className="text-xs text-[#9B9BA3]">
                    ⏰ {offerForm.startTime} – {offerForm.endTime} ·{" "}
                    {offerForm.days.length > 0
                      ? formatDaysSummary(offerForm.days)
                      : "καμία μέρα"}
                  </div>
                  <div className="text-xs text-[#9B9BA3]">
                    Τραπέζια: {offerForm.seats}
                  </div>
                </div>

                {offerForm.error && (
                  <p
                    role="alert"
                    className="text-xs font-semibold text-[#FF8A65]"
                  >
                    ⚠️ {offerForm.error}
                  </p>
                )}

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={savingOffer}
                    onClick={handleSaveOffer}
                    className="w-full py-3.5 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingOffer
                      ? "Αποθήκευση..."
                      : "Αποθήκευση προσφοράς"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfferForm(null)}
                    className="w-full py-3 rounded-[14px] bg-[#18181B] border border-[#2A2A2E] text-sm font-semibold cursor-pointer"
                  >
                    Ακύρωση
                  </button>
                  {offerForm.editingId && (
                    <button
                      type="button"
                      disabled={savingOffer}
                      onClick={handleDeleteOffer}
                      className="w-full py-3 rounded-[14px] bg-[#18181B] border border-[#D32F2F] text-[#FF8A65] text-sm font-bold cursor-pointer"
                    >
                      {offerForm.confirmDelete
                        ? "Σίγουρα; Πάτα ξανά για διαγραφή"
                        : "Διαγραφή προσφοράς"}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* ΛΙΣΤΑ ΠΡΟΣΦΟΡΩΝ */
              <>
                <div className="flex items-center justify-between pt-1">
                  <h2 className="text-lg font-extrabold">Οι προσφορές μου</h2>
                  <button
                    type="button"
                    onClick={openNewOfferForm}
                    className="px-4 py-2 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-xs cursor-pointer"
                  >
                    + Νέα
                  </button>
                </div>

                {slots.length === 0 ? (
                  <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-8 text-center space-y-2">
                    <div className="text-3xl">🏷️</div>
                    <p className="text-xs text-[#9B9BA3]">
                      Δεν έχεις προσφορές ακόμα. Πάτα «+ Νέα» για να φτιάξεις
                      την πρώτη.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {slots.map((slot) => {
                      const isOn = slot.isActive !== false;
                      const activeToday = isSlotActiveToday(
                        slot,
                        todayIso,
                        todayGreekDay
                      );
                      const remainingToday = getSlotRemainingTables(
                        slot,
                        todayIso
                      );

                      return (
                        <div
                          key={slot.id}
                          className={`bg-[#18181B] border rounded-2xl p-4 space-y-1.5 transition ${
                            isOn
                              ? "border-[#2A2A2E]"
                              : "border-[#2A2A2E] opacity-60"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <b className="text-[22px] text-[#FF6D00] flex-1">
                              {slot.discount}
                            </b>
                            <button
                              type="button"
                              onClick={() => openEditOfferForm(slot)}
                              className="px-3 py-1.5 rounded-xl bg-[#0A0A0C] border border-[#2A2A2E] hover:border-[#FF6D00] text-xs font-semibold cursor-pointer"
                            >
                              Επεξεργασία
                            </button>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isOn}
                              onClick={() => handleToggleOfferActive(slot)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                                isOn
                                  ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                                  : "bg-[#0A0A0C] border-[#2A2A2E] text-white"
                              }`}
                            >
                              {isOn ? "Ενεργή" : "Ανενεργή"}
                            </button>
                          </div>

                          <div className="text-xs text-[#9B9BA3]">
                            ⏰ {slot.timeWindow} ·{" "}
                            {formatDaysSummary(slot.days, slot.dayOfWeek)}
                          </div>
                          <div className="text-xs text-[#9B9BA3]">
                            Τραπέζια: {slot.totalTables}
                            {activeToday && isOn && (
                              <span className="text-[#FF6D00] font-semibold">
                                {" "}
                                · Σήμερα διαθέσιμα: {remainingToday}/
                                {slot.totalTables}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ================= TAB 2: ΗΜΕΡΟΛΟΓΙΟ ================= */}
        {activeTab === "calendar" && (
          <div className="space-y-4">
            {/* Πλοήγηση Μήνα */}
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                aria-label="Προηγούμενος μήνας"
                onClick={() => {
                  const d = new Date(calYear, calMonth - 1, 1);
                  setCalYear(d.getFullYear());
                  setCalMonth(d.getMonth());
                }}
                className="w-9 h-9 rounded-full bg-[#18181B] border border-[#2A2A2E] text-lg grid place-items-center cursor-pointer"
              >
                ‹
              </button>
              <div className="text-center">
                <h2 className="text-base font-extrabold">
                  {GREEK_MONTHS[calMonth]} {calYear}
                </h2>
                <small className="text-xs text-[#9B9BA3]">
                  {monthReservations} κρατήσεις · {monthPeople} άτομα τον μήνα
                </small>
              </div>
              <button
                type="button"
                aria-label="Επόμενος μήνας"
                onClick={() => {
                  const d = new Date(calYear, calMonth + 1, 1);
                  setCalYear(d.getFullYear());
                  setCalMonth(d.getMonth());
                }}
                className="w-9 h-9 rounded-full bg-[#18181B] border border-[#2A2A2E] text-lg grid place-items-center cursor-pointer"
              >
                ›
              </button>
            </div>

            {/* Πλέγμα Ημερολογίου */}
            <div>
              <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
                {DAYS_OF_WEEK.map((d) => (
                  <small key={d.key} className="text-[11px] text-[#9B9BA3]">
                    {d.short}
                  </small>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: calLead }).map((_, i) => (
                  <span key={`empty-${i}`} />
                ))}
                {calCells.map((cell) => {
                  const isSel = cell.iso === calSelectedDate;
                  const isToday = cell.iso === todayIso;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => setCalSelectedDate(cell.iso)}
                      className={`py-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition cursor-pointer ${
                        isSel
                          ? "bg-[#FF6D00] text-black font-extrabold border border-[#FF6D00]"
                          : isToday
                          ? "bg-[#18181B] text-white font-bold border-2 border-[#FF6D00]"
                          : "bg-[#18181B] text-white border border-[#2A2A2E]"
                      }`}
                    >
                      <span className="text-xs">{cell.day}</span>
                      <span
                        className={`text-[10px] ${
                          cell.count > 0 ? "opacity-100 font-bold" : "opacity-35"
                        }`}
                      >
                        {cell.count > 0 ? cell.count : "·"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Λεπτομέρειες Επιλεγμένης Ημέρας */}
            <div className="pt-2 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-extrabold">
                  {GREEK_DAYS_FULL[selectedDateObj.getDay()]}{" "}
                  {selectedDateObj.getDate()}{" "}
                  {GREEK_MONTHS[selectedDateObj.getMonth()]}
                  {calSelectedDate === todayIso ? " · Σήμερα" : ""}
                </h3>
                {calSelectedDate !== todayIso && (
                  <button
                    type="button"
                    onClick={() => {
                      setCalSelectedDate(todayIso);
                      setCalYear(nowDate.getFullYear());
                      setCalMonth(nowDate.getMonth());
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#18181B] border border-[#2A2A2E] text-xs font-bold cursor-pointer"
                  >
                    Σήμερα
                  </button>
                )}
              </div>

              <p className="text-xs text-[#9B9BA3]">
                {selectedDayBookings.length} κρατήσεις · Ήρθαν{" "}
                {countDayStatus((s) => s === "checked_in" || s === "used")} ·
                Εκκρεμούν {countDayStatus((s) => s === "confirmed")} · Δεν ήρθαν{" "}
                {countDayStatus((s) => s === "no_show")} · Ακυρώθηκαν{" "}
                {countDayStatus((s) => s === "cancelled")}
              </p>

              {selectedDayBookings.length === 0 ? (
                <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-6 text-center text-xs text-[#9B9BA3]">
                  Καμία κράτηση αυτή τη μέρα.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedDayBookings.map((b) => {
                    const meta = getBookingStatusMeta(b.status);
                    return (
                      <div
                        key={b.id}
                        className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <b className="font-mono text-sm text-white block">
                              {b.ticketCode}
                            </b>
                            <small className="text-xs text-[#9B9BA3]">
                              {b.partySize} άτομα · {b.timeWindow} ·{" "}
                              {b.discount}
                            </small>
                          </div>
                          <b
                            className="text-xs font-extrabold"
                            style={{ color: meta.color }}
                          >
                            {meta.label}
                          </b>
                        </div>

                        {b.status === "confirmed" && (
                          <div className="flex gap-2 pt-1.5 border-t border-[#2A2A2E]">
                            <button
                              type="button"
                              onClick={() =>
                                handleCalendarStatusChange(b, "checked_in")
                              }
                              className="flex-1 py-1.5 rounded-xl bg-[#4caf50]/15 border border-[#4caf50]/40 text-[#4caf50] text-xs font-bold cursor-pointer"
                            >
                              ✓ Ήρθαν
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleCalendarStatusChange(b, "no_show")
                              }
                              className="flex-1 py-1.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold cursor-pointer"
                            >
                              ✕ Δεν ήρθαν
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 3: ΣΑΡΩΣΗ ================= */}
        {activeTab === "scan" && (
          <div className="space-y-4">
            <h2 className="text-lg font-extrabold pt-1">Έλεγχος κράτησης</h2>

            <button
              type="button"
              onClick={() => {
                setCameraOpen((prev) => !prev);
                setVerifyResult(null);
              }}
              className="w-full py-3.5 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm cursor-pointer"
            >
              {cameraOpen ? "✕ Κλείσιμο Κάμερας" : "📷 Σάρωση QR"}
            </button>

            {cameraOpen && (
              <div className="bg-[#18181B] border border-[#FF6D00] rounded-2xl p-3 flex flex-col items-center">
                <div className="w-full max-w-[290px] aspect-square rounded-xl overflow-hidden">
                  <Scanner
                    onScan={(result: { rawValue: string }[]) => {
                      if (result && result.length > 0 && !checkingCode) {
                        handleLookupTicket(result[0].rawValue);
                      }
                    }}
                  />
                </div>
                <p className="text-xs text-[#9B9BA3] mt-2">
                  Στρέψε την κάμερα στο QR code του πελάτη.
                </p>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleLookupTicket(manualCode);
              }}
              className="flex gap-2.5"
            >
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                placeholder="ή γράψε κωδικό, π.χ. KAF-4821"
                className="flex-1 min-w-0 bg-[#18181B] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-[#9B9BA3]"
              />
              <button
                type="submit"
                disabled={checkingCode}
                className="px-5 py-2.5 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm cursor-pointer disabled:opacity-50 shrink-0"
              >
                {checkingCode ? "..." : "Έλεγχος"}
              </button>
            </form>

            {/* Αποτέλεσμα Ελέγχου (2-step) */}
            {verifyResult?.kind === "error" && (
              <div className="bg-[#18181B] border border-[#D32F2F] rounded-2xl p-4">
                <b className="text-sm text-[#FF8A65]">
                  ❌ {verifyResult.message}
                </b>
              </div>
            )}

            {verifyResult?.kind === "valid" && (
              <div className="bg-[#18181B] border border-[#2E7D32] rounded-2xl p-4 space-y-3">
                <div>
                  <b className="text-base text-[#4caf50] block">
                    ✅ Έγκυρη κράτηση
                  </b>
                  <p className="text-xs text-[#9B9BA3] mt-1">
                    <span className="font-mono text-white font-bold">
                      {verifyResult.booking.ticketCode}
                    </span>{" "}
                    · {verifyResult.booking.partySize} άτομα ·{" "}
                    {verifyResult.booking.timeWindow} ·{" "}
                    <span className="text-[#FF6D00] font-bold">
                      {verifyResult.booking.discount}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={checkingCode}
                  onClick={() => handleConfirmCheckIn(verifyResult.booking)}
                  className="w-full py-3 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm cursor-pointer disabled:opacity-50"
                >
                  {checkingCode ? "Αποθήκευση..." : "Επιβεβαίωση παρουσίας"}
                </button>
              </div>
            )}

            {verifyResult?.kind === "done" && (
              <div className="bg-[#18181B] border border-[#2E7D32] rounded-2xl p-4">
                <b className="text-base text-[#4caf50] block">
                  ✅ Η παρουσία επιβεβαιώθηκε
                </b>
                <p className="text-xs text-[#9B9BA3] mt-1">
                  {verifyResult.booking.ticketCode} ·{" "}
                  {verifyResult.booking.partySize} άτομα · Εφάρμοσε έκπτωση{" "}
                  <strong className="text-[#FF6D00]">
                    {verifyResult.booking.discount}
                  </strong>{" "}
                  στον λογαριασμό.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 4: ΚΑΤΑΣΤΗΜΑ ================= */}
        {activeTab === "shop" && selectedVenue && (
          <div className="space-y-6">
            {/* Κάρτα Καταστήματος */}
            <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-4 flex items-center justify-between gap-3">
              <div>
                <b className="text-lg block">{selectedVenue.name}</b>
                <small className="text-xs text-[#9B9BA3]">
                  {selectedVenue.area} · {selectedVenue.category}
                </small>
              </div>
              <Link
                href="/merchant/profile"
                className="px-3.5 py-2 rounded-xl bg-[#0A0A0C] border border-[#2A2A2E] hover:border-[#FF6D00] text-xs font-bold shrink-0"
              >
                ⚙️ Στοιχεία &amp; Χάρτης
              </Link>
            </div>

            {/* Ζωντανή Διαθεσιμότητα & Take away */}
            <div className="space-y-2.5">
              <div className="text-[11px] uppercase tracking-[0.08em] text-[#9B9BA3] font-semibold">
                Κατάσταση Καταστήματος Τώρα
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "plenty", label: "🟢 Άνετο" },
                    { id: "few", label: "🟠 1-3 Τραπέζια" },
                    { id: "full", label: "🔴 Πλήρες" },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => updateVenueFields({ tableStatus: st.id })}
                    className={`py-2.5 rounded-[14px] text-xs font-bold border transition cursor-pointer ${
                      selectedVenue.tableStatus === st.id
                        ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                        : "bg-[#18181B] border-[#2A2A2E] text-white"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-3.5">
                <div>
                  <b className="text-sm block">🛍️ Δέχεσαι Take away;</b>
                  <small className="text-xs text-[#9B9BA3]">
                    Επιτρέπει κρατήσεις παραλαβής
                  </small>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedVenue.takeawayReady}
                  onClick={() =>
                    updateVenueFields({
                      takeawayReady: !selectedVenue.takeawayReady,
                    })
                  }
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    selectedVenue.takeawayReady
                      ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                      : "bg-[#0A0A0C] border-[#2A2A2E] text-white"
                  }`}
                >
                  {selectedVenue.takeawayReady ? "Ναι" : "Όχι"}
                </button>
              </div>
            </div>

            {/* 17 Χαρακτηριστικά Καταστήματος */}
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-extrabold">
                  Χαρακτηριστικά καταστήματος
                </h2>
                <p className="text-xs text-[#9B9BA3] mt-0.5">
                  Επίλεξε όσα ισχύουν. Οι πελάτες τα βλέπουν και μπορούν να
                  φιλτράρουν με βάση αυτά.
                </p>
              </div>

              {FEATURE_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <div className="text-[11px] uppercase tracking-[0.08em] text-[#9B9BA3] font-semibold">
                    {group.title}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {group.items.map((feat) => {
                      const on = selectedVenue.features.includes(feat);
                      return (
                        <button
                          key={feat}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleVenueFeature(feat)}
                          className={`px-3.5 py-2 rounded-[14px] text-xs font-bold border transition cursor-pointer ${
                            on
                              ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                              : "bg-[#18181B] border-[#2A2A2E] text-white"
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

              {/* Προεπισκόπηση χαρακτηριστικών */}
              <div className="bg-[#18181B] border border-[#FF6D00] rounded-2xl p-4 space-y-2">
                <div className="text-xs text-[#9B9BA3]">
                  Έτσι θα φαίνονται στους πελάτες (
                  {selectedVenue.features.length})
                </div>
                {selectedVenue.features.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedVenue.features.map((f) => (
                      <span
                        key={f}
                        className="border border-[#2A2A2E] rounded-full px-2.5 py-1 text-[11px] text-white"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                ) : (
                  <small className="text-xs text-[#9B9BA3]">
                    Δεν έχεις επιλέξει τίποτα ακόμα.
                  </small>
                )}
              </div>

              <p className="text-center text-xs text-[#9B9BA3]">
                {savingFeatureMsg || "Οι αλλαγές αποθηκεύονται αυτόματα."}
              </p>
            </div>

            {/* Συνδρομή Καταστήματος (Stripe) */}
            <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.08em] text-[#9B9BA3] font-semibold">
                    Συνδρομή Καταστήματος
                  </div>
                  <b className="text-sm text-white block mt-0.5">
                    {activeVenueSub.planLabel}
                  </b>
                  {activeVenueSub.validUntil && (
                    <small className="text-xs text-[#9B9BA3]">
                      Ισχύει έως: {activeVenueSub.validUntil}
                    </small>
                  )}
                </div>
                <span
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                    activeVenueSub.isActive
                      ? "bg-[#4caf50]/15 text-[#4caf50]"
                      : "bg-red-500/15 text-red-400"
                  }`}
                >
                  {activeVenueSub.isActive ? "✓ Ενεργή" : "Αναστολή"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={checkoutLoading !== null}
                  onClick={() => handleStripeCheckout("monthly")}
                  className="py-2.5 px-3 rounded-xl bg-[#0A0A0C] border border-[#2A2A2E] hover:border-[#FF6D00] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {checkoutLoading === "monthly"
                    ? "Μετάβαση..."
                    : "💳 Μηνιαίο · 9,99 €/μήνα"}
                </button>
                <button
                  type="button"
                  disabled={checkoutLoading !== null}
                  onClick={() => handleStripeCheckout("annual_12m")}
                  className="py-2.5 px-3 rounded-xl bg-[#FF6D00] hover:bg-[#F05100] text-black text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {checkoutLoading === "annual_12m"
                    ? "Μετάβαση..."
                    : "⭐ Ετήσιο · 95,88 €/έτος (-24€)"}
                </button>
              </div>
            </div>

            {/* Προσθήκη Επιπλέον Καταστήματος */}
            <button
              type="button"
              onClick={() => setShowAddVenueModal(true)}
              className="w-full py-3 rounded-[14px] bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] text-sm font-bold cursor-pointer"
            >
              + Προσθήκη νέου καταστήματος (6 μήνες δωρεάν)
            </button>
          </div>
        )}
      </main>

      {/* ================= BOTTOM NAVIGATION (4 TABS) ================= */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-[#0A0A0C]/95 backdrop-blur-md border-t border-[#2A2A2E]">
        <div className="max-w-2xl mx-auto grid grid-cols-4 py-1.5 pb-[calc(6px+env(safe-area-inset-bottom,0px))]">
          {(
            [
              { id: "offers", icon: "🏷️", label: "Προσφορές" },
              { id: "calendar", icon: "📅", label: "Ημερολόγιο" },
              { id: "scan", icon: "📷", label: "Σάρωση" },
              { id: "shop", icon: "🏪", label: "Κατάστημα" },
            ] as const
          ).map((item) => {
            const isOn = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setOfferForm(null);
                  setCameraOpen(false);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={`flex flex-col items-center justify-center py-1 text-[11px] font-semibold transition cursor-pointer ${
                  isOn ? "text-[#FF6D00]" : "text-[#9B9BA3] hover:text-white"
                }`}
              >
                <span className="text-2xl leading-none mb-1">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ================= MODAL: ΠΡΟΣΘΗΚΗ ΝΕΟΥ ΚΑΤΑΣΤΗΜΑΤΟΣ ================= */}
      {showAddVenueModal && (
        <div
          onClick={() => setShowAddVenueModal(false)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-6 max-w-md w-full space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold">
                ➕ Νέο Κατάστημα (6 μήνες δωρεάν)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddVenueModal(false)}
                className="text-[#9B9BA3] hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-[#9B9BA3]">
              Τα στοιχεία εταιρείας/ΑΦΜ συμπληρώνονται αυτόματα από τον
              λογαριασμό σου.
            </p>

            <form onSubmit={handleApplyNewVenue} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#9B9BA3] mb-1">
                  Όνομα Καταστήματος *
                </label>
                <input
                  required
                  type="text"
                  value={addVenueName}
                  onChange={(e) => setAddVenueName(e.target.value)}
                  placeholder="π.χ. Bistro Γλυφάδα"
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] rounded-xl px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[#9B9BA3] mb-1">Περιοχή *</label>
                  <input
                    required
                    type="text"
                    value={addVenueArea}
                    onChange={(e) => setAddVenueArea(e.target.value)}
                    placeholder="π.χ. Γλυφάδα"
                    className="w-full bg-[#0A0A0C] border border-[#2A2A2E] rounded-xl px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-[#9B9BA3] mb-1">
                    Κατηγορία *
                  </label>
                  <select
                    value={addVenueCategory}
                    onChange={(e) => setAddVenueCategory(e.target.value)}
                    className="w-full bg-[#0A0A0C] border border-[#2A2A2E] rounded-xl px-3.5 py-2.5 text-sm text-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[#9B9BA3] mb-1">Διεύθυνση *</label>
                <input
                  required
                  type="text"
                  value={addVenueAddress}
                  onChange={(e) => setAddVenueAddress(e.target.value)}
                  placeholder="Οδός & αριθμός"
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] rounded-xl px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddVenueModal(false)}
                  className="flex-1 py-2.5 bg-[#0A0A0C] border border-[#2A2A2E] rounded-xl font-bold cursor-pointer"
                >
                  Άκυρο
                </button>
                <button
                  type="submit"
                  disabled={submittingVenue}
                  className="flex-1 py-2.5 bg-[#FF6D00] hover:bg-[#F05100] text-black rounded-xl font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {submittingVenue ? "Αποστολή..." : "Υποβολή Αίτησης"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}