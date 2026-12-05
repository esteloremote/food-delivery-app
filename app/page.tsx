"use client";

import { useState } from "react";
import Link from "next/link";
import { BoostOutLogo } from "@/components/BoostOutLogo";

type StepRole = "all" | "merchant" | "consumer";

const STEPS = [
  { num: 1, role: "merchant", title: "Διαθέσιμα τραπέζια", desc: "Το εστιατόριο, καφέ ή μπαρ διαπιστώνει κενή δυναμικότητα σε συγκεκριμένες ώρες της ημέρας." },
  { num: 2, role: "merchant", title: "Ενεργοποίηση προσφοράς", desc: "Δημιουργεί προσωρινή έκπτωση (π.χ. -30%), ορίζει διαθέσιμα τραπέζια και χρονικό παράθυρο με 2 κλικ." },
  { num: 3, role: "consumer", title: "Ανακάλυψη κοντά του", desc: "Βλέπει live pins (-20%, -30%, -40%) σε Map View ή List View σε ακτίνα 1km–15km." },
  { num: 4, role: "consumer", title: "Δέσμευση Deal", desc: "Anonymous Deal Reservation: επιλέγει μόνο αριθμό ατόμων & ώρα άφιξης, χωρίς ονοματεπώνυμο ή τηλέφωνο." },
  { num: 5, role: "merchant", title: "Άμεση ενημέρωση", desc: "Το κατάστημα λαμβάνει ειδοποίηση για το νέο deal και ενημερώνεται αυτόματα η χωρητικότητα." },
  { num: 6, role: "consumer", title: "Προσέλευση στον χώρο", desc: "Ο χρήστης επισκέπτεται το κατάστημα εντός του επιλεγμένου χρονικού παραθύρου." },
  { num: 7, role: "consumer", title: "Επίδειξη QR & Κωδικού", desc: "Επιδεικνύει τον QR κωδικό καθώς και τον μοναδικό 6-ψήφιο κωδικό που εκδόθηκε." },
  { num: 8, role: "merchant", title: "Επιβεβαίωση & Έκπτωση", desc: "Το κατάστημα επιβεβαιώνει άμεσα μέσω QR ή κωδικού και εφαρμόζει την έκπτωση στον λογαριασμό.", highlight: true },
] as const;

export default function BoostOutLandingPage() {
  const [mockupCode, setMockupCode] = useState("583214");
  const [stepFilter, setStepFilter] = useState<StepRole>("all");
  const [pricingTab, setPricingTab] = useState<"consumer" | "merchant">("consumer");

  // Υπολογιστής Εξοικονόμησης
  const [billAmount, setBillAmount] = useState(60);
  const [discountPercent, setDiscountPercent] = useState(30);

  const savedAmount = billAmount * (discountPercent / 100);
  const finalAmount = billAmount - savedAmount;
  const formatEuro = (val: number) => `€${val.toFixed(2).replace(".", ",")}`;

  const regenerateCode = () => {
    setMockupCode(String(Math.floor(100000 + Math.random() * 900000)));
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-white antialiased selection:bg-orange-500 selection:text-white">
      {/* HEADER */}
      <header className="sticky top-0 z-50 bg-[#09090B]/95 backdrop-blur-md border-b border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
          <Link href="/">
            <BoostOutLogo />
          </Link>

          <nav className="hidden lg:flex items-center space-x-8 text-sm font-medium text-zinc-300">
            <a href="#how-it-works" className="hover:text-orange-500 transition">Πώς λειτουργεί</a>
            <a href="#pricing" className="hover:text-orange-500 transition">Τιμολόγηση</a>
            <a href="#simulator" className="hover:text-orange-500 transition">Υπολογιστής</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-zinc-200 hover:text-white bg-zinc-900 border border-zinc-800 rounded-xl transition"
            >
              Σύνδεση
            </Link>
            <Link
              href="/explore"
              className="px-4 py-2 text-xs sm:text-sm font-bold text-white bg-orange-500 hover:bg-orange-600 rounded-xl shadow-lg shadow-orange-500/20 transition"
            >
              Δες Προσφορές →
            </Link>
          </div>
        </div>
      </header>

      {/* HERO SECTION */}
      <section className="relative py-20 lg:py-28 border-b border-zinc-800 overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-zinc-900 border border-orange-500/40 text-orange-400 text-xs font-semibold mb-6">
              <span className="w-2 h-2 rounded-full bg-orange-500 animate-ping" />
              <span>Eat · Drink · Save • Off-Peak Discounts</span>
            </div>

            <h1 className="font-black text-4xl sm:text-5xl lg:text-[54px] leading-[1.12] tracking-tight mb-6">
              Δυναμικές εκπτώσεις σε{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-500 to-orange-300">
                πραγματικό χρόνο
              </span>{" "}
              για εστιατόρια, καφέ &amp; μπαρ.
            </h1>

            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed mb-8 max-w-2xl mx-auto lg:mx-0">
              Το <strong className="text-white">Boost Out</strong> συνδέει άμεσα καταστήματα που διαθέτουν κενά τραπέζια συγκεκριμένες ώρες με καταναλωτές κοντά τους, προσφέροντας ανώνυμες, στιγμιαίες εκπτώσεις με QR κωδικό &amp; μοναδικό κωδικό.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4 mb-8">
              <Link
                href="/explore"
                className="w-full sm:w-auto px-7 py-4 text-sm sm:text-base font-bold text-white bg-orange-500 hover:bg-orange-600 rounded-2xl shadow-lg shadow-orange-500/25 transition text-center"
              >
                🍽️ Για Καταναλωτές (Δες Live Deals)
              </Link>
              <Link
                href="/merchant/apply"
                className="w-full sm:w-auto px-7 py-4 text-sm sm:text-base font-bold text-white bg-zinc-900 hover:bg-zinc-800 border-2 border-orange-500/40 rounded-2xl transition text-center"
              >
                🏪 Για Επιχειρήσεις (6 Μήνες Δωρεάν)
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2 text-xs sm:text-sm text-zinc-400 font-medium">
              <span>🛡️ 100% Ανώνυμη Δέσμευση</span>
              <span>📱 QR + Μοναδικός Κωδικός</span>
              <span>⚡ Άμεση Επιβεβαίωση</span>
            </div>
          </div>

          {/* LIVE PHONE MOCKUP */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-full max-w-[330px] bg-zinc-900 rounded-[40px] p-3.5 border-2 border-orange-500/40 shadow-2xl">
              <div className="bg-[#111114] rounded-[30px] overflow-hidden border border-zinc-800">
                <div className="bg-[#09090B] px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
                  <span className="text-xs font-bold">
                    Boost <span className="text-orange-500">Out</span> • Αθήνα
                  </span>
                  <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-orange-500 text-white rounded-full">
                    Live Deal
                  </span>
                </div>

                <div className="p-4 space-y-3">
                  <div className="relative h-28 rounded-2xl overflow-hidden bg-zinc-800 flex items-end p-3 border border-zinc-700">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=600&q=80"
                      alt="Venue preview"
                      className="absolute inset-0 w-full h-full object-cover opacity-70"
                    />
                    <span className="relative z-10 px-2.5 py-1 bg-orange-500 text-white font-black text-xs rounded-lg">
                      -30% ΣΤΟΝ ΛΟΓΑΡΙΑΣΜΟ
                    </span>
                  </div>

                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="font-bold text-base">Restaurant X</h3>
                      <p className="text-[11px] text-zinc-400">Mediterranean • 1,2 km • 19:00–21:00</p>
                    </div>
                    <span className="text-[11px] font-semibold text-orange-400 bg-orange-500/15 border border-orange-500/30 px-2.5 py-1 rounded-full">
                      2 άτομα
                    </span>
                  </div>

                  <div className="bg-[#09090B] border border-zinc-800 rounded-2xl p-3.5 text-center space-y-3">
                    <div className="text-[10px] uppercase tracking-widest text-orange-500 font-bold">
                      Κωδικός Επιβεβαίωσης
                    </div>
                    <div className="font-mono font-black text-3xl tracking-[0.2em] text-white">
                      {mockupCode}
                    </div>
                    <button
                      type="button"
                      onClick={regenerateCode}
                      className="w-full py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold rounded-xl transition cursor-pointer"
                    >
                      🔄 Δοκιμή Νέου Κωδικού
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8 STEPS SECTION */}
      <section id="how-it-works" className="py-20 bg-[#111114] border-b border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <span className="inline-block px-3.5 py-1 rounded-full bg-orange-500/15 border border-orange-500/35 text-orange-400 text-xs font-bold uppercase tracking-wider mb-3">
              Η Ροή του Boost Out
            </span>
            <h2 className="font-black text-3xl sm:text-4xl mb-4">
              Από το διαθέσιμο τραπέζι στην έκπτωση — σε 8 βήματα
            </h2>
          </div>

          <div className="flex flex-wrap justify-center gap-2 mb-10">
            {(
              [
                { id: "all", label: "Όλη η Ροή (8 Βήματα)" },
                { id: "merchant", label: "🏪 Πλευρά Επιχείρησης" },
                { id: "consumer", label: "👤 Πλευρά Καταναλωτή" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStepFilter(tab.id)}
                className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  stepFilter === tab.id
                    ? "bg-orange-500 text-white shadow-lg shadow-orange-500/20"
                    : "bg-zinc-900 text-zinc-300 border border-zinc-800 hover:border-orange-500/50"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {STEPS.map((s) => {
              const dimmed = stepFilter !== "all" && s.role !== stepFilter;
              const isHighlight = "highlight" in s && s.highlight;
              return (
                <div
                  key={s.num}
                  className={`rounded-3xl p-6 border transition-all duration-300 ${
                    dimmed ? "opacity-30 scale-95" : "opacity-100"
                  } ${
                    isHighlight
                      ? "bg-gradient-to-br from-orange-500 to-orange-600 border-orange-400 text-white"
                      : "bg-zinc-900 border-zinc-800 hover:border-orange-500/50"
                  }`}
                >
                  <div className="flex items-center justify-between mb-4">
                    <span
                      className={`w-9 h-9 rounded-xl font-black text-sm flex items-center justify-center ${
                        isHighlight ? "bg-[#09090B] text-white" : "bg-orange-500 text-white"
                      }`}
                    >
                      {s.num}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                        isHighlight
                          ? "bg-black/25 text-white"
                          : s.role === "merchant"
                          ? "bg-orange-500/15 text-orange-400 border border-orange-500/30"
                          : "bg-zinc-800 text-zinc-300 border border-zinc-700"
                      }`}
                    >
                      {s.role === "merchant" ? "Κατάστημα" : "Καταναλωτής"}
                    </span>
                  </div>
                  <h3 className="font-bold text-base mb-2">{s.title}</h3>
                  <p className={`text-xs leading-relaxed ${isHighlight ? "text-white/95" : "text-zinc-400"}`}>
                    {s.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* PRICING SECTION */}
      <section id="pricing" className="py-20 bg-[#09090B] border-b border-zinc-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="inline-block px-3.5 py-1 rounded-full bg-orange-500/15 border border-orange-500/35 text-orange-400 text-xs font-bold uppercase tracking-wider mb-3">
              Διαφανής Τιμολόγηση
            </span>
            <h2 className="font-black text-3xl sm:text-4xl mb-6">
              Απλά πακέτα εισιτηρίων &amp; συνδρομών
            </h2>

            <div className="inline-flex p-1.5 bg-zinc-900 rounded-2xl border border-zinc-800">
              <button
                type="button"
                onClick={() => setPricingTab("consumer")}
                className={`px-6 py-2.5 rounded-xl text-sm font-bold transition cursor-pointer ${
                  pricingTab === "consumer" ? "bg-orange-500 text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                Για Καταναλωτές
              </button>
              <button
                type="button"
                onClick={() => setPricingTab("merchant")}
                className={`px-6 py-2.5 rounded-xl text-sm font-bold transition cursor-pointer ${
                  pricingTab === "merchant" ? "bg-orange-500 text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                Για Επιχειρήσεις
              </button>
            </div>
          </div>

          {pricingTab === "consumer" ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-zinc-900 rounded-3xl p-7 border border-zinc-800 flex flex-col justify-between">
                <div>
                  <span className="inline-block px-3 py-1 rounded-full bg-orange-500/15 text-orange-400 text-xs font-bold mb-3">
                    Πρώτοι 3 Μήνες
                  </span>
                  <h3 className="font-bold text-xl">Απεριόριστα Εισιτήρια</h3>
                  <div className="text-4xl font-black my-4">ΔΩΡΕΑΝ</div>
                  <p className="text-xs text-zinc-400 mb-6">
                    Απεριόριστα εισιτήρια &amp; QR codes για τους πρώτους 3 μήνες από την εγγραφή σου.
                  </p>
                </div>
                <Link
                  href="/login"
                  className="w-full py-3 rounded-xl bg-[#09090B] hover:bg-zinc-800 border border-zinc-700 text-center text-xs font-bold transition"
                >
                  Δωρεάν Εγγραφή →
                </Link>
              </div>

              <div className="bg-zinc-900 rounded-3xl p-7 border border-zinc-800 flex flex-col justify-between">
                <div>
                  <span className="inline-block px-3 py-1 rounded-full bg-zinc-800 text-zinc-300 text-xs font-bold mb-3">
                    Μετά τους 3 Μήνες
                  </span>
                  <h3 className="font-bold text-xl">Βασικό Επίπεδο</h3>
                  <div className="text-4xl font-black my-4">
                    3 <span className="text-sm font-normal text-zinc-400">εισιτήρια / μήνα</span>
                  </div>
                  <p className="text-xs text-zinc-400 mb-6">
                    Συνεχίζεις δωρεάν με 3 εισιτήρια/QR codes κάθε μήνα και αναβαθμίζεις όποτε θέλεις.
                  </p>
                </div>
                <Link
                  href="/explore"
                  className="w-full py-3 rounded-xl bg-[#09090B] hover:bg-zinc-800 border border-zinc-700 text-center text-xs font-bold transition"
                >
                  Εξερεύνηση Deals →
                </Link>
              </div>

              <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-3xl p-7 flex flex-col justify-between shadow-xl shadow-orange-500/20">
                <div>
                  <span className="inline-block px-3 py-1 rounded-full bg-black/20 text-white text-xs font-bold mb-3">
                    Απεριόριστη Πρόσβαση
                  </span>
                  <h3 className="font-bold text-xl">Αναβάθμιση Απεριόριστων</h3>
                  <div className="text-4xl font-black my-4">
                    €3 <span className="text-sm font-normal text-white/80">/ μήνα</span>
                  </div>
                  <p className="text-xs text-white/90 mb-6">
                    Απεριόριστα εισιτήρια και QR codes χωρίς μηνιαίο όριο. Ακύρωση ανά πάσα στιγμή.
                  </p>
                </div>
                <Link
                  href="/account"
                  className="w-full py-3 rounded-xl bg-[#09090B] hover:bg-zinc-900 text-white text-center text-xs font-bold transition"
                >
                  Αναβάθμιση από το Προφίλ →
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
              <div className="bg-zinc-900 rounded-3xl p-8 border border-zinc-800 flex flex-col justify-between">
                <div>
                  <span className="inline-block px-3 py-1 rounded-full bg-orange-500/15 text-orange-400 text-xs font-bold mb-3">
                    Πρώτοι 6 Μήνες
                  </span>
                  <h3 className="font-bold text-2xl">Περίοδος Εκκίνησης</h3>
                  <div className="text-4xl font-black my-4">ΔΩΡΕΑΝ</div>
                  <p className="text-xs text-zinc-400 mb-6">
                    6 μήνες δωρεάν για κάθε κατάστημα ώστε να γεμίσετε τα κενά τραπέζια χωρίς ρίσκο.
                  </p>
                </div>
                <Link
                  href="/merchant/apply"
                  className="w-full py-3.5 rounded-xl bg-[#09090B] hover:bg-zinc-800 border border-zinc-700 text-center text-sm font-bold transition"
                >
                  Αίτηση Συνεργασίας (6 Μήνες Δωρεάν) →
                </Link>
              </div>

              <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-3xl p-8 flex flex-col justify-between shadow-xl shadow-orange-500/20">
                <div>
                  <span className="inline-block px-3 py-1 rounded-full bg-black/20 text-white text-xs font-bold mb-3">
                    Μετά τους 6 Μήνες
                  </span>
                  <h3 className="font-bold text-2xl">Συνδρομή Καταστήματος</h3>
                  <div className="text-4xl font-black my-4">
                    €9,99 <span className="text-sm font-normal text-white/85">/ μήνα (12-μηνο)</span>
                  </div>
                  <p className="text-xs text-white/90 mb-6">
                    Απεριόριστες live προσφορές, αυτόματο Sold Out, QR Scanner και αναλυτικά στατιστικά.
                  </p>
                </div>
                <Link
                  href="/merchant/apply"
                  className="w-full py-3.5 rounded-xl bg-[#09090B] hover:bg-zinc-900 text-white text-center text-sm font-bold transition"
                >
                  Δήλωση Καταστήματος →
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SAVINGS SIMULATOR */}
      <section id="simulator" className="py-20 bg-[#111114]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-zinc-900 border border-orange-500/40 rounded-[32px] p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div>
                <span className="inline-block px-3 py-1 rounded-full bg-orange-500/15 text-orange-400 text-xs font-bold uppercase mb-2">
                  Διαδραστικός Υπολογιστής
                </span>
                <h2 className="font-black text-3xl">Δείτε πόσα κερδίζετε ανά deal</h2>
              </div>

              <div>
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-zinc-300">Συνολικός Λογαριασμός</span>
                  <span className="font-black text-xl text-white">{formatEuro(billAmount)}</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={200}
                  step={5}
                  value={billAmount}
                  onChange={(e) => setBillAmount(Number(e.target.value))}
                  className="w-full accent-orange-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="text-sm text-zinc-300 mb-2">Ποσοστό Έκπτωσης</div>
                <div className="grid grid-cols-4 gap-2">
                  {[20, 30, 40, 50].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDiscountPercent(d)}
                      className={`py-2.5 rounded-xl font-bold text-sm border transition cursor-pointer ${
                        discountPercent === d
                          ? "bg-orange-500 border-orange-500 text-white"
                          : "bg-[#09090B] border-zinc-800 text-zinc-300 hover:border-zinc-600"
                      }`}
                    >
                      -{d}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#09090B] border border-zinc-800 rounded-3xl p-6 space-y-4">
              <div className="flex justify-between text-xs border-b border-dashed border-zinc-800 pb-3">
                <span className="text-orange-400 font-bold">● QR + Κωδικός Ενεργός</span>
                <span className="font-mono text-zinc-500">#{mockupCode}</span>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-zinc-400">
                  <span>Αρχικό Σύνολο:</span>
                  <span className="text-white font-semibold">{formatEuro(billAmount)}</span>
                </div>
                <div className="flex justify-between text-orange-400 font-semibold">
                  <span>Έκπτωση (-{discountPercent}%):</span>
                  <span>-{formatEuro(savedAmount)}</span>
                </div>
              </div>
              <div className="bg-zinc-900 border border-orange-500/40 rounded-2xl p-4 flex justify-between items-center">
                <span className="font-bold text-zinc-200">Τελικό Ποσό:</span>
                <span className="font-black text-3xl text-orange-500">{formatEuro(finalAmount)}</span>
              </div>
              <p className="text-center text-xs text-zinc-400">
                Εξοικονομείτε <strong className="text-orange-400">{formatEuro(savedAmount)}</strong> σε 1 επίσκεψη!
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-[#09090B] border-t border-zinc-800 py-8 text-center text-xs text-zinc-500">
        © 2026 Boost Out • Eat · Drink · Save — Off-Peak Discounts
      </footer>
    </div>
  );
}