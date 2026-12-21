"use client";

import { checkConsumerTicketQuota } from "@/lib/consumerQuota";
import { BoostOutLogo } from "@/components/BoostOutLogo";
import { useRouter } from "next/navigation";
import { useState, useEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import {
  collection,
  onSnapshot,
  doc,
  addDoc,
  getDoc,
  updateDoc,
  arrayUnion,
  runTransaction,
  serverTimestamp,
  query,
  where,
  getDocs,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import type { TableStatus } from "@/components/VenueMap";
import {
  getTodayIsoDate,
  getTodayGreekDayName,
  isSlotActiveToday,
  getSlotRemainingTables,
  parseTimeWindowEndDate,
} from "@/lib/schedule";
import {
  SQUAD_HOLD_DURATION_MS,
  SquadHoldDoc,
  isFlashDealLive,
  isBountyLive,
  formatCountdownMs,
} from "@/lib/liveDeals";

const VenueMap = dynamic(() => import("@/components/VenueMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-80 bg-subtle rounded-3xl border border-border-theme flex items-center justify-center text-xs text-text-muted my-6">
      Φόρτωση διαδραστικού χάρτη...
    </div>
  ),
});

export const VIBE_OPTIONS = [
  "☀️ Έχει ήλιο έξω",
  "🔥 Σόμπες αναμμένες",
  "💻 Χαλαρό για δουλειά",
  "⚽ Δείχνει αγώνα",
];

const AI_QUICK_PROMPTS = [
  {
    label: "🍷 Ραντεβού για 2 (Cozy)",
    query: "Είμαστε 2 άτομα για ραντεβού, θέλουμε ζεστή ατμόσφαιρα με σόμπες",
  },
  {
    label: "💻 Ήσυχο καφέ για laptop",
    query: "Ψάχνω χαλαρό μαγαζί για δουλειά με laptop και καφέ",
  },
  {
    label: "🌧️ Βρέχει! Δείξε μου Weather Deals",
    query: "Πιάσε βροχή, δείξε μου προσφορές καιρού και ζεστά στέκια",
  },
  {
    label: "🎯 Ακυρώσεις Τελευταίας Στιγμής (Bounty)",
    query: "Θέλω No-Show Bounty με -40% και δωρεάν κέρασμα τώρα",
  },
];

interface SlotDeal {
  id: string;
  venueId?: string;
  venueName: string;
  timeWindow: string;
  discount: string;
  availableTables: number;
  totalTables: number;
  isPanicSlot?: boolean;
  isBounty?: boolean;
  isRainDeal?: boolean;
  isVipOnly?: boolean;
  bonusPerk?: string;
  dayOfWeek?: string;
  expiresAt?: number;
  specificDate?: string;
  dailyBookings?: Record<string, number>;
  microZoneOnly?: "student" | "office" | null;
}

interface VenueDoc {
  id: string;
  slug: string;
  name: string;
  category: string;
  area: string;
  address: string;
  image: string;
  lat: number;
  lng: number;
  tableStatus: TableStatus;
  takeawayReady: boolean;
  panicDealActive: boolean;
  panicDealText: string;
  vibeTags: string[];
  microZoneType: "student" | "office" | null;
  rainAutoDeal?: boolean;
  missYouCampaign?: boolean;
  bountyActive?: boolean;
  bountyText?: string;
  isPublished?: boolean;
  panicDealExpiresAt?: number | null;
  panicDealTables?: number;
  panicDealTotalTables?: number;
  bountyExpiresAt?: number | null;
  bountyTables?: number;
  subscriptionStatus?: string;
}

interface VenueWithSlots extends VenueDoc {
  slots: SlotDeal[];
}

interface Booking {
  ticketCode: string;
  venueName: string;
  timeWindow: string;
  discount: string;
  partySize: number;
  date: string;
  orderMode?: "dine-in" | "takeaway";
}

function useCountdown(timeWindow: string, expiresAt?: number) {
  const [timeLeft, setTimeLeft] = useState<{ label: string; isExpired: boolean }>({
    label: "",
    isExpired: false,
  });

  useEffect(() => {
    const calculateTime = () => {
      const now = new Date();
      const target =
        typeof expiresAt === "number"
          ? new Date(expiresAt)
          : parseTimeWindowEndDate(timeWindow, now);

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

    calculateTime();
    const interval = setInterval(calculateTime, 1000);
    return () => clearInterval(interval);
  }, [timeWindow, expiresAt]);

  return timeLeft;
}

function SlotItem({
  slot,
  userStreak,
  onSelect,
}: {
  slot: SlotDeal;
  userStreak: number;
  onSelect: () => void;
}) {
  const { label, isExpired } = useCountdown(slot.timeWindow, slot.expiresAt);
  const isLockedVip = Boolean(slot.isVipOnly && userStreak < 3);
  const isAvailable = slot.availableTables > 0 && !isExpired && !isLockedVip;

  return (
    <div
      className={`p-3 rounded-2xl border flex items-center justify-between transition ${
        slot.isBounty
          ? "bg-amber-400/15 border-2 border-amber-500"
          : slot.isPanicSlot
          ? "bg-red-50 border-red-200"
          : slot.isRainDeal
          ? "bg-sky-500/10 border-sky-400"
          : slot.microZoneOnly
          ? "bg-indigo-50 border-indigo-200"
          : "bg-subtle/80 border-border-theme hover:border-brand"
      }`}
    >
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-text-main">{slot.timeWindow}</span>
          {slot.isBounty && (
            <span className="text-[10px] font-black bg-amber-400 text-neutral-950 px-2 py-0.5 rounded-full">
              🎯 NO-SHOW BOUNTY
            </span>
          )}
          {slot.isPanicSlot && (
            <span className="text-[10px] font-extrabold bg-red-600 text-white px-2 py-0.5 rounded-full animate-pulse">
              🔥 FLASH DEAL
            </span>
          )}
          {slot.isRainDeal && (
            <span className="text-[10px] font-extrabold bg-sky-600 text-white px-2 py-0.5 rounded-full">
              🌧️ WEATHER DEAL
            </span>
          )}
          {slot.isVipOnly && (
            <span className="text-[10px] font-bold bg-brand text-white px-2 py-0.5 rounded-full shadow-sm">
              ⭐ VIP SECRET
            </span>
          )}
          {slot.microZoneOnly === "student" && (
            <span className="text-[10px] font-bold bg-purple-100 text-purple-700 border border-purple-200 px-2 py-0.5 rounded-full">
              🎓 Φοιτητικό Πάσο
            </span>
          )}
          {slot.microZoneOnly === "office" && (
            <span className="text-[10px] font-bold bg-blue-100 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full">
              💼 Office Break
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
        <div className="text-xs text-brand-text font-bold mt-0.5">
          {slot.discount}{" "}
          {slot.bonusPerk && <span className="ml-1">{slot.bonusPerk}</span>}
        </div>
        <div className="text-[11px] text-text-muted">
          {isExpired
            ? "Η προσφορά ολοκληρώθηκε"
            : slot.availableTables > 0
            ? `${slot.availableTables} τραπέζια απομένουν`
            : "Εξαντλήθηκε"}
        </div>
      </div>

      <button
        type="button"
        disabled={!isAvailable}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shadow-sm shrink-0 ${
          isAvailable
            ? slot.isBounty
              ? "bg-amber-400 hover:bg-amber-500 text-neutral-950 font-black"
              : slot.isPanicSlot
              ? "bg-red-600 hover:bg-red-500 text-white shadow-red-600/20"
              : slot.isRainDeal
              ? "bg-sky-600 hover:bg-sky-700 text-white"
              : "bg-brand hover:bg-brand-hover text-white"
            : "bg-subtle text-text-muted cursor-not-allowed shadow-none border border-border-theme"
        }`}
      >
        {isLockedVip
          ? "🔒 Μόνο για VIPs"
          : isExpired
          ? "Έληξε"
          : slot.availableTables > 0
          ? slot.isBounty
            ? "🎯 Bounty"
            : "Κράτηση"
          : "Full"}
      </button>
    </div>
  );
}

export default function Home() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const [venueList, setVenueList] = useState<VenueDoc[]>([]);
  const [slotList, setSlotList] = useState<SlotDeal[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedVenue, setSelectedVenue] = useState<VenueDoc | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<SlotDeal | null>(null);
  const [partySize, setPartySize] = useState(2);
  const [orderMode, setOrderMode] = useState<"dine-in" | "takeaway">("dine-in");
  const [currentBooking, setCurrentBooking] = useState<Booking | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isMerchantUser, setIsMerchantUser] = useState(false);

  // Φίλτρα
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedArea, setSelectedArea] = useState("all");
  const [minDiscount, setMinDiscount] = useState<number>(0);
  const [selectedVibes, setSelectedVibes] = useState<string[]>([]);
  const [onlyPanicDeals, setOnlyPanicDeals] = useState(false);
  const [onlyTakeaway, setOnlyTakeaway] = useState(false);
  const [showMap, setShowMap] = useState(false);

  // Dark/Light Mode, Gamification Streak & Micro-Zone Pass (Live από Firestore)
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [userStreak, setUserStreak] = useState(0);
  const [verifiedPass, setVerifiedPass] = useState<{
    type: "student" | "office";
    email: string;
  } | null>(null);

  // Live Smart States
  const [rainModeActive, setRainModeActive] = useState(false);
  const [showMissYouBanner, setShowMissYouBanner] = useState(false);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeSquadId, setActiveSquadId] = useState<string | null>(null);
  const [activeSquadHold, setActiveSquadHold] = useState<SquadHoldDoc | null>(null);
  const [squadBusy, setSquadBusy] = useState(false);

  // #9 AI Mood Concierge State
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiResponse, setAiResponse] = useState<string | null>(null);

  useEffect(() => {
    // Φόρτωση Theme
    const savedTheme =
      localStorage.getItem("boostout_theme") ||
      localStorage.getItem("Boost Out_theme");
    if (
      savedTheme === "dark" ||
      (!savedTheme && window.matchMedia("(prefers-color-scheme: dark)").matches)
    ) {
      setIsDarkMode(true);
      document.documentElement.classList.add("dark");
    } else {
      setIsDarkMode(false);
      document.documentElement.classList.remove("dark");
    }

    let unsubUser = () => {};

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        try {
          const mSnap = await getDoc(doc(db, "merchants", user.uid));
          setIsMerchantUser(mSnap.exists());

          // Live παρακολούθηση VIP Streak & Micro-Zone Pass από Firestore
          unsubUser = onSnapshot(
            doc(db, "users", user.uid),
            (docSnap) => {
              if (docSnap.exists()) {
                const data = docSnap.data();
                setUserStreak(data.streak ?? 0);
                setVerifiedPass(data.microZonePass || null);
              } else {
                setUserStreak(0);
                setVerifiedPass(null);
              }
            },
            (err) => {
              if (err.code !== "permission-denied") console.error(err);
            }
          );

          // Αλγόριθμος "MISS YOU": Έλεγχος τελευταίας επίσκεψης (>14 μέρες)
          const qAll = query(
            collection(db, "bookings"),
            where("customerId", "==", user.uid)
          );
          const snapAll = await getDocs(qAll);
          const pastBookings = snapAll.docs
            .map((d) => d.data())
            .filter((b) => b.status === "checked_in" || b.status === "used")
            .sort(
              (a, b) =>
                (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
            );

          if (pastBookings.length > 0) {
            const lastCheckIn = pastBookings[0].createdAt?.toDate();
            if (lastCheckIn) {
              const diffTime = Math.abs(
                new Date().getTime() - lastCheckIn.getTime()
              );
              const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
              if (diffDays > 14) {
                setShowMissYouBanner(true);
              }
            }
          }
        } catch (err) {
          console.error("Σφάλμα ανάκτησης ιστορικού:", err);
        }
      } else {
        unsubUser();
        setUserStreak(0);
        setVerifiedPass(null);
        setShowMissYouBanner(false);
        setIsMerchantUser(false);
      }
    });

    // Global Automations (Καιρός & Force Demo Miss You από Admin)
    const unsubSettings = onSnapshot(doc(db, "settings", "system"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setRainModeActive(data.isRaining === true);
        if (data.globalMissYou === true) {
          setShowMissYouBanner(true);
        }
      } else {
        setRainModeActive(false);
      }
    });

    return () => {
      unsubAuth();
      unsubUser();
      unsubSettings();
    };
  }, []);

  // Ενιαίο ρολόι 1 δευτερολέπτου για Flash Deals, Bounties & Squad Hold
  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  // Ανάγνωση ?squad=<holdId> από το URL (χωρίς useSearchParams για καθαρό build)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("squad");
    if (fromUrl) {
      setActiveSquadId(fromUrl);
    }
  }, []);

  // Real-time παρακολούθηση ενεργού Squad Hold από Firestore
  useEffect(() => {
    if (!activeSquadId) {
      setActiveSquadHold(null);
      return;
    }

    const unsub = onSnapshot(
      doc(db, "squad_holds", activeSquadId),
      (snap) => {
        if (!snap.exists()) {
          setActiveSquadHold(null);
          return;
        }
        const data = snap.data() as Omit<SquadHoldDoc, "id">;
        if (data.status !== "active") {
          setActiveSquadHold(null);
          return;
        }
        setActiveSquadHold({ id: snap.id, ...data });
      },
      (err) => {
        console.error("Squad hold listener error:", err);
      }
    );

    return () => unsub();
  }, [activeSquadId]);

  useEffect(() => {
    const unsubVenues = onSnapshot(collection(db, "venues"), (snap) => {
      const vArr: VenueDoc[] = [];
      snap.docs.forEach((d, index) => {
        const data = d.data();
        const effectiveSubStatus =
          data.subscription?.status || data.subscriptionStatus || "active";
        if (data.isPublished === false || effectiveSubStatus === "past_due") {
          return;
        }
        const defaultVibes =
          index % 2 === 0
            ? ["☀️ Έχει ήλιο έξω", "💻 Χαλαρό για δουλειά"]
            : ["🔥 Σόμπες αναμμένες", "⚽ Δείχνει αγώνα"];

        vArr.push({
          id: d.id,
          slug: data.slug || d.id,
          name: data.name || "Κατάστημα",
          category: data.category || "Εστίαση",
          area: data.area || "Αθήνα",
          address: data.address || "",
          image:
            data.image ||
            data.imageUrl ||
            "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=600&q=80",
          lat: Number(data.lat) || 37.9753 + index * 0.004,
          lng: Number(data.lng) || 23.7361 + index * 0.004,
          tableStatus: (data.tableStatus as TableStatus) || "plenty",
          takeawayReady:
            data.takeawayReady !== undefined ? Boolean(data.takeawayReady) : true,
          panicDealActive: Boolean(data.panicDealActive),
          panicDealText: data.panicDealText || "-30% Last-Minute Table (30')",
          panicDealExpiresAt:
            typeof data.panicDealExpiresAt === "number"
              ? data.panicDealExpiresAt
              : null,
          panicDealTables:
            typeof data.panicDealTables === "number" ? data.panicDealTables : 3,
          panicDealTotalTables:
            typeof data.panicDealTotalTables === "number"
              ? data.panicDealTotalTables
              : 3,
          vibeTags: Array.isArray(data.vibeTags) ? data.vibeTags : defaultVibes,
          microZoneType:
            data.microZoneType || (index % 2 === 0 ? "office" : "student"),
          rainAutoDeal: Boolean(data.rainAutoDeal),
          missYouCampaign: Boolean(data.missYouCampaign),
          bountyActive: Boolean(data.bountyActive),
          bountyText: data.bountyText || "-40% + Δωρεάν Ορεκτικό (Bounty 10')",
          bountyExpiresAt:
            typeof data.bountyExpiresAt === "number" ? data.bountyExpiresAt : null,
          bountyTables:
            typeof data.bountyTables === "number" ? data.bountyTables : 1,
          isPublished:
            data.isPublished !== undefined ? Boolean(data.isPublished) : true,
          subscriptionStatus: effectiveSubStatus,
        });
      });
      setVenueList(vArr);
      setLoading(false);
    });

    return () => unsubVenues();
  }, []);

  useEffect(() => {
    const unsubSlots = onSnapshot(collection(db, "slots"), (snap) => {
      const sArr: SlotDeal[] = [];
      snap.forEach((d) => {
        sArr.push({ id: d.id, ...(d.data() as Omit<SlotDeal, "id">) });
      });
      setSlotList(sArr);
    });

    return () => unsubSlots();
  }, []);

  const toggleDarkMode = () => {
    if (isDarkMode) {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("boostout_theme", "light");
      setIsDarkMode(false);
    } else {
      document.documentElement.classList.add("dark");
      localStorage.setItem("boostout_theme", "dark");
      setIsDarkMode(true);
    }
  };

  // #9 AI Mood Concierge Logic (θα αναβαθμιστεί με Gemini API στο Βήμα 3)
  const runAiConcierge = (inputQuery: string) => {
    const text = inputQuery.toLowerCase();
    let detectedArea = "all";
    const detectedVibes: string[] = [];
    let detectedDiscount = 0;
    const notes: string[] = [];

    const availableAreasInDb = venueList
      .map((v) => v.area)
      .filter((a): a is string => Boolean(a));

    const areaKeywords = [
      { key: "παγκράτι", alt: "παγκρατι", name: "Παγκράτι" },
      { key: "κολωνάκι", alt: "κολωνακι", name: "Κολωνάκι" },
      { key: "χαλάνδρι", alt: "χαλανδρι", name: "Χαλάνδρι" },
      { key: "γλυφάδα", alt: "γλυφαδα", name: "Γλυφάδα" },
      { key: "νίκαια", alt: "νικαια", name: "Νίκαια" },
      { key: "πλάκα", alt: "πλακα", name: "Πλάκα" },
    ];

    let requestedAreaName: string | null = null;
    for (const a of areaKeywords) {
      if (text.includes(a.key) || text.includes(a.alt)) {
        requestedAreaName = a.name;
        if (
          availableAreasInDb.some(
            (dbArea) => dbArea.toLowerCase() === a.name.toLowerCase()
          )
        ) {
          detectedArea = a.name;
          notes.push(`περιοχή ${a.name}`);
        }
        break;
      }
    }

    if (
      text.includes("δουλειά") ||
      text.includes("laptop") ||
      text.includes("διάβασμα") ||
      text.includes("ήσυχο") ||
      text.includes("χαλαρό") ||
      text.includes("πρωινό") ||
      text.includes("καφέ")
    ) {
      if (
        venueList.some((v) => (v.vibeTags || []).includes("💻 Χαλαρό για δουλειά"))
      ) {
        detectedVibes.push("💻 Χαλαρό για δουλειά");
      }
      notes.push("ιδανικό για καφέ/πρωινό ή laptop");
    }

    if (text.includes("αγών") || text.includes("μπύρ") || text.includes("μπάλα")) {
      if (venueList.some((v) => (v.vibeTags || []).includes("⚽ Δείχνει αγώνα"))) {
        detectedVibes.push("⚽ Δείχνει αγώνα");
      }
      notes.push("προβολή αγώνα & μπύρες");
    }

    if (
      text.includes("ραντεβού") ||
      text.includes("ζεστ") ||
      text.includes("σόμπ") ||
      text.includes("βροχ")
    ) {
      notes.push("cozy ατμόσφαιρα");
    }

    if (
      text.includes("bounty") ||
      text.includes("ακύρωσ") ||
      text.includes("μεγάλη έκπτωση") ||
      text.includes("προσφορ")
    ) {
      detectedDiscount = 30;
      notes.push("μεγάλες εκπτώσεις (άνω του 30%)");
    }

    setSelectedArea(detectedArea);
    setSelectedVibes(detectedVibes);
    setMinDiscount(detectedDiscount);

    const bestVenueName = venueList[0]?.name || "Boost Out";
    if (requestedAreaName && detectedArea === "all") {
      setAiResponse(
        `✨ Ο AI Μετρ είδε ότι ψάχνεις για «${requestedAreaName}». Επειδή δεν υπάρχει διαθέσιμο τραπέζι εκεί αυτή τη στιγμή, σου βρήκε τις καλύτερες εναλλακτικές (π.χ. στο ${bestVenueName})!`
      );
    } else if (notes.length > 0) {
      setAiResponse(
        `✨ Ο AI Μετρ ρύθμισε αυτόματα την αναζήτηση για: ${notes.join(", ")}. Κορυφαία πρόταση: ${bestVenueName}!`
      );
    } else {
      setAiResponse(
        `✨ Ο AI Μετρ ανέλυσε το αίτημά σου («${inputQuery}») και ξεχώρισε τα καλύτερα τραπέζια αυτή τη στιγμή!`
      );
    }
  };

  const handleAiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim()) return;
    runAiConcierge(aiPrompt);
  };

  const resetAiConcierge = () => {
    setAiPrompt("");
    setAiResponse(null);
    setSelectedArea("all");
    setSelectedVibes([]);
    setMinDiscount(0);
  };

  const fullVenues: VenueWithSlots[] = useMemo(() => {
    const todayIso = getTodayIsoDate();
    const todayGreekDay = getTodayGreekDayName();

    return venueList.map((v) => {
      const matchedSlots = slotList
        .filter(
          (s) =>
            (s.venueId === v.id || s.venueName === v.name) &&
            isSlotActiveToday(s, todayIso, todayGreekDay)
        )
        .map((s) => ({
          ...s,
          availableTables: getSlotRemainingTables(s, todayIso),
        }));

      // #7 Πραγματικό No-Show Bounty Slot (10' με λήξη & απόθεμα από Firestore)
      if (isBountyLive(v, nowMs)) {
        matchedSlots.unshift({
          id: `bounty-${v.id}`,
          venueId: v.id,
          venueName: v.name,
          timeWindow: "Άμεση Άφιξη (No-Show Bounty)",
          discount: "-40%",
          availableTables: v.bountyTables ?? 1,
          totalTables: 1,
          isBounty: true,
          expiresAt: v.bountyExpiresAt ?? undefined,
          bonusPerk: "🎁 + Δωρεάν Ορεκτικό / Κέρασμα",
        });
      }

      // Πραγματικό Flash / Panic Deal Slot (30' με λήξη & απόθεμα από Firestore)
      if (isFlashDealLive(v, nowMs)) {
        matchedSlots.unshift({
          id: `panic-${v.id}`,
          venueId: v.id,
          venueName: v.name,
          timeWindow: "Flash Deal (30')",
          discount: v.panicDealText || "-30% Flash Fill-the-Table",
          availableTables: v.panicDealTables ?? 3,
          totalTables: v.panicDealTotalTables ?? 3,
          isPanicSlot: true,
          expiresAt: v.panicDealExpiresAt ?? undefined,
        });
      }

      // #5 Weather-Triggered Deal Slot
      if (rainModeActive && v.rainAutoDeal) {
        matchedSlots.push({
          id: `rain-${v.id}`,
          venueId: v.id,
          venueName: v.name,
          timeWindow: "Weather Auto-Deal (Τώρα)",
          discount: "-20%",
          availableTables: 3,
          totalTables: 4,
          isRainDeal: true,
          bonusPerk: "🌧️ Rainy Day Deal (Ζεστά Ροφήματα & Σόμπες)",
        });
      }

      // Micro-Zone Pass Slot (από το προφίλ του συνδεδεμένου χρήστη)
      if (verifiedPass && v.microZoneType === verifiedPass.type) {
        matchedSlots.push({
          id: `microzone-${v.id}`,
          venueId: v.id,
          venueName: v.name,
          timeWindow:
            verifiedPass.type === "office" ? "13:00 - 16:00" : "12:00 - 20:00",
          discount:
            verifiedPass.type === "office"
              ? "-35% Office Lunch Break (Fast Take-away / Τραπέζι)"
              : "-40% Αποκλειστικό Φοιτητικό Deal",
          availableTables: 4,
          totalTables: 4,
          microZoneOnly: verifiedPass.type,
        });
      }

      // #6 Miss You Perk
      if (showMissYouBanner && v.missYouCampaign) {
        matchedSlots.forEach((s) => {
          if (!s.bonusPerk) {
            s.bonusPerk = "💌 + 1 Κερασμένο Γλυκό/Καφές (Miss You)";
          } else if (!s.bonusPerk.includes("Miss You")) {
            s.bonusPerk = `${s.bonusPerk} | 💌 Κέρασμα (Miss You)`;
          }
        });
      }

      return {
        ...v,
        slots: matchedSlots,
      };
    });
  }, [
    venueList,
    slotList,
    verifiedPass,
    nowMs,
    rainModeActive,
    showMissYouBanner,
  ]);

  const availableAreas = useMemo(() => {
    const areas = new Set<string>();
    venueList.forEach((v) => {
      if (v.area) areas.add(v.area);
    });
    return Array.from(areas);
  }, [venueList]);

  const extractDiscountNumber = (discountStr: string): number => {
    const match = discountStr.match(/\d+/);
    return match ? parseInt(match[0], 10) : 0;
  };

  const filteredVenues = useMemo(() => {
    return fullVenues
      .map((venue) => {
        const matchedSlots = venue.slots.filter((slot) => {
          if (minDiscount === 0) return true;
          return extractDiscountNumber(slot.discount) >= minDiscount;
        });

        return {
          ...venue,
          slots: matchedSlots,
        };
      })
      .filter((venue) => {
        const matchesSearch =
          venue.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          venue.category.toLowerCase().includes(searchTerm.toLowerCase());

        const matchesArea =
          selectedArea === "all" ||
          venue.area.toLowerCase() === selectedArea.toLowerCase();

        const matchesDiscount = minDiscount === 0 || venue.slots.length > 0;
        const matchesVibes =
          selectedVibes.length === 0 ||
          selectedVibes.every((tag) => venue.vibeTags.includes(tag));

        const matchesPanic = !onlyPanicDeals || isFlashDealLive(venue, nowMs);
        const matchesTakeaway = !onlyTakeaway || venue.takeawayReady;

        return (
          matchesSearch &&
          matchesArea &&
          matchesDiscount &&
          matchesVibes &&
          matchesPanic &&
          matchesTakeaway
        );
      });
  }, [
    fullVenues,
    searchTerm,
    selectedArea,
    minDiscount,
    selectedVibes,
    onlyPanicDeals,
    onlyTakeaway,
    nowMs,
  ]);

  const mapVenuesData = useMemo(() => {
    return filteredVenues.map((v) => {
      let maxDisc = 20;
      v.slots.forEach((s) => {
        const num = extractDiscountNumber(s.discount);
        if (!isNaN(num) && num > maxDisc) maxDisc = num;
      });
      const bestDiscount = `-${maxDisc}%`;

      return {
        name: v.name,
        category: v.category,
        area: v.area,
        address: v.address || v.area,
        lat: v.lat,
        lng: v.lng,
        bestDiscount,
        tableStatus: v.tableStatus,
        takeawayReady: v.takeawayReady,
        panicDealActive: isFlashDealLive(v, nowMs),
        panicDealText: v.panicDealText,
        vibeTags: v.vibeTags,
        microZoneType: v.microZoneType,
      };
    });
  }, [filteredVenues, nowMs]);

  const toggleVibeFilter = (tag: string) => {
    setSelectedVibes((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const clearSquadUrlParam = () => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.delete("squad");
    window.history.replaceState({}, "", url.pathname + url.search);
  };

  const handleSquadLock = async (venue: VenueWithSlots) => {
    if (!currentUser) {
      alert("Συνδέσου πρώτα για να ξεκινήσεις κράτηση παρέας (Squad Hold 15').");
      router.push("/login");
      return;
    }

    setSquadBusy(true);
    try {
      const hostName =
        currentUser.displayName || currentUser.email?.split("@")[0] || "Διοργανωτής";
      const expiresAt = Date.now() + SQUAD_HOLD_DURATION_MS;
      const bestDeal = venue.slots[0]?.discount || "-20%";

      const holdRef = await addDoc(collection(db, "squad_holds"), {
        venueId: venue.id,
        venueSlug: venue.slug,
        venueName: venue.name,
        venueArea: venue.area,
        bestDiscount: bestDeal,
        hostId: currentUser.uid,
        hostName,
        targetSize: 3,
        members: [{ id: currentUser.uid, name: hostName, joinedAt: Date.now() }],
        expiresAt,
        status: "active",
        createdAt: serverTimestamp(),
      });

      setActiveSquadId(holdRef.id);

      const shareUrl = `${window.location.origin}/explore?squad=${holdRef.id}`;
      window.history.replaceState({}, "", `/explore?squad=${holdRef.id}`);

      const shareText = `🍻 Κλείδωσα τραπέζι για 15 λεπτά στο "${venue.name}" (${venue.area}) με ${bestDeal}! Πάτα το link για να μπεις στην παρέα:`;

      if (navigator.share) {
        try {
          await navigator.share({
            title: `Boost Out Παρέα - ${venue.name}`,
            text: shareText,
            url: shareUrl,
          });
        } catch {
          // ignore
        }
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
        alert(
          "⏳ Δημιουργήθηκε Squad Hold 15'! Το ζωντανό link αντιγράφηκε για να το στείλεις στην παρέα."
        );
      }
    } catch (err) {
      console.error("Create squad hold error:", err);
      alert("Σφάλμα δημιουργίας Squad Hold. Έλεγξε τα δικαιώματα Firestore.");
    } finally {
      setSquadBusy(false);
    }
  };

  const handleJoinSquad = async () => {
    if (!activeSquadHold) return;

    let memberId = currentUser?.uid || "";
    let memberName =
      currentUser?.displayName || currentUser?.email?.split("@")[0] || "";

    if (!memberId) {
      const storedGuestId = localStorage.getItem(
        `boostout_squad_member_${activeSquadHold.id}`
      );
      if (storedGuestId) {
        alert("Έχεις ήδη επιβεβαιώσει συμμετοχή σε αυτή την παρέα!");
        return;
      }
      const typed = window.prompt("Γράψε το όνομά σου για να μπεις στην παρέα:");
      if (!typed || typed.trim().length < 2) return;
      memberName = typed.trim();
      memberId = `guest-${Date.now()}`;
      localStorage.setItem(
        `boostout_squad_member_${activeSquadHold.id}`,
        memberId
      );
    }

    if (activeSquadHold.members.some((m) => m.id === memberId)) {
      alert("Είσαι ήδη στη λίστα της παρέας!");
      return;
    }

    setSquadBusy(true);
    try {
      await updateDoc(doc(db, "squad_holds", activeSquadHold.id), {
        members: arrayUnion({
          id: memberId,
          name: memberName,
          joinedAt: Date.now(),
        }),
      });
    } catch (err) {
      console.error("Join squad error:", err);
      alert("Αδυναμία επιβεβαίωσης συμμετοχής.");
    } finally {
      setSquadBusy(false);
    }
  };

  const handleCopySquadLink = async () => {
    if (!activeSquadHold) return;
    const shareUrl = `${window.location.origin}/explore?squad=${activeSquadHold.id}`;
    const shareText = `🍻 Έλα στην παρέα για το "${activeSquadHold.venueName}" (${activeSquadHold.bestDiscount}): ${shareUrl}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Boost Out Παρέα - ${activeSquadHold.venueName}`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
      alert("✓ Το link της παρέας αντιγράφηκε!");
    }
  };

  const handleCancelSquad = async () => {
    if (!activeSquadHold) return;
    const isHost = currentUser?.uid === activeSquadHold.hostId;
    try {
      if (isHost) {
        await updateDoc(doc(db, "squad_holds", activeSquadHold.id), {
          status: "cancelled",
        });
      }
    } catch (err) {
      console.error("Cancel squad error:", err);
    } finally {
      setActiveSquadId(null);
      setActiveSquadHold(null);
      clearSquadUrlParam();
    }
  };

  const handleBookFromSquad = () => {
    if (!activeSquadHold) return;
    const targetVenue = fullVenues.find((v) => v.id === activeSquadHold.venueId);
    if (!targetVenue) {
      alert("Το κατάστημα δεν βρέθηκε στη λίστα.");
      return;
    }
    const firstAvailableSlot = targetVenue.slots.find(
      (s) => s.availableTables > 0 && !(s.isVipOnly && userStreak < 3)
    );
    if (!firstAvailableSlot) {
      alert("Δεν υπάρχει διαθέσιμη χρονοθυρίδα αυτή τη στιγμή στο κατάστημα.");
      return;
    }

    setSelectedVenue(targetVenue);
    setSelectedSlot(firstAvailableSlot);
    setOrderMode("dine-in");
    setPartySize(Math.min(8, Math.max(2, activeSquadHold.members.length)));
  };

  const handleShareCurrentBooking = async () => {
    if (!currentBooking) return;
    const shareText = `🍽️ Έκλεισα τραπέζι στο "${currentBooking.venueName}" μέσω Boost Out!\n📅 Ημερομηνία: ${currentBooking.date}\n⏰ Ώρα: ${currentBooking.timeWindow}\n👥 Άτομα: ${currentBooking.partySize}\n🎁 Έκπτωση: ${currentBooking.discount}\n🎟️ Κωδικός Κράτησης: ${currentBooking.ticketCode}\n\nΡαντεβού εκεί!`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Κράτηση Boost Out - ${currentBooking.venueName}`,
          text: shareText,
        });
      } catch (err) {
        console.log("Share cancelled:", err);
      }
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareText);
      alert("Τα στοιχεία της κράτησης αντιγράφηκαν!");
    }
  };

  const handleBooking = async () => {
    if (!selectedVenue || !selectedSlot) return;

    if (!currentUser) {
      alert("Για να εκδώσετε e-ticket με έκπτωση, πρέπει πρώτα να συνδεθείτε.");
      router.push("/login");
      return;
    }

    if (selectedSlot.availableTables <= 0) {
      alert("Δυστυχώς εξαντλήθηκαν τα τραπέζια!");
      return;
    }

    setIsSubmitting(true);

    // Έλεγχος μηνιαίου πλάνου (3 μήνες δωρεάν / 3 εισιτήρια/μήνα / Unlimited €3)
    try {
      const quota = await checkConsumerTicketQuota(currentUser.uid);
      if (!quota.canBook) {
        alert(
          quota.reason ||
            "Έφτασες το μηνιαίο όριο εισιτηρίων. Αναβάθμισε σε Απεριόριστα (€3/μήνα) από τις Ρυθμίσεις Λογαριασμού!"
        );
        setIsSubmitting(false);
        router.push("/account");
        return;
      }
    } catch (quotaErr) {
      console.warn("Quota check warning:", quotaErr);
    }

    const cleanPrefix = selectedVenue.name.substring(0, 3).toUpperCase();
    const code = `${cleanPrefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    const todayDate = new Date().toLocaleDateString("el-GR");
    const todayIso = getTodayIsoDate();

    try {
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
        setIsSubmitting(false);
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
        setIsSubmitting(false);
        return;
      }
    } catch (checkErr) {
      console.warn("Booking verification check warning:", checkErr);
    }

    const newBooking: Booking = {
      ticketCode: code,
      venueName: selectedVenue.name,
      timeWindow: selectedSlot.timeWindow,
      discount: selectedSlot.discount,
      partySize,
      date: todayDate,
      orderMode,
    };

    try {
      const bookingsCollectionRef = collection(db, "bookings");
      const newBookingRef = doc(bookingsCollectionRef);

      const isFlashSlot = selectedSlot.id.startsWith("panic-");
      const isBountySlot = selectedSlot.id.startsWith("bounty-");
      const isVirtualSlot =
        selectedSlot.id.startsWith("microzone-") ||
        selectedSlot.id.startsWith("rain-");

      if (isFlashSlot || isBountySlot) {
        const venueRef = doc(db, "venues", selectedVenue.id);
        await runTransaction(db, async (transaction) => {
          const vSnap = await transaction.get(venueRef);
          if (!vSnap.exists()) throw new Error("Το κατάστημα δεν βρέθηκε.");
          const vData = vSnap.data();
          const nowCheck = Date.now();

          if (isFlashSlot) {
            const tables = vData.panicDealTables ?? 0;
            const expires = vData.panicDealExpiresAt ?? 0;
            if (
              !vData.panicDealActive ||
              tables <= 0 ||
              (expires && expires <= nowCheck)
            ) {
              throw new Error("Το Flash Deal έληξε ή εξαντλήθηκαν τα τραπέζια!");
            }
            const nextTables = tables - 1;
            transaction.update(venueRef, {
              panicDealTables: nextTables,
              ...(nextTables === 0 ? { panicDealActive: false } : {}),
            });
          } else {
            const tables = vData.bountyTables ?? 0;
            const expires = vData.bountyExpiresAt ?? 0;
            if (
              !vData.bountyActive ||
              tables <= 0 ||
              (expires && expires <= nowCheck)
            ) {
              throw new Error("Το No-Show Bounty έληξε ή κλείστηκε ήδη!");
            }
            const nextTables = tables - 1;
            transaction.update(venueRef, {
              bountyTables: nextTables,
              ...(nextTables === 0 ? { bountyActive: false } : {}),
            });
          }

          transaction.set(newBookingRef, {
            ...newBooking,
            isoDate: todayIso,
            venueId: selectedVenue.id,
            slotId: selectedSlot.id,
            dealType: isFlashSlot ? "flash" : "bounty",
            status: "confirmed",
            customerId: currentUser.uid,
            customerEmail: currentUser.email,
            customerName:
              currentUser.displayName || currentUser.email || "Πελάτης",
            createdAt: serverTimestamp(),
          });
        });
      } else if (isVirtualSlot) {
        await runTransaction(db, async (transaction) => {
          transaction.set(newBookingRef, {
            ...newBooking,
            isoDate: todayIso,
            venueId: selectedVenue.id,
            slotId: selectedSlot.id,
            status: "confirmed",
            customerId: currentUser.uid,
            customerEmail: currentUser.email,
            customerName:
              currentUser.displayName || currentUser.email || "Πελάτης",
            createdAt: serverTimestamp(),
          });
        });
      } else {
        const slotRef = doc(db, "slots", selectedSlot.id);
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
            ...newBooking,
            isoDate: todayIso,
            venueId: selectedVenue.id,
            slotId: selectedSlot.id,
            status: "confirmed",
            customerId: currentUser.uid,
            customerEmail: currentUser.email,
            customerName:
              currentUser.displayName || currentUser.email || "Πελάτης",
            createdAt: serverTimestamp(),
          });
        });
      }

      // Αν η κράτηση έγινε μέσω Squad Hold, το μαρκάρουμε ολοκληρωμένο
      if (activeSquadHold && activeSquadHold.venueId === selectedVenue.id) {
        await updateDoc(doc(db, "squad_holds", activeSquadHold.id), {
          status: "completed",
        }).catch(() => {});
        setActiveSquadId(null);
        setActiveSquadHold(null);
        clearSquadUrlParam();
      }

      setCurrentBooking(newBooking);
      setSelectedSlot(null);
    } catch (error) {
      console.error(error);
      const msg = error instanceof Error ? error.message : "Σφάλμα κράτησης.";
      alert(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface text-text-main p-6 transition-colors duration-200">
      <header className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 pb-6 border-b border-border-theme">
        <div>
          <Link href="/">
            <BoostOutLogo />
          </Link>
          <p className="text-xs text-text-muted">
            Κλείσε τραπέζι ή παραλαβή τις σωστές ώρες, κέρδισε έκπτωση
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleDarkMode}
            className="p-2 rounded-xl bg-card border border-border-theme text-text-main hover:bg-subtle transition cursor-pointer shadow-sm flex items-center justify-center"
            aria-label="Toggle Dark Mode"
            title="Εναλλαγή Dark / Light Mode"
          >
            {isDarkMode ? "🌞" : "🌙"}
          </button>

          {currentUser ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/my-tickets"
                className="text-xs font-semibold px-3 py-2 bg-card hover:bg-subtle text-text-main rounded-xl transition border border-border-theme shadow-sm flex items-center gap-1"
              >
                🎟️ Τα Εισιτήριά μου
              </Link>

              <div className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 bg-brand/10 rounded-xl border border-brand/20">
                <span className="text-[11px] font-bold text-brand-text">
                  VIP Streak:
                </span>
                <div className="flex gap-0.5">
                  {[1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className={`text-xs ${
                        i <= userStreak ? "opacity-100" : "opacity-30 grayscale"
                      }`}
                    >
                      ☕
                    </span>
                  ))}
                </div>
              </div>

              <Link
                href="/account"
                className="text-xs font-semibold px-3 py-2 bg-card hover:bg-subtle text-text-main rounded-xl transition border border-border-theme shadow-sm flex items-center gap-1.5"
                title="Ρυθμίσεις Λογαριασμού & Πάσο"
              >
                <span>👤</span>
                <span>
                  {currentUser.displayName || currentUser.email?.split("@")[0]}
                </span>
                {verifiedPass && (
                  <span className="text-[10px]">
                    {verifiedPass.type === "student" ? "🎓" : "💼"}
                  </span>
                )}
              </Link>

              <button
                onClick={() => signOut(auth)}
                className="text-xs px-2.5 py-2 bg-card hover:bg-subtle text-text-muted hover:text-red-600 rounded-xl transition border border-border-theme shadow-sm cursor-pointer"
              >
                Έξοδος
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="text-xs font-bold px-3.5 py-2 bg-brand hover:bg-brand-hover text-white rounded-xl transition shadow-sm"
            >
              Σύνδεση
            </Link>
          )}

          {isMerchantUser && (
            <Link
              href="/merchant"
              className="text-xs font-bold px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl transition shadow-sm flex items-center gap-1"
            >
              🏪 Το Κατάστημά μου
            </Link>
          )}

          {currentUser?.email &&
            [
              "skampanar@gmail.com",
              "olga_dre@yahoo.gr",
              "tommyanastaso@gmail.com",
            ].includes(currentUser.email.toLowerCase().trim()) && (
              <Link
                href="/admin"
                className="text-xs font-bold px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl transition shadow-sm flex items-center gap-1"
              >
                🛡️ Admin Panel
              </Link>
            )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto py-8 space-y-6">
        {activeSquadHold && activeSquadHold.expiresAt > nowMs && (
          <div className="p-4 bg-gradient-to-r from-brand-light via-card to-card border-2 border-brand rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-md">
            <div className="flex items-start gap-3">
              <span className="text-2xl">🤝</span>
              <div className="space-y-1">
                <div className="text-xs font-black text-brand-text uppercase tracking-wider">
                  Κρατημένο για την παρέα • Λήγει σε{" "}
                  {formatCountdownMs(activeSquadHold.expiresAt - nowMs)}
                </div>
                <p className="text-sm font-bold text-text-main">
                  {activeSquadHold.venueName} ({activeSquadHold.venueArea}) —{" "}
                  <span className="text-emerald-600">
                    {activeSquadHold.members.length} άτομα επιβεβαίωσαν
                  </span>
                </p>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {activeSquadHold.members.map((m) => (
                    <span
                      key={m.id}
                      className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-subtle border border-border-theme text-text-main"
                    >
                      ✓ {m.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(!currentUser ||
                !activeSquadHold.members.some((m) => m.id === currentUser.uid)) && (
                <button
                  type="button"
                  disabled={squadBusy}
                  onClick={handleJoinSquad}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition cursor-pointer shadow-sm disabled:opacity-50"
                >
                  ✋ Είμαι μέσα!
                </button>
              )}

              <button
                type="button"
                onClick={handleCopySquadLink}
                className="px-3 py-2 bg-card hover:bg-subtle text-text-main border border-border-theme font-bold text-xs rounded-xl transition cursor-pointer"
              >
                📲 Link Παρέας
              </button>

              {currentUser?.uid === activeSquadHold.hostId && (
                <button
                  type="button"
                  onClick={handleBookFromSquad}
                  className="px-3.5 py-2 bg-brand hover:bg-brand-hover text-white font-black text-xs rounded-xl transition cursor-pointer shadow-sm"
                >
                  🎟️ Κλείσε για {Math.max(2, activeSquadHold.members.length)} άτομα
                </button>
              )}

              <button
                type="button"
                onClick={handleCancelSquad}
                className="px-2.5 py-2 bg-subtle hover:bg-border-theme text-text-muted text-xs rounded-xl transition cursor-pointer"
                title="Κλείσιμο / Ακύρωση Squad Hold"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {currentBooking && (
          <div className="p-6 bg-card border-2 border-brand rounded-3xl flex flex-col md:flex-row items-center justify-between gap-6 shadow-md">
            <div className="space-y-2">
              <span className="text-xs uppercase tracking-widest px-3 py-1 bg-brand-light text-brand-text rounded-full font-bold border border-brand-border">
                ✓ e-Ticket Έτοιμο & Αποθηκευμένο
              </span>
              <h2 className="text-2xl font-bold text-text-main">
                {currentBooking.venueName}
              </h2>
              <p className="text-text-muted text-sm">
                Ώρα:{" "}
                <span className="font-semibold text-text-main">
                  {currentBooking.timeWindow}
                </span>{" "}
                | Ημερομηνία: {currentBooking.date}
              </p>
              <p className="text-text-muted text-sm">
                Τύπος:{" "}
                <span className="font-semibold text-text-main">
                  {currentBooking.orderMode === "takeaway"
                    ? "🛍️ Παραλαβή Take-away"
                    : `🍽️ Τραπέζι (${currentBooking.partySize} άτομα)`}
                </span>{" "}
                | Προσφορά:{" "}
                <span className="text-brand-text font-bold">
                  {currentBooking.discount}
                </span>
              </p>
              <div className="pt-2">
                <button
                  onClick={handleShareCurrentBooking}
                  className="px-4 py-2 bg-subtle hover:bg-border-theme text-text-main border border-border-theme rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <span>📲</span> Κοινοποίηση στην παρέα
                </button>
              </div>
            </div>

            <div className="bg-subtle border border-border-theme p-4 rounded-2xl flex flex-col items-center">
              <QRCodeSVG
                value={`Boost Out:${currentBooking.ticketCode}|${currentBooking.venueName}|${currentBooking.partySize}P`}
                size={140}
              />
              <span className="text-text-main font-mono font-bold text-sm mt-2">
                {currentBooking.ticketCode}
              </span>
            </div>
          </div>
        )}

        {/* LIVE WEATHER RADAR BAR */}
        {rainModeActive && (
          <section className="bg-sky-50 border-2 border-sky-400 rounded-3xl p-4 shadow-sm flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 animate-pulse">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-sky-500 text-white flex items-center justify-center text-xl shrink-0">
                🌧️
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-widest bg-sky-600 text-white px-2 py-0.5 rounded-md">
                    LIVE WEATHER RADAR
                  </span>
                  <span className="text-xs font-bold text-sky-900">
                    Εντοπίστηκε Βροχόπτωση στην Αθήνα
                  </span>
                </div>
                <p className="text-[11px] text-sky-800 mt-0.5">
                  Ενεργοποιήθηκαν αυτόματα τα <strong>Weather Deals (-20%)</strong> σε επιλεγμένα στεγασμένα καταστήματα!
                </p>
              </div>
            </div>
          </section>
        )}

        {/* AUTO "MISS YOU" CAMPAIGN BANNER */}
        {showMissYouBanner && (
          <section className="p-4 rounded-3xl bg-purple-500/10 border-2 border-purple-400/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="text-2xl">💌</span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-purple-600 text-white px-2 py-0.5 rounded-md">
                    #6 AUTO &ldquo;MISS YOU&rdquo; REWARD
                  </span>
                  <h3 className="text-xs sm:text-sm font-black text-text-main">
                    Μας έλειψες! Έχεις 14 μέρες να επισκεφτείς το αγαπημένο σου στέκι
                  </h3>
                </div>
                <p className="text-xs text-text-muted mt-0.5">
                  Κλείσε τραπέζι σήμερα σε οποιοδήποτε συνεργαζόμενο κατάστημα και{" "}
                  <strong>ο 1ος καφές ή το γλυκό είναι κερασμένα από εμάς!</strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowMissYouBanner(false)}
              className="text-xs font-bold text-text-muted hover:text-text-main px-2 py-1 cursor-pointer self-end sm:self-center"
            >
              ✕
            </button>
          </section>
        )}

        {/* #9 AI MOOD CONCIERGE */}
        <section className="bg-card border-2 border-brand rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest bg-brand text-white px-2.5 py-1 rounded-full">
                ✨ #9 AI MOOD CONCIERGE
              </span>
              <h2 className="text-base sm:text-lg font-black text-text-main mt-1.5">
                Πες στον ψηφιακό Μετρ τι ψάχνεις σήμερα
              </h2>
            </div>
            {aiResponse && (
              <button
                onClick={resetAiConcierge}
                className="text-xs font-bold text-text-muted hover:text-text-main underline cursor-pointer self-start sm:self-auto"
              >
                Καθαρισμός AI φίλτρων
              </button>
            )}
          </div>

          <form onSubmit={handleAiSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="π.χ. Είμαστε 2 άτομα, θέλουμε κάτι χαλαρό για πρωινό ή ραντεβού..."
              className="flex-1 bg-subtle border border-border-theme text-text-main text-xs sm:text-sm rounded-2xl px-4 py-3 focus:outline-none focus:border-brand"
            />
            <button
              type="submit"
              className="px-6 py-3 bg-brand hover:bg-brand-hover text-white font-black text-xs sm:text-sm rounded-2xl transition shadow-sm cursor-pointer shrink-0"
            >
              ✨ Βρες μου Τραπέζι
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {AI_QUICK_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setAiPrompt(item.query);
                  runAiConcierge(item.query);
                }}
                className="text-[11px] font-semibold bg-subtle hover:bg-brand-light hover:text-brand-text text-text-muted border border-border-theme px-3 py-1.5 rounded-xl transition cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>

          {aiResponse && (
            <div className="p-3.5 bg-brand-light border border-brand-border text-brand-text rounded-2xl text-xs font-bold flex items-center justify-between">
              <span>{aiResponse}</span>
            </div>
          )}
        </section>

        {/* Μπάρα Αναζήτησης και Φίλτρων */}
        <section className="bg-card border border-border-theme p-5 rounded-3xl shadow-sm space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">
                Αναζήτηση
              </label>
              <input
                type="text"
                placeholder="Όνομα μαγαζιού ή κουζίνα..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm text-text-main focus:outline-none focus:border-brand placeholder:text-text-muted"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">
                Περιοχή
              </label>
              <select
                value={selectedArea}
                onChange={(e) => setSelectedArea(e.target.value)}
                className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm text-text-main focus:outline-none focus:border-brand cursor-pointer"
              >
                <option value="all">Όλες οι περιοχές</option>
                {availableAreas.map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-1">
                Έκπτωση
              </label>
              <select
                value={minDiscount}
                onChange={(e) => setMinDiscount(Number(e.target.value))}
                className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm text-text-main focus:outline-none focus:border-brand cursor-pointer"
              >
                <option value={0}>Όλες οι εκπτώσεις</option>
                <option value={20}>Τουλάχιστον -20%</option>
                <option value={30}>Τουλάχιστον -30%</option>
                <option value={40}>Τουλάχιστον -40%</option>
                <option value={50}>Happy Hour (-50%)</option>
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-border-theme space-y-2">
            <div className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
              Live Vibe & Διαθεσιμοτητα Τωρα
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setOnlyPanicDeals((prev) => !prev)}
                className={`text-xs px-3 py-1.5 rounded-full font-bold border transition cursor-pointer ${
                  onlyPanicDeals
                    ? "bg-red-600 text-white border-red-600 shadow-sm"
                    : "bg-card text-red-600 border-red-200 hover:border-red-400"
                }`}
              >
                🔥 Flash Τραπέζια (-30% Τώρα)
              </button>

              <button
                onClick={() => setOnlyTakeaway((prev) => !prev)}
                className={`text-xs px-3 py-1.5 rounded-full font-semibold border transition cursor-pointer ${
                  onlyTakeaway
                    ? "bg-emerald-500 text-white border-emerald-500 shadow-sm"
                    : "bg-card text-text-main border-border-theme hover:border-text-muted"
                }`}
              >
                🛍️ Άμεσο Take-away
              </button>

              {VIBE_OPTIONS.map((tag) => {
                const isSelected = selectedVibes.includes(tag);
                return (
                  <button
                    key={tag}
                    onClick={() => toggleVibeFilter(tag)}
                    className={`text-xs px-3 py-1.5 rounded-full font-semibold border transition cursor-pointer ${
                      isSelected
                        ? "bg-brand text-white border-brand shadow-sm"
                        : "bg-card text-text-main border-border-theme hover:border-text-muted"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-between items-center pt-2 border-t border-border-theme text-xs">
            <span className="text-text-muted">
              Βρέθηκαν{" "}
              <strong className="text-brand-text font-bold">
                {filteredVenues.length}
              </strong>{" "}
              καταστήματα
            </span>
            <div className="flex items-center gap-4">
              <button
                onClick={() => setShowMap((prev) => !prev)}
                className="px-3.5 py-1.5 bg-brand-light hover:opacity-90 text-brand-text border border-brand-border rounded-xl font-bold transition flex items-center gap-1 cursor-pointer"
              >
                {showMap ? "📋 Προβολή Λίστας" : "🗺️ Προβολή Χάρτη"}
              </button>
              {(searchTerm ||
                selectedArea !== "all" ||
                minDiscount > 0 ||
                selectedVibes.length > 0 ||
                onlyPanicDeals ||
                onlyTakeaway) && (
                <button
                  onClick={() => {
                    setSearchTerm("");
                    setSelectedArea("all");
                    setMinDiscount(0);
                    setSelectedVibes([]);
                    setOnlyPanicDeals(false);
                    setOnlyTakeaway(false);
                  }}
                  className="text-text-muted hover:text-text-main transition underline cursor-pointer"
                >
                  Καθαρισμός
                </button>
              )}
            </div>
          </div>
        </section>

        {showMap && <VenueMap venues={mapVenuesData} />}

        <h2 className="text-xl font-bold text-text-main">
          Διαθέσιμες Προσφορές Σήμερα
        </h2>

        {loading ? (
          <div className="text-center py-20 text-text-muted text-sm">
            Φόρτωση προσφορών...
          </div>
        ) : filteredVenues.length === 0 ? (
          <div className="bg-card border border-border-theme p-12 rounded-3xl text-center space-y-3 shadow-sm">
            <span className="text-3xl">🍽️</span>
            <h3 className="font-bold text-text-main text-base">
              Δεν βρέθηκαν διαθέσιμες προσφορές
            </h3>
            <p className="text-xs text-text-muted max-w-sm mx-auto">
              Αυτή τη στιγμή δεν υπάρχουν ενεργά happy hour τραπέζια για τα
              κριτήρια που επιλέξατε.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredVenues.map((venue) => {
              const flashLive = isFlashDealLive(venue, nowMs);

              return (
                <div
                  key={venue.id}
                  onClick={() => router.push(`/venue/${venue.slug}`)}
                  className={`bg-card rounded-3xl overflow-hidden border shadow-sm hover:shadow-md transition cursor-pointer hover:border-brand ${
                    flashLive
                      ? "border-red-400 ring-1 ring-red-400"
                      : "border-border-theme"
                  }`}
                >
                  <div className="relative w-full h-48">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={venue.image}
                      alt={venue.name}
                      loading="eager"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />

                    {flashLive && (
                      <div className="absolute top-3 left-3 right-3 bg-red-600/95 backdrop-blur-sm text-white px-3 py-1.5 rounded-xl flex items-center justify-between text-xs font-black shadow-md animate-pulse">
                        <span>🔥 FLASH FILL-THE-TABLE</span>
                        <span>{venue.panicDealText}</span>
                      </div>
                    )}

                    <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-1.5">
                      {venue.tableStatus === "plenty" && (
                        <span className="text-[11px] font-bold bg-card/95 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full shadow-sm backdrop-blur-sm">
                          🟢 Άνετο για Παρέα
                        </span>
                      )}
                      {venue.tableStatus === "few" && (
                        <span className="text-[11px] font-bold bg-card/95 text-amber-700 border border-amber-200 px-2.5 py-1 rounded-full shadow-sm backdrop-blur-sm">
                          🟠 1-3 Τραπέζια
                        </span>
                      )}
                      {venue.tableStatus === "full" && (
                        <span className="text-[11px] font-bold bg-card/95 text-red-700 border border-red-200 px-2.5 py-1 rounded-full shadow-sm backdrop-blur-sm">
                          🔴 Πλήρες Τραπεζιών
                        </span>
                      )}

                      {venue.takeawayReady && (
                        <span className="text-[11px] font-bold bg-card/95 text-text-main border border-border-theme px-2.5 py-1 rounded-full shadow-sm backdrop-blur-sm">
                          🛍️ Take-away Ready
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-6">
                    <div className="flex justify-between items-start mb-1">
                      <span className="hover:text-brand transition">
                        <h3 className="text-lg font-bold text-text-main">
                          {venue.name} →
                        </h3>
                      </span>
                      <span className="text-xs bg-subtle text-text-main px-2.5 py-1 rounded-lg border border-border-theme font-medium">
                        {venue.area}
                      </span>
                    </div>
                    <p className="text-xs text-text-muted mb-3">
                      {venue.category}
                    </p>

                    {venue.vibeTags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-4">
                        {venue.vibeTags.map((tag) => (
                          <span
                            key={tag}
                            className="text-[11px] bg-subtle text-text-main border border-border-theme px-2.5 py-0.5 rounded-lg font-medium"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                          Διαθέσιμες Χρονοθυρίδες
                        </span>

                        {venue.tableStatus !== "full" && (
                          <button
                            type="button"
                            disabled={squadBusy}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSquadLock(venue);
                            }}
                            className="text-[11px] font-bold text-brand-text hover:opacity-80 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            🤝 Κράτα το (15&apos;)
                          </button>
                        )}
                      </div>

                      {venue.slots.length === 0 ? (
                        <p className="text-xs text-text-muted py-3 italic">
                          Δεν υπάρχουν ενεργές χρονοθυρίδες αυτή τη στιγμή.
                        </p>
                      ) : (
                        venue.slots.map((slot) => (
                          <div
                            key={slot.id}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <SlotItem
                              slot={slot}
                              userStreak={userStreak}
                              onSelect={() => {
                                setSelectedVenue(venue);
                                setSelectedSlot(slot);
                                setOrderMode(
                                  venue.tableStatus === "full"
                                    ? "takeaway"
                                    : "dine-in"
                                );
                              }}
                            />
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Pop-up Επιβεβαίωσης Κράτησης */}
      {selectedSlot && selectedVenue && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border-theme p-6 rounded-3xl max-w-sm w-full space-y-4 shadow-2xl">
            <h3 className="font-bold text-lg text-text-main">
              Επιβεβαίωση Κράτησης
            </h3>
            <p className="text-sm text-text-muted">
              {selectedVenue.name} ({selectedSlot.timeWindow})
            </p>
            <div className="text-xs text-brand-text font-bold">
              {selectedSlot.discount} {selectedSlot.bonusPerk}
            </div>

            <div>
              <label className="block text-xs text-text-muted font-medium mb-1">
                Τρόπος Εξυπηρέτησης:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={selectedVenue.tableStatus === "full"}
                  onClick={() => setOrderMode("dine-in")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    orderMode === "dine-in"
                      ? "bg-brand text-white border-brand shadow-sm"
                      : "bg-subtle text-text-main border-border-theme"
                  } disabled:opacity-40`}
                >
                  🍽️ Τραπέζι
                </button>
                <button
                  type="button"
                  disabled={!selectedVenue.takeawayReady}
                  onClick={() => setOrderMode("takeaway")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    orderMode === "takeaway"
                      ? "bg-brand text-white border-brand shadow-sm"
                      : "bg-subtle text-text-main border-border-theme"
                  } disabled:opacity-40`}
                >
                  🛍️ Παραλαβή
                </button>
              </div>
            </div>

            {orderMode === "dine-in" && (
              <div>
                <label className="block text-xs text-text-muted font-medium mb-1">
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
            )}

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
                className="flex-1 py-2.5 bg-brand text-white rounded-xl text-sm font-bold hover:bg-brand-hover transition disabled:opacity-50 cursor-pointer shadow-sm"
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