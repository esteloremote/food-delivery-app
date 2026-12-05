"use client";

import { useState } from "react";
import Link from "next/link";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { PLAN_LIST, SUBSCRIPTION_PLANS, SubscriptionPlanId } from "@/lib/plans";
import { BoostOutLogo } from "@/components/BoostOutLogo";

const CATEGORIES = [
  "Ελληνική Ταβέρνα",
  "Εστιατόριο / Bistro",
  "Καφέ / Brunch",
  "Cocktail Bar / Wine Bar",
  "Street Food / Burger",
  "Ιταλικό / Pizza",
  "Ασιατικό / Sushi",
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

  const [selectedPlan, setSelectedPlan] =
    useState<SubscriptionPlanId>("launch_free_6m");

  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    const plan = SUBSCRIPTION_PLANS[selectedPlan];
    const cleanEmail = email.trim().toLowerCase();
    const paymentReference = `BO-${new Date().getFullYear()}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

    try {
      await addDoc(collection(db, "partner_applications"), {
        companyName: companyName.trim(),
        vatNumber: vatNumber.trim(),
        taxOffice: taxOffice.trim(),
        contactName: contactName.trim(),
        phone: phone.trim(),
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

      await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "application_received",
          to: cleanEmail,
          contactName: contactName.trim(),
          companyName: companyName.trim(),
          venueName: venueName.trim(),
          venueArea: venueArea.trim(),
          phone: phone.trim(),
          vatNumber: vatNumber.trim(),
          planLabel: plan.label,
          price: plan.price,
          paymentReference,
        }),
      });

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
      <div className="min-h-screen bg-surface text-text-main flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-card border border-border-theme rounded-3xl p-8 text-center space-y-4 shadow-lg">
          <div className="flex justify-center">
            <BoostOutLogo showTagline={false} />
          </div>
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-2xl font-bold">
            ✓
          </div>
          <h1 className="text-xl font-black">Η αίτησή σας υποβλήθηκε!</h1>
          <p className="text-xs text-text-muted leading-relaxed">
            Λάβαμε τα στοιχεία για το κατάστημα{" "}
            <strong className="text-text-main">{venueName}</strong>. Σας έχουμε
            στείλει επιβεβαίωση στο <strong>{email}</strong>. Η ομάδα του Boost
            Out θα εξετάσει την αίτησή σας εντός 24 ωρών.
          </p>
          <div className="p-3 bg-subtle rounded-xl border border-border-theme text-xs">
            Κωδικός Αίτησης:{" "}
            <strong className="font-mono text-brand-text">{submittedRef}</strong>
          </div>
          <div className="flex gap-2 pt-2">
            <Link
              href="/"
              className="flex-1 py-2.5 bg-brand hover:bg-brand-hover text-white font-bold rounded-xl text-xs transition"
            >
              Αρχική Σελίδα
            </Link>
            <Link
              href="/explore"
              className="flex-1 py-2.5 bg-subtle hover:bg-border-theme text-text-main font-bold rounded-xl text-xs transition"
            >
              Δες Προσφορές
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface text-text-main p-6">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex items-center justify-between pb-5 border-b border-border-theme">
          <Link href="/">
            <BoostOutLogo />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/login?role=merchant"
              className="px-3.5 py-2 bg-card border border-border-theme rounded-xl text-xs font-semibold hover:bg-subtle transition"
            >
              Είμαι ήδη Συνεργάτης
            </Link>
            <Link
              href="/"
              className="px-3.5 py-2 bg-subtle rounded-xl text-xs font-semibold hover:bg-border-theme transition"
            >
              ← Αρχική
            </Link>
          </div>
        </header>

        <div className="space-y-1">
          <span className="text-[10px] font-black uppercase tracking-widest bg-brand text-white px-2.5 py-0.5 rounded-md">
            Boost Out B2B Partners
          </span>
          <h1 className="text-2xl font-black text-text-main">
            Αίτηση Συνεργασίας Καταστήματος
          </h1>
          <p className="text-xs text-text-muted">
            Ξεκινήστε με <strong>6 μήνες ΔΩΡΕΑΝ</strong> ανά κατάστημα. Μετά τη
            δοκιμαστική περίοδο, επιλέγετε αν θα συνεχίσετε με €9,99/μήνα σε
            12-μηνο συμβόλαιο.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-card border border-border-theme rounded-3xl p-6 sm:p-8 shadow-sm space-y-6"
        >
          {/* 1. Επιλογή Πακέτου */}
          <div className="space-y-2.5">
            <label className="block text-xs font-black uppercase tracking-wider text-text-muted">
              1. Επιλογή Πακέτου (ανά κατάστημα) *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PLAN_LIST.map((p) => {
                const isSelected = selectedPlan === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPlan(p.id)}
                    className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer space-y-1 ${
                      isSelected
                        ? "border-brand bg-brand/10"
                        : "border-border-theme bg-subtle hover:border-text-muted"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-text-main">
                        {p.label}
                      </span>
                      {p.badge && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand text-white shrink-0">
                          {p.badge}
                        </span>
                      )}
                    </div>
                    <div className="text-lg font-black text-brand">
                      {p.price === 0 ? "ΔΩΡΕΑΝ (0€)" : `€${p.monthlyEquivalent}/μήνα`}
                    </div>
                    <p className="text-[11px] text-text-muted">{p.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Στοιχεία Επιχείρησης */}
          <div className="space-y-3 pt-4 border-t border-border-theme">
            <h2 className="text-xs font-black uppercase tracking-wider text-text-muted">
              2. Στοιχεία Επιχείρησης &amp; Υπευθύνου
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-text-muted mb-1">
                  Επωνυμία Επιχείρησης *
                </label>
                <input
                  required
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="π.χ. Γεύσεις Αθήνας Ι.Κ.Ε."
                  className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-text-muted mb-1">
                  ΑΦΜ *
                </label>
                <input
                  required
                  type="text"
                  value={vatNumber}
                  onChange={(e) => setVatNumber(e.target.value)}
                  placeholder="9-ψήφιο ΑΦΜ"
                  className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-text-muted mb-1">
                  ΔΟΥ *
                </label>
                <input
                  required
                  type="text"
                  value={taxOffice}
                  onChange={(e) => setTaxOffice(e.target.value)}
                  placeholder="π.χ. ΔΟΥ Α' Αθηνών"
                  className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-text-muted mb-1">
                  Ονοματεπώνυμο Υπευθύνου *
                </label>
                <input
                  required
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="π.χ. Νίκος Παπαδόπουλος"
                  className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-text-muted mb-1">
                  Τηλέφωνο Επικοινωνίας *
                </label>
                <input
                  required
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="69XXXXXXXX"
                  className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-text-muted mb-1">
                  Εταιρικό Email (για σύνδεση) *
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="info@restaurant.gr"
                  className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
          </div>

          {/* 3. Στοιχεία Καταστήματος */}
          <div className="space-y-3 pt-4 border-t border-border-theme">
            <h2 className="text-xs font-black uppercase tracking-wider text-text-muted">
              3. Στοιχεία Καταστήματος
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-text-muted mb-1">
                  Όνομα Καταστήματος *
                </label>
                <input
                  required
                  type="text"
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  placeholder="π.χ. Bistro Κολωνάκι"
                  className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-text-muted mb-1">
                  Κατηγορία *
                </label>
                <select
                  value={venueCategory}
                  onChange={(e) => setVenueCategory(e.target.value)}
                  className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-text-muted mb-1">
                  Περιοχή *
                </label>
                <input
                  required
                  type="text"
                  value={venueArea}
                  onChange={(e) => setVenueArea(e.target.value)}
                  placeholder="π.χ. Παγκράτι"
                  className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-text-muted mb-1">
                  Διεύθυνση *
                </label>
                <input
                  required
                  type="text"
                  value={venueAddress}
                  onChange={(e) => setVenueAddress(e.target.value)}
                  placeholder="Οδός & αριθμός"
                  className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-text-muted mb-1">
                Σχόλια / Ωράριο (Προαιρετικό)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Πείτε μας αν έχετε περισσότερα από ένα καταστήματα ή ειδικές ώρες..."
                className="w-full bg-subtle border border-border-theme rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">
              ⚠️ {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-brand hover:bg-brand-hover text-white font-black text-sm rounded-2xl shadow-sm transition cursor-pointer disabled:opacity-50"
          >
            {submitting
              ? "Υποβολή Αίτησης..."
              : "Υποβολή Αίτησης Συνεργασίας →"}
          </button>
        </form>
      </div>
    </div>
  );
}