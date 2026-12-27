"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { onAuthStateChanged, User } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  getDoc,
  getDocs,
  updateDoc,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import {
  FEATURE_GROUPS,
  normalizeConsumerCategory,
} from "@/lib/venueFeatures";

const VenueMap = dynamic(() => import("@/components/VenueMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-56 bg-[#0A0A0C] rounded-2xl border border-[#2A2A2E] flex items-center justify-center text-xs text-[#9B9BA3]">
      Φόρτωση προεπισκόπησης χάρτη...
    </div>
  ),
});

interface VenueItem {
  id: string;
  name: string;
  slug: string;
}

const STANDARD_CATEGORIES = [
  { value: "Καφές", icon: "☕", exploreCat: "Καφές" },
  { value: "Brunch", icon: "🥐", exploreCat: "Brunch" },
  { value: "Ελληνική Ταβέρνα", icon: "🍽️", exploreCat: "Φαγητό" },
  { value: "Εστιατόριο / Bistro", icon: "🍝", exploreCat: "Φαγητό" },
  { value: "Πιτσαρία", icon: "🍕", exploreCat: "Πίτσα" },
  { value: "Sushi / Ασιατική", icon: "🍣", exploreCat: "Φαγητό" },
  { value: "Street Food / Burger", icon: "🍔", exploreCat: "Φαγητό" },
  { value: "Μπαρ / Κοκτέιλ", icon: "🍸", exploreCat: "Ποτό" },
  { value: "Wine Bar", icon: "🍷", exploreCat: "Ποτό" },
  { value: "Ζαχαροπλαστείο", icon: "🍰", exploreCat: "Γλυκό" },
] as const;

const PRESET_AREAS = [
  "Κολωνάκι",
  "Παγκράτι",
  "Κουκάκι",
  "Ψυρρή",
  "Εξάρχεια",
  "Πλάκα",
  "Κυψέλη",
  "Χαλάνδρι",
  "Ιλίσια",
  "Αμπελόκηποι",
  "Γλυφάδα",
  "Νέα Σμύρνη",
  "Πειραιάς",
  "Περιστέρι",
  "Κηφισιά",
  "Μαρούσι",
] as const;

const CUISINE_OPTIONS = [
  "Ελληνική",
  "Μεζέδες",
  "Ιταλική",
  "Ασιατική",
  "Θαλασσινά",
  "Burger",
  "Street food",
  "Vegan",
  "Ψητά",
  "Brunch",
] as const;

const DRINK_OPTIONS = [
  "Specialty Coffee",
  "Κοκτέιλ",
  "Κρασί",
  "Μπίρα",
  "Τσίπουρο & ούζο",
  "Χωρίς αλκοόλ",
] as const;

const COVER_PRESETS = [
  {
    label: "☕ Καφέ",
    url: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=80",
  },
  {
    label: "🍽️ Εστιατόριο",
    url: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80",
  },
  {
    label: "🍕 Πιτσαρία",
    url: "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1200&q=80",
  },
  {
    label: "🍸 Cocktail Bar",
    url: "https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=1200&q=80",
  },
  {
    label: "🥐 Brunch",
    url: "https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=1200&q=80",
  },
  {
    label: "🍣 Sushi",
    url: "https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=1200&q=80",
  },
] as const;

const HOURS_DAYS_PRESETS = [
  "καθημερινά",
  "Δευ–Σάβ",
  "Τρί–Κυρ",
  "Δευ–Παρ",
  "Παρ–Κυρ",
] as const;

const HOUR_STEPS: string[] = [];
for (let h = 6; h < 24; h++) {
  HOUR_STEPS.push(`${String(h).padStart(2, "0")}:00`);
  HOUR_STEPS.push(`${String(h).padStart(2, "0")}:30`);
}
HOUR_STEPS.push("00:00", "00:30", "01:00", "01:30", "02:00", "03:00");

const QUICK_HIGHLIGHTS_BY_CAT: Record<string, string[]> = {
  Καφές: ["Freddo Espresso", "Specialty Blend", "Κέικ ημέρας", "Φρέσκοι χυμοί"],
  Brunch: ["Αυγά Benedict", "Pancakes", "Avocado Toast", "Specialty Coffee"],
  Πίτσα: ["Μαργαρίτα Ναπολιτάνα", "Προσούτο & Ρόκα", "Τρούφα", "Τιραμισού"],
  Ποτό: ["Signature Cocktails", "Ελληνικά Κρασιά", "Craft Μπίρες", "Πλατό τυριών"],
  Γλυκό: ["Προφιτερόλ", "Χειροποίητο Παγωτό", "Μιλφέιγ", "Σοκολατόπιτα"],
  Φαγητό: ["Χειροποίητα ορεκτικά", "Κρεατικά σχάρας", "Φρέσκα ζυμαρικά", "Σαλάτα εποχής"],
};

const DEFAULT_COVER =
  "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80";

function parseStructuredHours(raw: string): {
  mode: "structured" | "custom";
  open: string;
  close: string;
  days: string;
} {
  const match = raw
    .trim()
    .match(/^(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})\s+(.+)$/);
  if (
    match &&
    HOUR_STEPS.includes(match[1]) &&
    HOUR_STEPS.includes(match[2]) &&
    (HOURS_DAYS_PRESETS as readonly string[]).includes(match[3].trim())
  ) {
    return {
      mode: "structured",
      open: match[1],
      close: match[2],
      days: match[3].trim(),
    };
  }
  return {
    mode: "custom",
    open: "09:00",
    close: "23:00",
    days: "καθημερινά",
  };
}

export default function MerchantProfilePage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isAuthorizedMerchant, setIsAuthorizedMerchant] = useState(false);

  const [existingVenues, setExistingVenues] = useState<VenueItem[]>([]);
  const [selectedVenueId, setSelectedVenueId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Structured Form State
  const [formData, setFormData] = useState({
    name: "",
    slug: "",
    category: "Καφές",
    area: "Κολωνάκι",
    address: "",
    phone: "",
    hours: "09:00 - 23:00 καθημερινά",
    description: "",
    image: DEFAULT_COVER,
    lat: 37.9753,
    lng: 23.7361,
    highlights: [] as string[],
    features: [] as string[],
    cuisineTags: [] as string[],
    drinkTags: [] as string[],
    instagram: "",
    website: "",
  });

  // Helper UI states
  const [customAreaMode, setCustomAreaMode] = useState(false);
  const [hoursMode, setHoursMode] = useState<"structured" | "custom">("structured");
  const [openHour, setOpenHour] = useState("09:00");
  const [closeHour, setCloseHour] = useState("23:00");
  const [hoursDays, setHoursDays] = useState<string>("καθημερινά");
  const [newHighlightInput, setNewHighlightInput] = useState("");
  const [showFeaturesSection, setShowFeaturesSection] = useState(false);

  const patchForm = (partial: Partial<typeof formData>) => {
    setFormData((prev) => ({ ...prev, ...partial }));
    setHasUnsavedChanges(true);
    setMessage(null);
  };

  const loadVenueDetails = useCallback(async (venueId: string) => {
    if (!venueId) return;
    setLoading(true);
    setImageBroken(false);
    try {
      const docSnap = await getDoc(doc(db, "venues", venueId));
      if (docSnap.exists()) {
        const data = docSnap.data();
        const loadedArea = data.area || "Κολωνάκι";
        const loadedHours = data.hours || "09:00 - 23:00 καθημερινά";
        const parsedH = parseStructuredHours(loadedHours);

        setCustomAreaMode(
          !(PRESET_AREAS as readonly string[]).includes(loadedArea)
        );
        setHoursMode(parsedH.mode);
        setOpenHour(parsedH.open);
        setCloseHour(parsedH.close);
        setHoursDays(parsedH.days);

        setFormData({
          name: data.name || "",
          slug: data.slug || docSnap.id,
          category: data.category || "Καφές",
          area: loadedArea,
          address: data.address || "",
          phone: data.phone || "",
          hours: loadedHours,
          description: data.description || "",
          image: data.image || DEFAULT_COVER,
          lat: Number(data.lat) || 37.9753,
          lng: Number(data.lng) || 23.7361,
          highlights: Array.isArray(data.highlights) ? data.highlights : [],
          features: Array.isArray(data.features) ? data.features : [],
          cuisineTags: Array.isArray(data.cuisineTags) ? data.cuisineTags : [],
          drinkTags: Array.isArray(data.drinkTags) ? data.drinkTags : [],
          instagram: data.instagram || "",
          website: data.website || "",
        });
        setHasUnsavedChanges(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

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
        let ok = mSnap.exists();

        if (!ok && user.email) {
          const emailSnap = await getDocs(
            query(
              collection(db, "merchants"),
              where("email", "==", user.email.toLowerCase().trim())
            )
          );
          ok = !emailSnap.empty;
        }

        if (!ok) {
          setIsAuthorizedMerchant(false);
          setAuthLoading(false);
          return;
        }

        setCurrentUser(user);
        setIsAuthorizedMerchant(true);
      } catch (err) {
        console.error(err);
        setIsAuthorizedMerchant(false);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, [router]);

  useEffect(() => {
    if (!currentUser) return;

    const unsub = onSnapshot(collection(db, "venues"), (snapshot) => {
      const list: VenueItem[] = [];
      snapshot.forEach((d) => {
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
        });
      });

      setExistingVenues(list);

      if (list.length > 0) {
        setSelectedVenueId((prev) => {
          if (prev && list.some((v) => v.id === prev)) return prev;
          const savedId =
            typeof window !== "undefined"
              ? localStorage.getItem("Boost Out_merchant_venueId")
              : null;
          const targetId = list.find((v) => v.id === savedId)?.id || list[0].id;
          loadVenueDetails(targetId);
          return targetId;
        });
      }
    });

    return () => unsub();
  }, [currentUser, loadVenueDetails]);

  const handleSelectVenue = (venueId: string) => {
    setSelectedVenueId(venueId);
    setMessage(null);
    localStorage.setItem("Boost Out_merchant_venueId", venueId);
    loadVenueDetails(venueId);
  };

  const handleStructuredHoursChange = (
    nextOpen: string,
    nextClose: string,
    nextDays: string
  ) => {
    setOpenHour(nextOpen);
    setCloseHour(nextClose);
    setHoursDays(nextDays);
    patchForm({ hours: `${nextOpen} - ${nextClose} ${nextDays}` });
  };

  const addHighlight = (rawVal?: string) => {
    const clean = (rawVal ?? newHighlightInput).trim();
    if (!clean) return;
    if (formData.highlights.includes(clean)) {
      setNewHighlightInput("");
      return;
    }
    if (formData.highlights.length >= 12) {
      alert("Μπορείς να προσθέσεις έως 12 δημοφιλή πιάτα/επιλογές.");
      return;
    }
    patchForm({ highlights: [...formData.highlights, clean] });
    setNewHighlightInput("");
  };

  const removeHighlight = (item: string) => {
    patchForm({
      highlights: formData.highlights.filter((h) => h !== item),
    });
  };

  const toggleTag = (
    field: "features" | "cuisineTags" | "drinkTags",
    value: string
  ) => {
    const list = formData[field];
    const next = list.includes(value)
      ? list.filter((i) => i !== value)
      : [...list, value];
    patchForm({ [field]: next });
  };

  const handleGeocodeAddress = async () => {
    if (!formData.address.trim()) {
      alert("Συμπλήρωσε πρώτα τη διεύθυνση του καταστήματος.");
      return;
    }

    const queryStr = `${formData.address}, ${formData.area || "Αθήνα"}, Greece`.trim();
    setGeocoding(true);

    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          queryStr
        )}`
      );
      const data = await res.json();
      if (data && data.length > 0) {
        const newLat = Number(parseFloat(data[0].lat).toFixed(5));
        const newLng = Number(parseFloat(data[0].lon).toFixed(5));
        patchForm({ lat: newLat, lng: newLng });
        setMessage({
          type: "success",
          text: `📍 Εντοπίστηκε η τοποθεσία στον χάρτη (${newLat}, ${newLng}). Πάτα «Αποθήκευση» για να κλειδώσει.`,
        });
      } else {
        alert(
          "Δεν βρέθηκαν ακριβείς συντεταγμένες. Δοκίμασε να γράψεις μόνο Οδό, Αριθμό και Περιοχή (π.χ. Σκουφά 52)."
        );
      }
    } catch (err) {
      console.error(err);
      alert("Σφάλμα επικοινωνίας κατά την αναζήτηση της διεύθυνσης.");
    } finally {
      setGeocoding(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !selectedVenueId) return;

    setSaving(true);
    setMessage(null);

    const latNum = parseFloat(String(formData.lat)) || 37.9753;
    const lngNum = parseFloat(String(formData.lng)) || 23.7361;

    try {
      await updateDoc(doc(db, "venues", selectedVenueId), {
        name: formData.name.trim(),
        category: formData.category.trim(),
        area: formData.area.trim(),
        address: formData.address.trim(),
        phone: formData.phone.trim(),
        hours: formData.hours.trim(),
        description: formData.description.trim(),
        image: formData.image.trim() || DEFAULT_COVER,
        lat: latNum,
        lng: lngNum,
        highlights: formData.highlights,
        features: formData.features,
        cuisineTags: formData.cuisineTags,
        drinkTags: formData.drinkTags,
        instagram: formData.instagram.trim(),
        website: formData.website.trim(),
        updatedAt: serverTimestamp(),
      });

      setHasUnsavedChanges(false);
      setMessage({
        type: "success",
        text: "✓ Το προφίλ του καταστήματος ενημερώθηκε και είναι live στους πελάτες!",
      });
    } catch (err) {
      console.error(err);
      setMessage({
        type: "error",
        text: "Παρουσιάστηκε σφάλμα κατά την αποθήκευση. Δοκίμασε ξανά.",
      });
    } finally {
      setSaving(false);
    }
  };

  // Υπολογισμός πληρότητας προφίλ (%)
  const profileScore = useMemo(() => {
    const checks = [
      { ok: formData.name.trim().length >= 2, label: "Όνομα" },
      { ok: formData.image.trim().length > 10 && !imageBroken, label: "Φωτογραφία" },
      { ok: formData.address.trim().length >= 4 && formData.phone.trim().length >= 8, label: "Διεύθυνση & Τηλέφωνο" },
      { ok: formData.description.trim().length >= 25, label: "Περιγραφή" },
      { ok: formData.highlights.length >= 2, label: "Δημοφιλή πιάτα" },
      { ok: formData.features.length >= 2, label: "Χαρακτηριστικά" },
    ];
    const passed = checks.filter((c) => c.ok).length;
    const missing = checks.filter((c) => !c.ok).map((c) => c.label);
    return {
      percent: Math.round((passed / checks.length) * 100),
      missing,
    };
  }, [formData, imageBroken]);

  const normalizedExploreCat = useMemo(
    () => normalizeConsumerCategory(formData.category),
    [formData.category]
  );

  const quickHighlightSuggestions = useMemo(
    () =>
      QUICK_HIGHLIGHTS_BY_CAT[normalizedExploreCat] ||
      QUICK_HIGHLIGHTS_BY_CAT["Φαγητό"],
    [normalizedExploreCat]
  );

  const previewMapVenues = useMemo(
    () => [
      {
        name: formData.name || "Το Κατάστημά σου",
        category: formData.category || "Εστίαση",
        area: formData.area || "Αθήνα",
        address: formData.address || formData.area,
        lat: Number(formData.lat) || 37.9753,
        lng: Number(formData.lng) || 23.7361,
        bestDiscount: "-30%",
      },
    ],
    [
      formData.name,
      formData.category,
      formData.area,
      formData.address,
      formData.lat,
      formData.lng,
    ]
  );

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0A0A0C] text-[#9B9BA3] flex items-center justify-center text-sm">
        Έλεγχος διαπιστευτηρίων...
      </div>
    );
  }

  if (!isAuthorizedMerchant) {
    return (
      <div className="min-h-screen bg-[#0A0A0C] text-white flex flex-col items-center justify-center p-6 space-y-4">
        <div className="w-16 h-16 bg-red-500/15 border border-red-500/40 text-red-400 rounded-3xl flex items-center justify-center text-2xl">
          🚫
        </div>
        <h1 className="text-xl font-black">Μη Εξουσιοδοτημένη Πρόσβαση</h1>
        <Link
          href="/login?role=merchant"
          className="px-4 py-2.5 bg-[#FF6D00] text-black rounded-xl text-xs font-extrabold"
        >
          Σύνδεση Συνεργάτη →
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-white antialiased pb-24">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-[#0A0A0C]/90 backdrop-blur-md border-b border-[#2A2A2E]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/merchant"
              className="px-3 py-2 rounded-xl bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] text-xs font-bold transition shrink-0"
            >
              ← Πίσω
            </Link>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#FF6D00]">
                Boost Out · Merchant Studio
              </div>
              <h1 className="text-sm sm:text-base font-black truncate">
                Προφίλ Καταστήματος
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {formData.slug && (
              <Link
                href={`/venue/${formData.slug}`}
                target="_blank"
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] text-xs font-bold transition"
              >
                👁️ Live Σελίδα ↗
              </Link>
            )}
            <button
              type="submit"
              form="merchant-profile-form"
              disabled={saving || loading}
              className="px-4 py-2 rounded-xl bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-xs transition cursor-pointer disabled:opacity-50"
            >
              {saving
                ? "Αποθήκευση..."
                : hasUnsavedChanges
                ? "Αποθήκευση ●"
                : "Αποθήκευση"}
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Multi-Venue Switcher (αν έχει >1 κατάστημα) */}
        {existingVenues.length > 1 && (
          <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#9B9BA3]">
              Επεξεργασία καταστήματος:
            </span>
            <select
              value={selectedVenueId}
              onChange={(e) => handleSelectVenue(e.target.value)}
              className="bg-[#0A0A0C] border border-[#FF6D00] rounded-xl px-3.5 py-2 text-sm text-white font-bold cursor-pointer"
            >
              {existingVenues.map((v) => (
                <option key={v.id} value={v.id}>
                  📍 {v.name} (/{v.slug})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Πληρότητα Προφίλ */}
        <div className="bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-white">
              Πληρότητα Προφίλ:{" "}
              <span className="text-[#FF6D00]">{profileScore.percent}%</span>
            </span>
            <span className="text-[#9B9BA3] truncate">
              {profileScore.missing.length === 0
                ? "✓ Το προφίλ σου είναι πλήρες!"
                : `Προτείνεται: ${profileScore.missing.slice(0, 3).join(", ")}`}
            </span>
          </div>
          <div className="w-full h-2 bg-[#0A0A0C] rounded-full overflow-hidden border border-[#2A2A2E]">
            <div
              className="h-full bg-gradient-to-r from-[#FF6D00] to-[#FF9E40] transition-all duration-300"
              style={{ width: `${profileScore.percent}%` }}
            />
          </div>
        </div>

        {/* Status Message */}
        {message && (
          <div
            className={`p-3.5 rounded-2xl text-xs font-bold border flex items-center justify-between gap-2 ${
              message.type === "success"
                ? "bg-[#4caf50]/15 border-[#4caf50]/40 text-[#4caf50]"
                : "bg-red-500/10 border-red-500/40 text-red-400"
            }`}
          >
            <span>{message.text}</span>
            <button
              type="button"
              onClick={() => setMessage(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {loading ? (
          <div className="text-center py-20 text-[#9B9BA3] text-sm">
            Φόρτωση στοιχείων καταστήματος...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* ΑΡΙΣΤΕΡΗ ΣΤΗΛΗ: ΔΟΜΗΜΕΝΗ ΦΟΡΜΑ (7 cols) */}
            <form
              id="merchant-profile-form"
              onSubmit={handleSubmit}
              className="lg:col-span-7 space-y-6"
            >
              {/* 1. ΦΩΤΟΓΡΑΦΙΑ ΕΞΩΦΥΛΛΟΥ */}
              <section className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-5 sm:p-6 space-y-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#FF6D00]">
                    1. Εικόνα Εξωφύλλου
                  </span>
                  <h2 className="text-base font-extrabold mt-0.5">
                    Κεντρική Φωτογραφία Καταστήματος
                  </h2>
                  <p className="text-xs text-[#9B9BA3] mt-0.5">
                    Εμφανίζεται στις κάρτες του /explore και στο εξώφυλλο της
                    σελίδας σου.
                  </p>
                </div>

                {/* Live Cover Preview */}
                <div className="relative w-full h-48 rounded-2xl overflow-hidden bg-[#0A0A0C] border border-[#2A2A2E]">
                  {!imageBroken && formData.image ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={formData.image}
                      alt={formData.name || "Προεπισκόπηση"}
                      onError={() => setImageBroken(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-xs text-[#9B9BA3] gap-1">
                      <span className="text-2xl">🖼️</span>
                      <span>Η διεύθυνση εικόνας δεν φορτώνει. Επίλεξε παρακάτω ή βάλε νέο link.</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent pointer-events-none" />
                  <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-extrabold uppercase bg-[#FF6D00] text-black px-2 py-0.5 rounded-full">
                        {formData.category}
                      </span>
                      <div className="text-sm font-black text-white mt-1">
                        {formData.name || "Όνομα Καταστήματος"}
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[#9B9BA3] mb-1.5">
                    URL Φωτογραφίας *
                  </label>
                  <input
                    required
                    type="url"
                    value={formData.image}
                    onChange={(e) => {
                      setImageBroken(false);
                      patchForm({ image: e.target.value });
                    }}
                    placeholder="https://..."
                    className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-[#9B9BA3]">
                    Ή διάλεξε έτοιμη επαγγελματική φωτογραφία:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {COVER_PRESETS.map((preset) => {
                      const active = formData.image === preset.url;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setImageBroken(false);
                            patchForm({ image: preset.url });
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            active
                              ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                              : "bg-[#0A0A0C] border-[#2A2A2E] text-white hover:border-[#FF6D00]"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* 2. ΤΑΥΤΟΤΗΤΑ, ΚΑΤΗΓΟΡΙΑ & ΠΕΡΙΟΧΗ */}
              <section className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-5 sm:p-6 space-y-5">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#FF6D00]">
                    2. Ταυτότητα &amp; Κατάταξη
                  </span>
                  <h2 className="text-base font-extrabold mt-0.5">
                    Στοιχεία που συνδέονται με την αναζήτηση πελατών
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-[#9B9BA3] mb-1.5">
                      Όνομα Καταστήματος *
                    </label>
                    <input
                      required
                      type="text"
                      value={formData.name}
                      onChange={(e) => patchForm({ name: e.target.value })}
                      className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[#9B9BA3] mb-1.5">
                      Δημόσιο Link (Slug)
                    </label>
                    <div className="w-full bg-[#0A0A0C]/60 border border-[#2A2A2E] rounded-[14px] px-3.5 py-2.5 text-xs text-[#9B9BA3] font-mono truncate">
                      /venue/{formData.slug}
                    </div>
                  </div>
                </div>

                {/* Στάνταρ Κατηγορία */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs text-[#9B9BA3] font-semibold">
                      Κύρια Κατηγορία *
                    </label>
                    <span className="text-[11px] text-[#FF6D00] font-bold">
                      Εμφανίζεται στο tab: {normalizedExploreCat}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {STANDARD_CATEGORIES.map((cat) => {
                      const on = formData.category === cat.value;
                      return (
                        <button
                          key={cat.value}
                          type="button"
                          onClick={() => patchForm({ category: cat.value })}
                          className={`px-3.5 py-2 rounded-[14px] text-xs font-bold border transition cursor-pointer ${
                            on
                              ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                              : "bg-[#0A0A0C] border-[#2A2A2E] text-white hover:border-[#FF6D00]"
                          }`}
                        >
                          {cat.icon} {cat.value}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Στάνταρ Περιοχή + Άλλη περιοχή */}
                <div className="space-y-2">
                  <label className="block text-xs text-[#9B9BA3] font-semibold">
                    Περιοχή *
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_AREAS.map((area) => {
                      const on = !customAreaMode && formData.area === area;
                      return (
                        <button
                          key={area}
                          type="button"
                          onClick={() => {
                            setCustomAreaMode(false);
                            patchForm({ area });
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                            on
                              ? "bg-[#FF6D00] border-[#FF6D00] text-black font-bold"
                              : "bg-[#0A0A0C] border-[#2A2A2E] text-white hover:border-[#FF6D00]"
                          }`}
                        >
                          {area}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setCustomAreaMode(true)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        customAreaMode
                          ? "border-[#FF6D00] text-[#FF6D00] bg-[#FF6D00]/10"
                          : "bg-[#0A0A0C] border-[#2A2A2E] text-[#9B9BA3] hover:text-white"
                      }`}
                    >
                      + Άλλη περιοχή
                    </button>
                  </div>

                  {customAreaMode && (
                    <input
                      required
                      type="text"
                      value={formData.area}
                      onChange={(e) => patchForm({ area: e.target.value })}
                      placeholder="Γράψε την περιοχή (π.χ. Νέα Φιλαδέλφεια, Θεσσαλονίκη)"
                      className="w-full mt-2 bg-[#0A0A0C] border border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                    />
                  )}
                </div>

                {/* Ετικέτες Κουζίνας & Ποτού */}
                <div className="grid grid-cols-1 gap-4 pt-3 border-t border-[#2A2A2E]">
                  <div className="space-y-2">
                    <label className="block text-xs text-[#9B9BA3] font-semibold">
                      Κουζίνα (προαιρετικά)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {CUISINE_OPTIONS.map((tag) => {
                        const on = formData.cuisineTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag("cuisineTags", tag)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                              on
                                ? "border-[#FF6D00] text-[#FF6D00] bg-[#FF6D00]/10"
                                : "bg-[#0A0A0C] border-[#2A2A2E] text-[#D4D4D8] hover:border-[#FF6D00]/60"
                            }`}
                          >
                            {on ? "✓ " : ""}
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs text-[#9B9BA3] font-semibold">
                      Ποτό &amp; Καφές (προαιρετικά)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {DRINK_OPTIONS.map((tag) => {
                        const on = formData.drinkTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag("drinkTags", tag)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                              on
                                ? "border-[#FF6D00] text-[#FF6D00] bg-[#FF6D00]/10"
                                : "bg-[#0A0A0C] border-[#2A2A2E] text-[#D4D4D8] hover:border-[#FF6D00]/60"
                            }`}
                          >
                            {on ? "✓ " : ""}
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>

              {/* 3. ΠΕΡΙΓΡΑΦΗ & ΔΗΜΟΦΙΛΗ ΠΙΑΤΑ */}
              <section className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-5 sm:p-6 space-y-5">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#FF6D00]">
                    3. Περιγραφή &amp; Μενού
                  </span>
                  <h2 className="text-base font-extrabold mt-0.5">
                    Τι ξεχωρίζει στον χώρο σου
                  </h2>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs text-[#9B9BA3]">
                      Σύντομη Περιγραφή
                    </label>
                    <span className="text-[11px] text-[#9B9BA3]">
                      {formData.description.length}/400
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={formData.description}
                    onChange={(e) => patchForm({ description: e.target.value })}
                    placeholder="Περίγραψε με 2-3 προτάσεις την ατμόσφαιρα, τη μουσική και τις γεύσεις του καταστήματος..."
                    className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                {/* Interactive Highlights Builder */}
                <div className="space-y-2.5">
                  <label className="block text-xs text-[#9B9BA3] font-semibold">
                    Δημοφιλή Πιάτα / Επιλογές ({formData.highlights.length}/12)
                  </label>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newHighlightInput}
                      onChange={(e) => setNewHighlightInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addHighlight();
                        }
                      }}
                      placeholder="π.χ. Burger Τρούφας, Negroni, Freddo Espresso..."
                      className="flex-1 bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2 text-sm text-white"
                    />
                    <button
                      type="button"
                      onClick={() => addHighlight()}
                      className="px-4 py-2 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-xs cursor-pointer shrink-0"
                    >
                      + Προσθήκη
                    </button>
                  </div>

                  {/* Επιλεγμένα πιάτα */}
                  {formData.highlights.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {formData.highlights.map((item) => (
                        <span
                          key={item}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0A0A0C] border border-[#FF6D00]/50 text-xs font-semibold text-white"
                        >
                          🍴 {item}
                          <button
                            type="button"
                            onClick={() => removeHighlight(item)}
                            className="text-[#9B9BA3] hover:text-red-400 cursor-pointer ml-0.5"
                            aria-label={`Αφαίρεση ${item}`}
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Γρήγορες προτάσεις */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] text-[#9B9BA3]">Προτάσεις:</span>
                    {quickHighlightSuggestions
                      .filter((s) => !formData.highlights.includes(s))
                      .map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => addHighlight(sug)}
                          className="px-2.5 py-1 rounded-lg bg-[#0A0A0C] border border-[#2A2A2E] hover:border-[#FF6D00] text-[11px] text-[#9B9BA3] hover:text-white transition cursor-pointer"
                        >
                          + {sug}
                        </button>
                      ))}
                  </div>
                </div>
              </section>

              {/* 4. ΩΡΑΡΙΟ & ΕΠΙΚΟΙΝΩΝΙΑ */}
              <section className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-5 sm:p-6 space-y-5">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#FF6D00]">
                    4. Ωράριο &amp; Επικοινωνία
                  </span>
                  <h2 className="text-base font-extrabold mt-0.5">
                    Πότε είστε ανοιχτά &amp; πώς σας βρίσκουν
                  </h2>
                </div>

                {/* Δομημένο Ωράριο */}
                <div className="space-y-3 bg-[#0A0A0C] border border-[#2A2A2E] rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-white">
                      ⏰ Ωράριο Λειτουργίας *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (hoursMode === "structured") {
                          setHoursMode("custom");
                        } else {
                          setHoursMode("structured");
                          handleStructuredHoursChange(
                            openHour,
                            closeHour,
                            hoursDays
                          );
                        }
                      }}
                      className="text-[11px] font-bold text-[#FF6D00] hover:underline cursor-pointer"
                    >
                      {hoursMode === "structured"
                        ? "Σπαστό / ελεύθερο ωράριο"
                        : "Επιστροφή σε στάνταρ επιλογές"}
                    </button>
                  </div>

                  {hoursMode === "structured" ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-1.5">
                        {HOURS_DAYS_PRESETS.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() =>
                              handleStructuredHoursChange(openHour, closeHour, d)
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              hoursDays === d
                                ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                                : "bg-[#18181B] border-[#2A2A2E] text-white"
                            }`}
                          >
                            {d}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-[#9B9BA3] mb-1">
                            Άνοιγμα
                          </label>
                          <select
                            value={openHour}
                            onChange={(e) =>
                              handleStructuredHoursChange(
                                e.target.value,
                                closeHour,
                                hoursDays
                              )
                            }
                            className="w-full bg-[#18181B] border border-[#2A2A2E] rounded-xl px-3 py-2 text-sm text-white"
                          >
                            {HOUR_STEPS.map((h) => (
                              <option key={`o-${h}`} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-[#9B9BA3] mb-1">
                            Κλείσιμο
                          </label>
                          <select
                            value={closeHour}
                            onChange={(e) =>
                              handleStructuredHoursChange(
                                openHour,
                                e.target.value,
                                hoursDays
                              )
                            }
                            className="w-full bg-[#18181B] border border-[#2A2A2E] rounded-xl px-3 py-2 text-sm text-white"
                          >
                            {HOUR_STEPS.map((h) => (
                              <option key={`c-${h}`} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <input
                      required
                      type="text"
                      value={formData.hours}
                      onChange={(e) => patchForm({ hours: e.target.value })}
                      placeholder="π.χ. Δευ–Παρ 08:00-18:00, Σάβ 09:00-16:00"
                      className="w-full bg-[#18181B] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-xl px-3.5 py-2.5 text-sm text-white"
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-[#9B9BA3] mb-1.5">
                      Τηλέφωνο Επικοινωνίας *
                    </label>
                    <input
                      required
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => patchForm({ phone: e.target.value })}
                      placeholder="210 XXXXXXX"
                      className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[#9B9BA3] mb-1.5">
                      Instagram (προαιρετικό)
                    </label>
                    <input
                      type="text"
                      value={formData.instagram}
                      onChange={(e) => patchForm({ instagram: e.target.value })}
                      placeholder="@to_katastima_mou"
                      className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>
                </div>
              </section>

              {/* 5. ΤΟΠΟΘΕΣΙΑ & ΧΑΡΤΗΣ */}
              <section className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-5 sm:p-6 space-y-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#FF6D00]">
                    5. Τοποθεσία στον Χάρτη
                  </span>
                  <h2 className="text-base font-extrabold mt-0.5">
                    Διεύθυνση &amp; Ακριβής Πινέζα
                  </h2>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    required
                    type="text"
                    value={formData.address}
                    onChange={(e) => patchForm({ address: e.target.value })}
                    placeholder="Οδός, αριθμός (π.χ. Σκουφά 52)"
                    className="flex-1 bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                  />
                  <button
                    type="button"
                    onClick={handleGeocodeAddress}
                    disabled={geocoding}
                    className="px-4 py-2.5 bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-xs rounded-[14px] transition cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {geocoding ? "Εντοπισμός..." : "📍 Εντοπισμός στον Χάρτη"}
                  </button>
                </div>

                {/* Live Mini-Map */}
                <div className="rounded-2xl overflow-hidden border border-[#2A2A2E]">
                  <VenueMap venues={previewMapVenues} />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#9B9BA3] mb-1">
                      Πλάτος (Lat)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={formData.lat}
                      onChange={(e) =>
                        patchForm({ lat: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full bg-[#0A0A0C] border border-[#2A2A2E] rounded-xl px-3 py-2 text-xs text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9B9BA3] mb-1">
                      Μήκος (Lng)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={formData.lng}
                      onChange={(e) =>
                        patchForm({ lng: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full bg-[#0A0A0C] border border-[#2A2A2E] rounded-xl px-3 py-2 text-xs text-white font-mono"
                    />
                  </div>
                </div>
              </section>

              {/* 6. ΤΑ 17 ΧΑΡΑΚΤΗΡΙΣΤΙΚΑ (Συγχρονισμένα με /merchant & /explore) */}
              <section className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-5 sm:p-6 space-y-4">
                <button
                  type="button"
                  onClick={() => setShowFeaturesSection((prev) => !prev)}
                  className="w-full flex items-center justify-between text-left cursor-pointer"
                >
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#FF6D00]">
                      6. Χαρακτηριστικά &amp; Παροχές
                    </span>
                    <h2 className="text-base font-extrabold mt-0.5">
                      Επιλεγμένα χαρακτηριστικά ({formData.features.length}/17)
                    </h2>
                  </div>
                  <span className="px-3 py-1.5 rounded-xl bg-[#0A0A0C] border border-[#2A2A2E] text-xs font-bold">
                    {showFeaturesSection ? "Απόκρυψη ▲" : "Επεξεργασία ▼"}
                  </span>
                </button>

                {showFeaturesSection && (
                  <div className="space-y-4 pt-2 border-t border-[#2A2A2E]">
                    {FEATURE_GROUPS.map((group) => (
                      <div key={group.title} className="space-y-2">
                        <div className="text-[11px] uppercase tracking-[0.08em] text-[#9B9BA3] font-semibold">
                          {group.title}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {group.items.map((feat) => {
                            const on = formData.features.includes(feat);
                            return (
                              <button
                                key={feat}
                                type="button"
                                onClick={() => toggleTag("features", feat)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                  on
                                    ? "bg-[#FF6D00] border-[#FF6D00] text-black"
                                    : "bg-[#0A0A0C] border-[#2A2A2E] text-white"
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
                )}
              </section>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-4 bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold rounded-2xl text-sm transition disabled:opacity-50 cursor-pointer"
              >
                {saving
                  ? "Αποθήκευση αλλαγών..."
                  : "✓ Αποθήκευση Προφίλ Καταστήματος"}
              </button>
            </form>

            {/* ΔΕΞΙΑ ΣΤΗΛΗ: STICKY ΖΩΝΤΑΝΗ ΠΡΟΕΠΙΣΚΟΠΗΣΗ ΠΕΛΑΤΗ (5 cols) */}
            <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
              <div className="bg-[#18181B] border border-[#FF6D00]/50 rounded-3xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#FF6D00]">
                      Ζωντανή Προεπισκόπηση
                    </span>
                    <h3 className="text-sm font-extrabold text-white">
                      Έτσι φαίνεσαι στους πελάτες
                    </h3>
                  </div>
                  {formData.slug && (
                    <Link
                      href={`/venue/${formData.slug}`}
                      target="_blank"
                      className="text-xs font-bold text-[#FF6D00] hover:underline"
                    >
                      Άνοιγμα ↗
                    </Link>
                  )}
                </div>

                {/* Preview 1: Κάρτα Carousel στο /explore */}
                <div className="bg-[#0A0A0C] border border-[#2A2A2E] rounded-2xl p-3 space-y-2">
                  <div className="text-[10px] uppercase tracking-wider text-[#9B9BA3] font-semibold">
                    Προβολή Κάρτας (Αρχική)
                  </div>
                  <div className="w-[185px] mx-auto bg-[#18181B] border border-[#2A2A2E] rounded-2xl p-2 relative">
                    <span className="absolute top-3.5 left-3.5 bg-[#FF6D00] text-black font-extrabold rounded-full px-2.5 py-0.5 text-xs">
                      -30%
                    </span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageBroken ? DEFAULT_COVER : formData.image}
                      alt={formData.name || "Preview"}
                      className="w-full h-[105px] object-cover rounded-xl mb-2"
                    />
                    <b className="text-[13px] text-white block truncate">
                      {formData.name || "Όνομα Καταστήματος"}
                    </b>
                    <small className="text-[11px] text-[#9B9BA3] block truncate">
                      {formData.area || "Περιοχή"} · {normalizedExploreCat}
                    </small>
                    <small className="text-[11px] text-[#FF6D00] font-semibold block mt-0.5">
                      ⏰ 18:00 – 20:00
                    </small>
                    {formData.features.length > 0 && (
                      <small className="text-[10px] text-[#9B9BA3] block truncate mt-0.5">
                        {formData.features.slice(0, 2).join(" · ")}
                      </small>
                    )}
                    <div className="mt-2 w-full py-1.5 rounded-xl bg-[#FF6D00] text-black font-extrabold text-xs text-center">
                      Κράτηση
                    </div>
                  </div>
                </div>

                {/* Preview 2: Σύνοψη Σελίδας Καταστήματος */}
                <div className="bg-[#0A0A0C] border border-[#2A2A2E] rounded-2xl p-4 space-y-2.5 text-xs">
                  <div className="text-[10px] uppercase tracking-wider text-[#9B9BA3] font-semibold">
                    Σύνοψη Σελίδας Καταστήματος
                  </div>
                  <div className="font-bold text-sm text-white">
                    {formData.name || "Όνομα Καταστήματος"}
                  </div>
                  <p className="text-[#9B9BA3] leading-relaxed line-clamp-3">
                    {formData.description ||
                      "Πρόσθεσε μια σύντομη περιγραφή για να προσελκύσεις περισσότερες κρατήσεις."}
                  </p>
                  <div className="space-y-1 text-[11px] text-[#D4D4D8] pt-1 border-t border-[#2A2A2E]">
                    <div>📍 {formData.address || "Διεύθυνση"} · {formData.area}</div>
                    <div>⏰ {formData.hours || "Ωράριο"}</div>
                    <div>📞 {formData.phone || "Τηλέφωνο"}</div>
                  </div>
                  {formData.highlights.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {formData.highlights.slice(0, 4).map((h) => (
                        <span
                          key={h}
                          className="px-2 py-0.5 rounded-md bg-[#18181B] border border-[#2A2A2E] text-[10px]"
                        >
                          🍴 {h}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}