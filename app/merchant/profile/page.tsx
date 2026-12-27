"use client";

import { useState, useEffect, useCallback } from "react";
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

interface VenueItem {
  id: string;
  name: string;
  slug: string;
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
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    slug: "",
    category: "",
    area: "",
    address: "",
    phone: "",
    hours: "13:00 - 00:30 καθημερινά",
    description: "",
    image:
      "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80",
    lat: 37.9753,
    lng: 23.7361,
    highlights: "",
  });

  const loadVenueDetails = useCallback(async (venueId: string) => {
    if (!venueId) return;
    setLoading(true);
    try {
      const docSnap = await getDoc(doc(db, "venues", venueId));
      if (docSnap.exists()) {
        const data = docSnap.data();
        setFormData({
          name: data.name || "",
          slug: data.slug || docSnap.id,
          category: data.category || "",
          area: data.area || "",
          address: data.address || "",
          phone: data.phone || "",
          hours: data.hours || "13:00 - 00:30 καθημερινά",
          description: data.description || "",
          image:
            data.image ||
            "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80",
          lat: data.lat ?? 37.9753,
          lng: data.lng ?? 23.7361,
          highlights: (data.highlights || []).join(", "),
        });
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
    loadVenueDetails(venueId);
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
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          queryStr
        )}`
      );
      const data = await res.json();
      if (data && data.length > 0) {
        const newLat = parseFloat(data[0].lat);
        const newLng = parseFloat(data[0].lon);
        setFormData((prev) => ({
          ...prev,
          lat: Number(newLat.toFixed(5)),
          lng: Number(newLng.toFixed(5)),
        }));
        alert(
          `Βρέθηκε η τοποθεσία!\nLat: ${newLat.toFixed(5)}, Lng: ${newLng.toFixed(5)}`
        );
      } else {
        alert("Δεν βρέθηκαν ακριβείς συντεταγμένες για τη διεύθυνση αυτή.");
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

    const highlightsArray = formData.highlights
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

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
        image: formData.image.trim(),
        lat: latNum,
        lng: lngNum,
        highlights: highlightsArray,
        updatedAt: serverTimestamp(),
      });

      setMessage({
        type: "success",
        text: "✓ Τα στοιχεία του καταστήματος αποθηκεύτηκαν επιτυχώς!",
      });
    } catch (err) {
      console.error(err);
      setMessage({
        type: "error",
        text: "Παρουσιάστηκε σφάλμα κατά την αποθήκευση.",
      });
    } finally {
      setSaving(false);
    }
  };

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
    <div className="min-h-screen bg-[#0A0A0C] text-white p-4 sm:p-6 antialiased">
      <div className="max-w-2xl mx-auto space-y-6 pb-12">
        <header className="flex justify-between items-center pb-4 border-b border-[#2A2A2E]">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#FF6D00]">
              Ρυθμίσεις Καταστήματος
            </span>
            <h1 className="text-xl sm:text-2xl font-black">
              Στοιχεία &amp; Χάρτης
            </h1>
            <p className="text-xs text-[#9B9BA3] mt-0.5">
              {currentUser?.email}
            </p>
          </div>
          <Link
            href="/merchant"
            className="text-xs font-bold bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] px-3.5 py-2 rounded-xl transition"
          >
            ← Πίσω
          </Link>
        </header>

        <main className="bg-[#18181B] border border-[#2A2A2E] p-5 sm:p-7 rounded-3xl space-y-6">
          {existingVenues.length > 1 && (
            <div className="bg-[#0A0A0C] p-3.5 rounded-2xl border border-[#2A2A2E] space-y-2">
              <label className="block text-[11px] font-semibold text-[#9B9BA3] uppercase tracking-wider">
                Επιλεγμένο Κατάστημα
              </label>
              <select
                value={selectedVenueId}
                onChange={(e) => handleSelectVenue(e.target.value)}
                className="w-full bg-[#18181B] border border-[#FF6D00] rounded-xl px-3.5 py-2.5 text-sm text-white font-bold cursor-pointer"
              >
                {existingVenues.map((v) => (
                  <option key={v.id} value={v.id}>
                    📍 {v.name} (/{v.slug})
                  </option>
                ))}
              </select>
            </div>
          )}

          {loading ? (
            <div className="text-center py-12 text-[#9B9BA3] text-sm">
              Φόρτωση στοιχείων...
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#9B9BA3] mb-1.5">
                    Όνομα Καταστήματος *
                  </label>
                  <input
                    required
                    type="text"
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#9B9BA3] mb-1.5">
                    URL ID (Slug - Κλειδωμένο)
                  </label>
                  <input
                    disabled
                    type="text"
                    value={formData.slug}
                    className="w-full bg-[#0A0A0C]/60 border border-[#2A2A2E] rounded-[14px] px-3.5 py-2.5 text-sm text-[#9B9BA3] font-mono cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#9B9BA3] mb-1.5">
                    Κατηγορία / Κουζίνα *
                  </label>
                  <input
                    required
                    type="text"
                    value={formData.category}
                    onChange={(e) =>
                      setFormData({ ...formData, category: e.target.value })
                    }
                    className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#9B9BA3] mb-1.5">
                    Περιοχή *
                  </label>
                  <input
                    required
                    type="text"
                    value={formData.area}
                    onChange={(e) =>
                      setFormData({ ...formData, area: e.target.value })
                    }
                    className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#9B9BA3] mb-1.5">
                  Ακριβής Διεύθυνση (Οδός, Αριθμός, ΤΚ) *
                </label>
                <input
                  required
                  type="text"
                  value={formData.address}
                  onChange={(e) =>
                    setFormData({ ...formData, address: e.target.value })
                  }
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#9B9BA3] mb-1.5">
                    Τηλέφωνο Επικοινωνίας *
                  </label>
                  <input
                    required
                    type="text"
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                    className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#9B9BA3] mb-1.5">
                    Ωράριο Λειτουργίας *
                  </label>
                  <input
                    required
                    type="text"
                    value={formData.hours}
                    onChange={(e) =>
                      setFormData({ ...formData, hours: e.target.value })
                    }
                    className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#9B9BA3] mb-1.5">
                  URL Φωτογραφίας Καταστήματος *
                </label>
                <input
                  required
                  type="url"
                  value={formData.image}
                  onChange={(e) =>
                    setFormData({ ...formData, image: e.target.value })
                  }
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-[#9B9BA3] mb-1.5">
                  Περιγραφή Καταστήματος
                </label>
                <textarea
                  rows={3}
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-[#9B9BA3] mb-1.5">
                  Δημοφιλή Πιάτα / Επιλογές (χωρισμένα με κόμμα)
                </label>
                <input
                  type="text"
                  value={formData.highlights}
                  onChange={(e) =>
                    setFormData({ ...formData, highlights: e.target.value })
                  }
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              {/* Συντεταγμένες Χάρτη */}
              <div className="bg-[#0A0A0C] p-4 rounded-2xl border border-[#2A2A2E] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#FF6D00]">
                    📍 Συντεταγμένες για τον Χάρτη
                  </span>
                  <button
                    type="button"
                    onClick={handleGeocodeAddress}
                    disabled={geocoding}
                    className="text-[11px] bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] text-white font-bold px-3 py-1.5 rounded-lg transition disabled:opacity-50 self-start sm:self-auto cursor-pointer"
                  >
                    {geocoding
                      ? "Αναζήτηση..."
                      : "🔍 Αυτόματος Εντοπισμός από Διεύθυνση"}
                  </button>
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
                        setFormData({
                          ...formData,
                          lat: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full bg-[#18181B] border border-[#2A2A2E] rounded-xl px-3 py-2 text-xs text-white"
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
                        setFormData({
                          ...formData,
                          lng: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full bg-[#18181B] border border-[#2A2A2E] rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
              </div>

              {message && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold text-center border ${
                    message.type === "success"
                      ? "bg-[#4caf50]/15 border-[#4caf50]/40 text-[#4caf50]"
                      : "bg-red-500/10 border-red-500/40 text-red-400"
                  }`}
                >
                  {message.text}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3.5 bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold rounded-[14px] text-sm transition disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Αποθήκευση..." : "Αποθήκευση Προφίλ"}
              </button>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}