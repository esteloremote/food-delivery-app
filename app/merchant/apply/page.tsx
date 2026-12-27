"use client";

import { useState } from "react";
import Link from "next/link";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { SUBSCRIPTION_PLANS } from "@/lib/plans";
import { BoostOutLogo } from "@/components/BoostOutLogo";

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

export default function MerchantApplyPage() {
  const [companyName, setCompanyName] = useState("");
  const [vatNumber, setVatNumber] = useState("");
  const [taxOffice, setTaxOffice] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  const [venueName, setVenueName] = useState("");
  const [venueArea, setVenueArea] = useState("");
  const [venueAddress, setVenueAddress] = useState("");
  const [venueCategory, setVenueCategory] = useState(CATEGORIES[0]);
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanVat = vatNumber.replace(/\s/g, "");
    const cleanPhone = phone.replace(/\s/g, "");
    const cleanEmail = email.trim().toLowerCase();

    if (!/^\d{9}$/.test(cleanVat)) {
      setErrorMsg("Το ΑΦΜ πρέπει να αποτελείται από 9 ψηφία.");
      return;
    }
    if (!/^\d{10}$/.test(cleanPhone)) {
      setErrorMsg("Το τηλέφωνο πρέπει να αποτελείται από 10 ψηφία.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setErrorMsg("Βάλε ένα έγκυρο email.");
      return;
    }

    setSubmitting(true);

    const plan = SUBSCRIPTION_PLANS.launch_free_6m;
    const paymentReference = `BO-${new Date().getFullYear()}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

    try {
      await addDoc(collection(db, "partner_applications"), {
        companyName: companyName.trim(),
        vatNumber: cleanVat,
        taxOffice: taxOffice.trim(),
        contactName: contactName.trim(),
        phone: cleanPhone,
        email: cleanEmail,
        venueName: venueName.trim(),
        venueArea: venueArea.trim(),
        venueAddress: venueAddress.trim(),
        venueCategory,
        notes: notes.trim(),
        planId: plan.id,
        planLabel: plan.label,
        durationMonths: plan.durationMonths,
        price: plan.price,
        paymentReference,
        status: "pending",
        createdAt: serverTimestamp(),
      });

      const emailRes = await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "application_received",
          to: cleanEmail,
          contactName: contactName.trim(),
          companyName: companyName.trim(),
          venueName: venueName.trim(),
          venueArea: venueArea.trim(),
          phone: cleanPhone,
          vatNumber: cleanVat,
          planLabel: plan.label,
          price: plan.price,
          paymentReference,
        }),
      });

      if (!emailRes.ok) {
        console.warn("Application saved, but confirmation email failed.");
      }

      setSubmittedRef(paymentReference);
    } catch (err) {
      console.error("Σφάλμα υποβολής αίτησης:", err);
      setErrorMsg("Παρουσιάστηκε σφάλμα κατά την υποβολή. Δοκιμάστε ξανά.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedRef) {
    return (
      <div className="min-h-screen bg-[#0A0A0C] text-white flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-8 text-center space-y-4">
          <div className="flex justify-center">
            <BoostOutLogo className="h-14 w-auto" />
          </div>
          <div className="text-5xl">✅</div>
          <h1 className="text-2xl font-black">Η αίτηση στάλθηκε!</h1>
          <p className="text-sm text-[#9B9BA3] leading-relaxed">
            Θα επικοινωνήσουμε στο <strong className="text-white">{email}</strong>{" "}
            για το κατάστημά σου «<strong className="text-white">{venueName}</strong>».
          </p>
          <div className="p-3 bg-[#0A0A0C] rounded-xl border border-[#2A2A2E] text-xs text-[#9B9BA3]">
            Κωδικός Αίτησης:{" "}
            <strong className="font-mono text-[#FF6D00]">{submittedRef}</strong>
          </div>
          <div className="flex gap-2 pt-2">
            <Link
              href="/"
              className="flex-1 py-3 bg-[#FF6D00] hover:bg-[#F05100] text-black font-bold rounded-xl text-sm transition"
            >
              Πίσω στην Αρχική
            </Link>
            <Link
              href="/explore"
              className="flex-1 py-3 bg-[#2A2A2E] hover:bg-[#3A3A40] text-white font-bold rounded-xl text-sm transition"
            >
              Δες Προσφορές
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-white p-4 sm:p-6">
      <div className="max-w-2xl mx-auto space-y-6 pb-12">
        <header className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#2A2A2E]">
          <Link href="/">
            <BoostOutLogo className="h-12 w-auto" />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/login?role=merchant"
              className="px-3.5 py-2 bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] rounded-xl text-xs font-semibold transition"
            >
              Έχω ήδη λογαριασμό
            </Link>
            <Link
              href="/"
              className="px-3.5 py-2 bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] rounded-xl text-xs font-semibold transition"
            >
              ← Αρχική
            </Link>
          </div>
        </header>

        <div className="space-y-2">
          <span className="inline-block bg-[#FF6D00] text-black font-bold text-[11px] rounded-md px-2.5 py-1 uppercase">
            ΓΙΑ ΕΠΙΧΕΙΡΗΣΕΙΣ
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            Γράψε το κατάστημά σου
          </h1>
          <p className="text-sm text-[#9B9BA3] leading-relaxed">
            Ξεκίνα με <b className="text-white">6 μήνες ΔΩΡΕΑΝ</b> ανά
            κατάστημα, χωρίς κάρτα και χωρίς δέσμευση. Μετά διαλέγεις μηνιαίο ή
            ετήσιο πλάνο.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-5 sm:p-8 space-y-6"
        >
          {/* 1. Πώς λειτουργεί η χρέωση */}
          <div className="space-y-2.5">
            <div className="text-[11px] tracking-[0.08em] text-[#9B9BA3] uppercase font-semibold">
              1. Πώς λειτουργεί η χρέωση (ανά κατάστημα)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl p-4 border border-[#FF6D00] bg-[#FF6D00]/10">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-sm">Πρώτοι 6 μήνες</b>
                  <span className="bg-[#FF6D00] text-black text-[10px] font-bold rounded-full px-2.5 py-0.5">
                    ΞΕΚΙΝΑ ΕΔΩ
                  </span>
                </div>
                <div className="text-[#FF6D00] font-extrabold text-xl my-1.5">
                  ΔΩΡΕΑΝ
                </div>
                <p className="text-xs text-[#9B9BA3]">
                  Χωρίς κάρτα, χωρίς δέσμευση
                </p>
              </div>

              <div className="rounded-2xl p-4 border border-[#2A2A2E] bg-[#0A0A0C]">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-sm">Μετά τους 6 μήνες</b>
                  <span className="border border-[#FF6D00] text-[#FF6D00] text-[10px] font-bold rounded-full px-2.5 py-0.5">
                    ΔΙΑΛΕΓΕΙΣ ΤΟΤΕ
                  </span>
                </div>
                <div className="text-[#FF6D00] font-extrabold text-xl my-1.5">
                  9,99 € ή 7,99 €/μήνα
                </div>
                <p className="text-xs text-[#9B9BA3]">
                  Μηνιαίο 9,99 €/μήνα χωρίς δέσμευση, ή Ετήσιο 7,99 €/μήνα
                  (95,88 € σε μία πληρωμή· κερδίζεις 24 €).
                </p>
              </div>
            </div>
          </div>

          {/* 2. Στοιχεία Επιχείρησης */}
          <div className="space-y-3 pt-4 border-t border-[#2A2A2E]">
            <div className="text-[11px] tracking-[0.08em] text-[#9B9BA3] uppercase font-semibold">
              2. Στοιχεία επιχείρησης &amp; υπευθύνου
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block text-[#9B9BA3] mb-1.5">
                  Επωνυμία Επιχείρησης *
                </label>
                <input
                  required
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="π.χ. Γεύσεις Αθήνας Ι.Κ.Ε."
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[#9B9BA3] mb-1.5">ΑΦΜ *</label>
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  maxLength={9}
                  value={vatNumber}
                  onChange={(e) => setVatNumber(e.target.value)}
                  placeholder="9-ψήφιο ΑΦΜ"
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[#9B9BA3] mb-1.5">ΔΟΥ *</label>
                <input
                  required
                  type="text"
                  value={taxOffice}
                  onChange={(e) => setTaxOffice(e.target.value)}
                  placeholder="π.χ. ΔΟΥ Α' Αθηνών"
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[#9B9BA3] mb-1.5">
                  Ονοματεπώνυμο υπευθύνου *
                </label>
                <input
                  required
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="π.χ. Νίκος Παπαδόπουλος"
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[#9B9BA3] mb-1.5">
                  Τηλέφωνο επικοινωνίας *
                </label>
                <input
                  required
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="69XXXXXXXX"
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[#9B9BA3] mb-1.5">
                  Email (για σύνδεση) *
                </label>
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="info@restaurant.gr"
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </div>
          </div>

          {/* 3. Στοιχεία Καταστήματος */}
          <div className="space-y-3 pt-4 border-t border-[#2A2A2E]">
            <div className="text-[11px] tracking-[0.08em] text-[#9B9BA3] uppercase font-semibold">
              3. Στοιχεία καταστήματος
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block text-[#9B9BA3] mb-1.5">
                  Όνομα Καταστήματος *
                </label>
                <input
                  required
                  type="text"
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  placeholder="π.χ. Bistro Κολωνάκι"
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[#9B9BA3] mb-1.5">
                  Κατηγορία *
                </label>
                <select
                  value={venueCategory}
                  onChange={(e) => setVenueCategory(e.target.value)}
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[#9B9BA3] mb-1.5">Περιοχή *</label>
                <input
                  required
                  type="text"
                  value={venueArea}
                  onChange={(e) => setVenueArea(e.target.value)}
                  placeholder="π.χ. Παγκράτι"
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[#9B9BA3] mb-1.5">
                  Διεύθυνση *
                </label>
                <input
                  required
                  type="text"
                  value={venueAddress}
                  onChange={(e) => setVenueAddress(e.target.value)}
                  placeholder="Οδός & αριθμός"
                  className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="block text-[#9B9BA3] mb-1.5">
                Σχόλια / Ωράριο (Προαιρετικά)
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Πες μας αν έχεις περισσότερα από ένα καταστήματα ή ειδικές ώρες..."
                className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-3.5 py-2.5 text-sm text-white"
              />
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 bg-red-500/10 border border-red-500/40 text-[#FF8A65] rounded-xl text-xs font-semibold"
            >
              ⚠️ {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm rounded-[14px] transition cursor-pointer disabled:opacity-50"
          >
            {submitting ? "Αποστολή..." : "Στείλε την αίτηση →"}
          </button>
        </form>
      </div>
    </div>
  );
}