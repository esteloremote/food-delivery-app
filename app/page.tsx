"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";

const TICKER_ITEMS = [
  { text: "☕ Πρωινός καφές", badge: "έως -50%" },
  { text: "🥐 Brunch", badge: "έως -50%" },
  { text: "🍝 Μεσημεριανό", badge: "έως -50%" },
  { text: "🍣 Sushi", badge: "έως -50%" },
  { text: "🍷 Ποτό το απόγευμα", badge: "έως -50%" },
  { text: "🍸 Κοκτέιλ", badge: "έως -50%" },
  { text: "🍕 Πίτσα με την παρέα", badge: "έως -50%" },
  { text: "🏪 Έχεις μαγαζί; Γίνε από τα πρώτα", badge: "6 μήνες δωρεάν" },
];

export default function BoostOutLandingPage() {
  const [faqTab, setFaqTab] = useState<"c" | "b">("c");
  const [signupModalOpen, setSignupModalOpen] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);

  // Κυλιόμενη μπάρα προσφορών που επιταχύνει με το scroll
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    let x = 0;
    let boost = 0;
    let lastY = window.scrollY;
    let rafId = 0;

    const onScroll = () => {
      boost += Math.abs(window.scrollY - lastY) * 0.6;
      lastY = window.scrollY;
    };

    window.addEventListener("scroll", onScroll, { passive: true });

    const step = () => {
      x -= 0.6 + boost;
      boost *= 0.9;
      const half = track.scrollWidth / 2;
      if (half > 0 && -x >= half) {
        x += half;
      }
      track.style.transform = `translateX(${x}px)`;
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);

    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(rafId);
    };
  }, []);

  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL || "https://boostout.estelo.eu";

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] antialiased selection:bg-[#FE6E00] selection:text-[#09090B] scroll-smooth">
      {/* 1. ΜΕΝΟΥ */}
      <nav className="sticky top-0 z-20 bg-[#09090B]/85 backdrop-blur-md border-b border-[#27272A]">
        <div className="max-w-[1180px] mx-auto px-[18px] md:px-7 h-[88px] flex items-center gap-3 md:gap-7">
          <Link href="/" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Boost Out · Eat · Drink · Save"
              className="h-[60px] md:h-[74px] w-auto rounded-[10px] block"
            />
          </Link>

          <div className="hidden lg:flex items-center gap-[26px] text-[15px] text-[#A1A1AA] pl-6 border-l border-[#27272A]">
            <Link href="/explore" className="hover:text-[#FAFAFA] transition">
              Προσφορές
            </Link>
            <a href="#how" className="hover:text-[#FAFAFA] transition">
              Πώς λειτουργεί
            </a>
            <a href="#faq" className="hover:text-[#FAFAFA] transition">
              Συχνές ερωτήσεις
            </a>
          </div>

          <div className="ml-auto flex items-center gap-2.5">
            <Link
              href="/merchant/apply"
              className="hidden md:inline-block px-6 py-3 rounded-full border border-[#27272A] hover:border-[#FE6E00] text-[#FAFAFA] font-bold text-[14px] tracking-[0.04em] uppercase transition"
            >
              Για επιχειρήσεις
            </Link>
            <Link
              href="/explore"
              className="inline-block px-3.5 py-2.5 md:px-6 md:py-3 rounded-full bg-[#FE6E00] hover:bg-[#F05100] text-[#09090B] font-bold text-[12px] md:text-[14px] tracking-[0.04em] uppercase transition"
            >
              Άνοιξε την εφαρμογή
            </Link>
          </div>
        </div>
      </nav>

      {/* 2. ΚΕΝΤΡΙΚΟ ΜΗΝΥΜΑ (HERO) */}
      <header className="pt-16 md:pt-20 pb-10">
        <div className="max-w-[1180px] mx-auto px-[18px] md:px-7 grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-12 lg:gap-14 items-center">
          <div className="min-w-0">
            <span className="inline-block text-[#FF8B1A] bg-[#FE6E00]/15 border border-[#FE6E00]/35 px-3.5 py-1.5 rounded-full text-[12px] font-bold tracking-[0.08em] uppercase">
              Eat · Drink · Save
            </span>

            <h1 className="mt-[22px] text-[44px] sm:text-[52px] lg:text-[68px] leading-[1.02] font-medium tracking-[-0.03em]">
              Βγες πιο συχνά
              <br />
              <em className="not-italic text-[#FE6E00]">Πλήρωσε λιγότερο</em>
            </h1>

            <p className="mt-6 mb-8 text-[17px] md:text-[20px] text-[#D4D4D8] max-w-[520px] leading-relaxed">
              Έως 50% έκπτωση στον λογαριασμό σε εστιατόρια, καφέ και μπαρ της
              πόλης σου.
            </p>

            <div className="flex items-center gap-7 flex-wrap">
              <div>
                <Link
                  href="/explore"
                  className="inline-block px-6 py-3 rounded-full bg-[#FE6E00] hover:bg-[#F05100] text-[#09090B] font-bold text-[14px] tracking-[0.04em] uppercase transition"
                >
                  Ξεκίνα δωρεάν
                </Link>

                <div className="flex gap-3 mt-[18px] flex-wrap">
                  <Link
                    href="/explore"
                    className="border border-[#27272A] hover:border-[#FE6E00] bg-black rounded-[10px] px-3.5 py-[7px] text-[12px] leading-[1.2] text-[#A1A1AA] whitespace-nowrap transition"
                  >
                    Σύντομα στο
                    <b className="block text-white text-[15px]">App Store</b>
                  </Link>
                  <Link
                    href="/explore"
                    className="border border-[#27272A] hover:border-[#FE6E00] bg-black rounded-[10px] px-3.5 py-[7px] text-[12px] leading-[1.2] text-[#A1A1AA] whitespace-nowrap transition"
                  >
                    Σύντομα στο
                    <b className="block text-white text-[15px]">Google Play</b>
                  </Link>
                </div>
              </div>

              <div className="hidden lg:flex items-center gap-3.5 border border-[#FE6E00]/45 bg-[#18181B] rounded-[18px] p-3 pr-4">
                <div className="bg-white rounded-[10px] p-1.5 leading-none">
                  <QRCodeSVG
                    value={`${appOrigin.replace(/\/$/, "")}/explore`}
                    size={96}
                    bgColor="#ffffff"
                    fgColor="#000000"
                  />
                </div>
                <p className="m-0 text-[14px] text-[#D4D4D8] max-w-[125px] leading-[1.35]">
                  <b className="text-[#FF8B1A] block">Σκάναρε με το κινητό</b>
                  και άνοιξε την εφαρμογή
                </p>
              </div>
            </div>
          </div>

          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="https://images.unsplash.com/photo-1600891964599-f61ba0e24092?auto=format&fit=crop&w=1000&q=80"
              alt="Τραπέζι γεμάτο πιάτα για παρέα"
              className="w-full aspect-square object-cover rounded-[28px] block"
            />
            <div className="absolute left-3 top-3 lg:-left-11 lg:top-10 bg-white text-[#111] rounded-2xl px-[18px] py-4 shadow-[0_20px_50px_rgba(0,0,0,0.5)] min-w-[170px]">
              <small className="text-[13px] block">Κέρδισες</small>
              <div className="text-[38px] font-medium leading-tight my-0.5 mb-1.5">
                €18
              </div>
              <span className="inline-block bg-[#FFE7D1] text-[#B33F00] font-bold text-[13px] px-2 py-0.5 rounded-md">
                -30%
              </span>
              <span className="text-[13px] text-[#71717A] ml-1.5">
                λογαριασμός €60
              </span>
            </div>
          </div>
        </div>

        {/* TICKER */}
        <div className="border-y border-[#27272A] overflow-hidden py-[18px] mt-10">
          <div
            ref={trackRef}
            className="flex gap-11 whitespace-nowrap w-max will-change-transform"
          >
            {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
              <span key={idx} className="text-[#D4D4D8] text-[17px]">
                {item.text}
                <b className="text-[#FE6E00] ml-2">{item.badge}</b>
              </span>
            ))}
          </div>
        </div>
      </header>

      {/* 3. ΠΩΣ ΛΕΙΤΟΥΡΓΕΙ */}
      <section id="how" className="py-16">
        <div className="max-w-[1180px] mx-auto px-[18px] md:px-7">
          <div className="text-center mb-14">
            <span className="inline-block text-[#FF8B1A] bg-[#FE6E00]/15 border border-[#FE6E00]/35 px-3.5 py-1.5 rounded-full text-[12px] font-bold tracking-[0.08em] uppercase">
              Πώς λειτουργεί
            </span>
            <h2 className="mt-[18px] mb-3.5 mx-auto max-w-[760px] text-[30px] md:text-[36px] leading-[1.12] font-semibold tracking-[-0.02em]">
              Ολοκλήρωσε την κράτησή σου και πάρε την έκπτωσή σου σε μόλις
              3&nbsp;βήματα
            </h2>
            <p className="text-[#A1A1AA] text-[16px]">
              Χωρίς κουπόνια, χωρίς τηλεφωνήματα.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Βήμα 1 */}
            <div className="bg-[#18181B] border border-[#27272A] rounded-3xl overflow-hidden">
              <div
                className="h-[230px] overflow-hidden leading-none"
                role="img"
                aria-label="Χάρτης με προσφορές κοντά σου"
              >
                <svg
                  viewBox="0 0 400 230"
                  preserveAspectRatio="xMidYMid slice"
                  className="w-full h-[230px]"
                >
                  <rect width="400" height="230" fill="#141417" />
                  <path
                    d="M-10 60 C80 70 140 30 230 50 S360 90 410 70"
                    stroke="#26262B"
                    strokeWidth="14"
                    fill="none"
                  />
                  <path
                    d="M-10 170 C90 150 170 190 260 165 S370 140 410 160"
                    stroke="#26262B"
                    strokeWidth="10"
                    fill="none"
                  />
                  <path
                    d="M120 -10 C110 60 150 120 130 240"
                    stroke="#26262B"
                    strokeWidth="10"
                    fill="none"
                  />
                  <path
                    d="M290 -10 C300 70 260 150 300 240"
                    stroke="#26262B"
                    strokeWidth="8"
                    fill="none"
                  />
                  <path
                    d="M0 110 L400 120 M60 0 L40 230 M210 0 L220 230 M350 0 L360 230"
                    stroke="#1E1E22"
                    strokeWidth="4"
                  />
                  <circle
                    cx="200"
                    cy="125"
                    r="46"
                    fill="rgba(254,110,0,.08)"
                    stroke="rgba(254,110,0,.35)"
                    strokeDasharray="4 4"
                  />
                  <circle
                    cx="200"
                    cy="125"
                    r="7"
                    fill="#3B82F6"
                    stroke="#fff"
                    strokeWidth="3"
                  />
                  <g
                    fontFamily="-apple-system,Segoe UI,Roboto,Arial,sans-serif"
                    fontWeight="800"
                    fontSize="13"
                    textAnchor="middle"
                  >
                    <g transform="translate(95,70)">
                      <rect x="-26" y="-34" width="52" height="24" rx="12" fill="#FE6E00" />
                      <text y="-17" fill="#09090B">-30%</text>
                      <path d="M0 0 L-7 -11 L7 -11Z" fill="#FE6E00" />
                    </g>
                    <g transform="translate(265,95)">
                      <rect x="-26" y="-34" width="52" height="24" rx="12" fill="#FE6E00" />
                      <text y="-17" fill="#09090B">-40%</text>
                      <path d="M0 0 L-7 -11 L7 -11Z" fill="#FE6E00" />
                    </g>
                    <g transform="translate(170,195)">
                      <rect x="-26" y="-34" width="52" height="24" rx="12" fill="#FE6E00" />
                      <text y="-17" fill="#09090B">-20%</text>
                      <path d="M0 0 L-7 -11 L7 -11Z" fill="#FE6E00" />
                    </g>
                    <g transform="translate(340,190)">
                      <rect x="-26" y="-34" width="52" height="24" rx="12" fill="#FF8B1A" />
                      <text y="-17" fill="#09090B">-50%</text>
                      <path d="M0 0 L-7 -11 L7 -11Z" fill="#FF8B1A" />
                    </g>
                  </g>
                </svg>
              </div>
              <div className="p-6">
                <div className="w-[34px] h-[34px] rounded-[10px] bg-[#FE6E00] text-[#09090B] grid place-items-center font-extrabold mb-3.5">
                  1
                </div>
                <h3 className="text-[21px] font-semibold mb-1.5">
                  Βρες προσφορά
                </h3>
                <p className="text-[#A1A1AA]">
                  Δες στον χάρτη ή στη λίστα τα μαγαζιά κοντά σου με live
                  εκπτώσεις έως και 50%.
                </p>
              </div>
            </div>

            {/* Βήμα 2 */}
            <div className="bg-[#18181B] border border-[#27272A] rounded-3xl overflow-hidden">
              <div
                className="h-[230px] overflow-hidden leading-none"
                role="img"
                aria-label="Κράτηση στο κινητό με QR και κωδικό"
              >
                <svg
                  viewBox="0 0 400 230"
                  preserveAspectRatio="xMidYMid slice"
                  className="w-full h-[230px]"
                  fontFamily="-apple-system,Segoe UI,Roboto,Arial,sans-serif"
                >
                  <rect width="400" height="230" fill="#141417" />
                  <circle cx="200" cy="120" r="120" fill="rgba(254,110,0,.06)" />
                  <rect
                    x="130"
                    y="20"
                    width="140"
                    height="240"
                    rx="22"
                    fill="#09090B"
                    stroke="#3F3F46"
                    strokeWidth="2"
                  />
                  <rect x="182" y="28" width="36" height="6" rx="3" fill="#27272A" />
                  <text x="145" y="58" fill="#A1A1AA" fontSize="10">
                    Κράτηση
                  </text>
                  <rect x="214" y="47" width="44" height="16" rx="8" fill="#FE6E00" />
                  <text
                    x="236"
                    y="59"
                    fill="#09090B"
                    fontSize="9"
                    fontWeight="800"
                    textAnchor="middle"
                  >
                    -30%
                  </text>
                  <text x="145" y="80" fill="#FAFAFA" fontSize="12" fontWeight="700">
                    2 άτομα · 20:30
                  </text>
                  <rect x="160" y="88" width="80" height="80" rx="8" fill="#FAFAFA" />
                  <rect x="179" y="96" width="9" height="9" fill="#09090B" />
                  <rect x="190" y="96" width="9" height="9" fill="#09090B" />
                  <rect x="201" y="96" width="9" height="9" fill="#09090B" />
                  <rect x="212" y="96" width="9" height="9" fill="#09090B" />
                  <rect x="168" y="107" width="9" height="9" fill="#09090B" />
                  <rect x="179" y="107" width="9" height="9" fill="#09090B" />
                  <rect x="190" y="107" width="9" height="9" fill="#09090B" />
                  <rect x="201" y="107" width="9" height="9" fill="#09090B" />
                  <rect x="223" y="107" width="9" height="9" fill="#09090B" />
                  <rect x="168" y="118" width="9" height="9" fill="#09090B" />
                  <rect x="179" y="118" width="9" height="9" fill="#09090B" />
                  <rect x="190" y="118" width="9" height="9" fill="#09090B" />
                  <rect x="212" y="118" width="9" height="9" fill="#09090B" />
                  <rect x="223" y="118" width="9" height="9" fill="#09090B" />
                  <rect x="168" y="129" width="9" height="9" fill="#09090B" />
                  <rect x="179" y="129" width="9" height="9" fill="#09090B" />
                  <rect x="201" y="129" width="9" height="9" fill="#09090B" />
                  <rect x="212" y="129" width="9" height="9" fill="#09090B" />
                  <rect x="223" y="129" width="9" height="9" fill="#09090B" />
                  <rect x="168" y="140" width="9" height="9" fill="#09090B" />
                  <rect x="190" y="140" width="9" height="9" fill="#09090B" />
                  <rect x="201" y="140" width="9" height="9" fill="#09090B" />
                  <rect x="212" y="140" width="9" height="9" fill="#09090B" />
                  <rect x="223" y="140" width="9" height="9" fill="#09090B" />
                  <rect x="179" y="151" width="9" height="9" fill="#09090B" />
                  <rect x="190" y="151" width="9" height="9" fill="#09090B" />
                  <rect x="201" y="151" width="9" height="9" fill="#09090B" />
                  <rect x="212" y="151" width="9" height="9" fill="#09090B" />
                  <text
                    x="200"
                    y="196"
                    fill="#FAFAFA"
                    fontSize="18"
                    fontWeight="800"
                    textAnchor="middle"
                    letterSpacing="4"
                  >
                    583214
                  </text>
                </svg>
              </div>
              <div className="p-6">
                <div className="w-[34px] h-[34px] rounded-[10px] bg-[#FE6E00] text-[#09090B] grid place-items-center font-extrabold mb-3.5">
                  2
                </div>
                <h3 className="text-[21px] font-semibold mb-1.5">
                  Κράτησε διακριτικά
                </h3>
                <p className="text-[#A1A1AA]">
                  Διαλέγεις μόνο άτομα και ώρα. Το μαγαζί δεν βλέπει το όνομα ή
                  το τηλέφωνό σου. Παίρνεις QR και 6ψήφιο κωδικό.
                </p>
              </div>
            </div>

            {/* Βήμα 3 */}
            <div className="bg-[#18181B] border border-[#27272A] rounded-3xl overflow-hidden">
              <div
                className="h-[230px] overflow-hidden leading-none"
                role="img"
                aria-label="Απόδειξη με την έκπτωση"
              >
                <svg
                  viewBox="0 0 400 230"
                  preserveAspectRatio="xMidYMid slice"
                  className="w-full h-[230px]"
                  fontFamily="-apple-system,Segoe UI,Roboto,Arial,sans-serif"
                >
                  <rect width="400" height="230" fill="#141417" />
                  <circle cx="200" cy="120" r="120" fill="rgba(254,110,0,.06)" />
                  <path
                    d="M110 22 H290 V200 l-10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8Z"
                    fill="#FAFAFA"
                  />
                  <text
                    x="200"
                    y="48"
                    fill="#09090B"
                    fontSize="12"
                    fontWeight="800"
                    textAnchor="middle"
                  >
                    ΛΟΓΑΡΙΑΣΜΟΣ
                  </text>
                  <line
                    x1="124"
                    y1="60"
                    x2="276"
                    y2="60"
                    stroke="#D4D4D8"
                    strokeDasharray="3 3"
                  />
                  <text x="124" y="82" fill="#52525B" fontSize="11">
                    Σύνολο
                  </text>
                  <text
                    x="276"
                    y="82"
                    fill="#52525B"
                    fontSize="11"
                    textAnchor="end"
                  >
                    €60,00
                  </text>
                  <text
                    x="124"
                    y="104"
                    fill="#F05100"
                    fontSize="11"
                    fontWeight="700"
                  >
                    Έκπτωση -30%
                  </text>
                  <text
                    x="276"
                    y="104"
                    fill="#F05100"
                    fontSize="11"
                    fontWeight="700"
                    textAnchor="end"
                  >
                    -€18,00
                  </text>
                  <line
                    x1="124"
                    y1="118"
                    x2="276"
                    y2="118"
                    stroke="#D4D4D8"
                    strokeDasharray="3 3"
                  />
                  <text
                    x="124"
                    y="142"
                    fill="#09090B"
                    fontSize="12"
                    fontWeight="800"
                  >
                    Πληρώνεις
                  </text>
                  <text
                    x="276"
                    y="142"
                    fill="#09090B"
                    fontSize="15"
                    fontWeight="800"
                    textAnchor="end"
                  >
                    €42,00
                  </text>
                  <rect x="140" y="158" width="120" height="24" rx="12" fill="#FE6E00" />
                  <text
                    x="200"
                    y="174"
                    fill="#09090B"
                    fontSize="11"
                    fontWeight="800"
                    textAnchor="middle"
                  >
                    ✓ Επιβεβαιώθηκε
                  </text>
                </svg>
              </div>
              <div className="p-6">
                <div className="w-[34px] h-[34px] rounded-[10px] bg-[#FE6E00] text-[#09090B] grid place-items-center font-extrabold mb-3.5">
                  3
                </div>
                <h3 className="text-[21px] font-semibold mb-1.5">
                  Απόλαυσε και κέρδισε
                </h3>
                <p className="text-[#A1A1AA]">
                  Δείχνεις τον κωδικό στο μαγαζί και η έκπτωση μπαίνει κατευθείαν
                  στον λογαριασμό σου.
                </p>
              </div>
            </div>
          </div>

          {/* 3 Χαρακτηριστικά */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
            <div className="border border-[#27272A] rounded-3xl p-5 flex items-center justify-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#FE6E00] grid place-items-center shrink-0">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#09090B"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="M9 12l2 2 4-4" />
                </svg>
              </div>
              <h3 className="text-[19px] font-semibold">Διακριτική κράτηση</h3>
            </div>

            <div className="border border-[#27272A] rounded-3xl p-5 flex items-center justify-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#FE6E00] grid place-items-center shrink-0">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#09090B"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                >
                  <path
                    d="M14 1.5 5 13.2h6.2L9.8 22.5 19 10.4h-6.3L14 1.5z"
                    fill="#09090B"
                  />
                </svg>
              </div>
              <h3 className="text-[19px] font-semibold">Άμεση έκπτωση</h3>
            </div>

            <div className="border border-[#27272A] rounded-3xl p-5 flex items-center justify-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#FE6E00] grid place-items-center shrink-0">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#09090B"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 6v6l4 2" />
                </svg>
              </div>
              <h3 className="text-[19px] font-semibold">Από πρωινό ως ποτό</h3>
            </div>
          </div>
        </div>
      </section>

      {/* 4. ΚΕΡΔΙΖΟΥΝ ΟΛΟΙ */}
      <section className="py-16 bg-gradient-to-b from-[#0F0F12] to-[#09090B]">
        <div className="max-w-[1180px] mx-auto px-[18px] md:px-7">
          <div className="text-center mb-12">
            <span className="inline-block text-[#FF8B1A] bg-[#FE6E00]/15 border border-[#FE6E00]/35 px-3.5 py-1.5 rounded-full text-[12px] font-bold tracking-[0.08em] uppercase">
              Κερδίζουν όλοι
            </span>
            <h2 className="mt-[18px] text-[34px] md:text-[44px] leading-[1.1] font-semibold tracking-[-0.02em]">
              Εσύ πληρώνεις λιγότερο. Το μαγαζί γεμίζει.
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-14 items-center">
            <div className="grid grid-cols-2 gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=700&q=80"
                alt="Πιάτο φαγητού σε τραπέζι"
                className="rounded-[22px] h-[260px] md:h-[300px] w-full object-cover"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=700&q=80"
                alt="Φλιτζάνι καφέ"
                className="rounded-[22px] h-[260px] md:h-[300px] w-full object-cover mt-12"
              />
            </div>

            <div className="grid gap-4">
              <div className="flex gap-4 bg-[#18181B] border border-[#27272A] rounded-[20px] p-5">
                <div className="w-11 h-11 rounded-xl bg-[#FE6E00] grid place-items-center shrink-0">
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#09090B"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
                  </svg>
                </div>
                <div>
                  <h4 className="text-[17px] font-semibold">
                    Για καταναλωτές
                  </h4>
                  <p className="text-[#A1A1AA] text-[15px] mt-0.5">
                    Εκπτώσεις έως 50%, διακριτικά, χωρίς δέσμευση.
                  </p>
                </div>
              </div>

              <div className="flex gap-4 bg-[#18181B] border border-[#27272A] rounded-[20px] p-5">
                <div className="w-11 h-11 rounded-xl bg-[#FE6E00] grid place-items-center shrink-0">
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#09090B"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 9l1.5-5h15L21 9" />
                    <path d="M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z" />
                    <path d="M5 13v8h14v-8" />
                  </svg>
                </div>
                <div>
                  <h4 className="text-[17px] font-semibold">Για επιχειρήσεις</h4>
                  <p className="text-[#A1A1AA] text-[15px] mt-0.5">
                    Ενεργοποιείς προσφορά με 2 κλικ, μόνο όταν θέλεις.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. ΣΥΧΝΕΣ ΕΡΩΤΗΣΕΙΣ (FAQ) */}
      <section id="faq" className="py-16">
        <div className="max-w-[820px] mx-auto px-[18px] md:px-7">
          <div className="text-center mb-7">
            <span className="inline-block text-[#FF8B1A] bg-[#FE6E00]/15 border border-[#FE6E00]/35 px-3.5 py-1.5 rounded-full text-[12px] font-bold tracking-[0.08em] uppercase">
              FAQ
            </span>
            <h2 className="mt-[18px] text-[34px] md:text-[44px] leading-[1.1] font-semibold tracking-[-0.02em]">
              Συχνές ερωτήσεις
            </h2>

            <div className="inline-flex gap-1.5 mt-6 p-1.5 border border-[#27272A] rounded-full bg-[#18181B]">
              <button
                type="button"
                onClick={() => setFaqTab("c")}
                className={`px-5 py-2.5 rounded-full font-bold text-[15px] transition cursor-pointer ${
                  faqTab === "c"
                    ? "bg-[#FE6E00] text-[#09090B]"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                Για καταναλωτές
              </button>
              <button
                type="button"
                onClick={() => setFaqTab("b")}
                className={`px-5 py-2.5 rounded-full font-bold text-[15px] transition cursor-pointer ${
                  faqTab === "b"
                    ? "bg-[#FE6E00] text-[#09090B]"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                Για επιχειρήσεις
              </button>
            </div>
          </div>

          {faqTab === "c" ? (
            <div>
              <details
                open
                className="group border-b border-[#27272A] py-[22px]"
              >
                <summary className="cursor-pointer text-[19px] font-semibold list-none flex justify-between items-center gap-4">
                  <span>Πώς παίρνω την έκπτωση;</span>
                  <span className="text-[#FE6E00] text-2xl leading-none group-open:hidden">
                    +
                  </span>
                  <span className="text-[#FE6E00] text-2xl leading-none hidden group-open:inline">
                    –
                  </span>
                </summary>
                <p className="text-[#A1A1AA] mt-2.5">
                  Κάνεις κράτηση στο app. Πριν παραγγείλεις, δείξε τον κωδικό
                  σου στο μαγαζί. Η απόδειξή σου θα έρθει στο τραπέζι με το
                  μειωμένο ποσό της έκπτωσης. Πληρώνεις μόνο το μειωμένο ποσό.
                </p>
              </details>

              <details className="group border-b border-[#27272A] py-[22px]">
                <summary className="cursor-pointer text-[19px] font-semibold list-none flex justify-between items-center gap-4">
                  <span>Βλέπει το μαγαζί το όνομά μου;</span>
                  <span className="text-[#FE6E00] text-2xl leading-none group-open:hidden">
                    +
                  </span>
                  <span className="text-[#FE6E00] text-2xl leading-none hidden group-open:inline">
                    –
                  </span>
                </summary>
                <p className="text-[#A1A1AA] mt-2.5">
                  Όχι. Το μαγαζί βλέπει μόνο τον αριθμό ατόμων, την ώρα άφιξης
                  και τον κωδικό σου. Το email σου χρησιμοποιείται μόνο για τον
                  λογαριασμό σου στο app.
                </p>
              </details>

              <details className="group border-b border-[#27272A] py-[22px]">
                <summary className="cursor-pointer text-[19px] font-semibold list-none flex justify-between items-center gap-4">
                  <span>Τι κάνω όταν φτάσω στο μαγαζί;</span>
                  <span className="text-[#FE6E00] text-2xl leading-none group-open:hidden">
                    +
                  </span>
                  <span className="text-[#FE6E00] text-2xl leading-none hidden group-open:inline">
                    –
                  </span>
                </summary>
                <p className="text-[#A1A1AA] mt-2.5">
                  Φτάνεις στην ώρα που διάλεξες και λες ότι έχεις κράτηση Boost
                  Out. Δείχνεις το QR ή τον 6ψήφιο κωδικό και το μαγαζί τον
                  επιβεβαιώνει από το app του.
                </p>
              </details>

              <details className="group border-b border-[#27272A] py-[22px]">
                <summary className="cursor-pointer text-[19px] font-semibold list-none flex justify-between items-center gap-4">
                  <span>Πόσο κοστίζει;</span>
                  <span className="text-[#FE6E00] text-2xl leading-none group-open:hidden">
                    +
                  </span>
                  <span className="text-[#FE6E00] text-2xl leading-none hidden group-open:inline">
                    –
                  </span>
                </summary>
                <p className="text-[#A1A1AA] mt-2.5">
                  Κατέβασε τώρα την εφαρμογή και απόλαυσε τους 3 πρώτους μήνες
                  εντελώς δωρεάν, με απεριόριστες κρατήσεις. Μετά, έχεις 3
                  δωρεάν κρατήσεις κάθε μήνα. Θες περισσότερες; Με €2,99 τον
                  μήνα βγαίνεις όσο συχνά θέλεις. Ακύρωση όποτε θέλεις.
                </p>
              </details>
            </div>
          ) : (
            <div>
              <details
                open
                className="group border-b border-[#27272A] py-[22px]"
              >
                <summary className="cursor-pointer text-[19px] font-semibold list-none flex justify-between items-center gap-4">
                  <span>Πώς μπορώ να κάνω εγγραφή;</span>
                  <span className="text-[#FE6E00] text-2xl leading-none group-open:hidden">
                    +
                  </span>
                  <span className="text-[#FE6E00] text-2xl leading-none hidden group-open:inline">
                    –
                  </span>
                </summary>
                <p className="text-[#A1A1AA] mt-2.5">
                  Πατάς «Για επιχειρήσεις» πάνω δεξιά και συμπληρώνεις μια
                  σύντομη φόρμα με τα στοιχεία του καταστήματός σου. Μόλις
                  ενεργοποιηθεί ο λογαριασμός σου, δημιουργείς την πρώτη σου
                  προσφορά από το app.
                </p>
              </details>

              <details className="group border-b border-[#27272A] py-[22px]">
                <summary className="cursor-pointer text-[19px] font-semibold list-none flex justify-between items-center gap-4">
                  <span>Πόσο κοστίζει;</span>
                  <span className="text-[#FE6E00] text-2xl leading-none group-open:hidden">
                    +
                  </span>
                  <span className="text-[#FE6E00] text-2xl leading-none hidden group-open:inline">
                    –
                  </span>
                </summary>
                <p className="text-[#A1A1AA] mt-2.5">
                  Οι πρώτοι 6 μήνες είναι εντελώς δωρεάν, χωρίς κάρτα και χωρίς
                  δέσμευση. Μετά διαλέγεις πλάνο:
                </p>
                <ul className="list-disc text-[#A1A1AA] mt-2 ml-5 space-y-1.5">
                  <li>
                    <b className="text-[#FAFAFA]">
                      Μηνιαίο πλάνο: 9,99 € / μήνα.
                    </b>{" "}
                    Μηνιαία χρέωση, χωρίς ετήσια δέσμευση.
                  </li>
                  <li>
                    <b className="text-[#FAFAFA]">
                      Ετήσιο πλάνο: 7,99 € / μήνα.
                    </b>{" "}
                    Σύνολο 95,88 € / έτος, με μία ετήσια πληρωμή.
                  </li>
                </ul>
              </details>

              <details className="group border-b border-[#27272A] py-[22px]">
                <summary className="cursor-pointer text-[19px] font-semibold list-none flex justify-between items-center gap-4">
                  <span>Ποιος αποφασίζει την έκπτωση και τις ώρες;</span>
                  <span className="text-[#FE6E00] text-2xl leading-none group-open:hidden">
                    +
                  </span>
                  <span className="text-[#FE6E00] text-2xl leading-none hidden group-open:inline">
                    –
                  </span>
                </summary>
                <p className="text-[#A1A1AA] mt-2.5">
                  Εσύ. Ενεργοποιείς προσφορά με 2 κλικ, διαλέγεις ποσοστό και
                  χρονικό παράθυρο, και τη σταματάς όποτε θέλεις.
                </p>
              </details>

              <details className="group border-b border-[#27272A] py-[22px]">
                <summary className="cursor-pointer text-[19px] font-semibold list-none flex justify-between items-center gap-4">
                  <span>Πώς επιβεβαιώνω τον πελάτη;</span>
                  <span className="text-[#FE6E00] text-2xl leading-none group-open:hidden">
                    +
                  </span>
                  <span className="text-[#FE6E00] text-2xl leading-none hidden group-open:inline">
                    –
                  </span>
                </summary>
                <p className="text-[#A1A1AA] mt-2.5">
                  Με απλές κινήσεις και χωρίς καθυστερήσεις. Ο πελάτης σού
                  δείχνει το QR ή τον 6ψήφιο κωδικό του και τον επιβεβαιώνεις
                  αμέσως από το app σου.
                </p>
              </details>

              <details className="group border-b border-[#27272A] py-[22px]">
                <summary className="cursor-pointer text-[19px] font-semibold list-none flex justify-between items-center gap-4">
                  <span>Πώς περνάει η έκπτωση στην απόδειξη;</span>
                  <span className="text-[#FE6E00] text-2xl leading-none group-open:hidden">
                    +
                  </span>
                  <span className="text-[#FE6E00] text-2xl leading-none hidden group-open:inline">
                    –
                  </span>
                </summary>
                <p className="text-[#A1A1AA] mt-2.5">
                  Κόβεις την απόδειξη κανονικά, με την έκπτωση ήδη περασμένη. Ο
                  πελάτης πληρώνει το μειωμένο ποσό.
                </p>
              </details>
            </div>
          )}
        </div>
      </section>

      {/* 6. ΚΑΛΕΣΜΑ (CTA) */}
      <section className="py-16">
        <div className="max-w-[1180px] mx-auto px-[18px] md:px-7">
          <div className="rounded-[32px] overflow-hidden grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] bg-[#18181B] border border-[#FE6E00]/40">
            <div className="p-8 sm:p-14 self-center">
              <span className="inline-block text-[#FF8B1A] bg-[#FE6E00]/15 border border-[#FE6E00]/35 px-3.5 py-1.5 rounded-full text-[12px] font-bold tracking-[0.08em] uppercase">
                Δωρεάν
              </span>
              <h2 className="mt-[18px] mb-3.5 text-[34px] md:text-[44px] leading-[1.1] font-semibold tracking-[-0.02em]">
                Το Boost Out, δωρεάν για 3 μήνες
              </h2>
              <p className="text-[#A1A1AA] text-[18px] max-w-[620px] mb-7">
                Βρες την επόμενη έξοδό σου με έκπτωση, απόψε κιόλας.
              </p>
              <button
                type="button"
                onClick={() => setSignupModalOpen(true)}
                className="px-6 py-3 rounded-full bg-[#FE6E00] hover:bg-[#F05100] text-[#09090B] font-bold text-[14px] tracking-[0.04em] uppercase transition cursor-pointer"
              >
                Κάνε εγγραφή
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=900&q=80"
              alt="Βεράντα εστιατορίου δίπλα στη θάλασσα"
              className="h-full w-full object-cover min-h-[280px] lg:min-h-[340px] max-h-[420px]"
            />
          </div>
        </div>
      </section>

      {/* 7. ΥΠΟΣΕΛΙΔΟ (FOOTER) */}
      <footer className="border-t border-[#27272A] pt-14 pb-10 text-[#A1A1AA] text-[14px]">
        <div className="max-w-[1180px] mx-auto px-[18px] md:px-7">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-11 text-center text-[15px]">
            <div>
              <b className="block text-[#FE6E00] text-[19px] mb-1.5">
                Έως 50% έκπτωση
              </b>
              κατευθείαν στον λογαριασμό σου
            </div>
            <div>
              <b className="block text-[#FE6E00] text-[19px] mb-1.5">
                Διακριτική κράτηση
              </b>
              το κατάστημα δεν βλέπει τα στοιχεία σου
            </div>
            <div>
              <b className="block text-[#FE6E00] text-[19px] mb-1.5">
                QR και μοναδικός κωδικός
              </b>
              χωρίς κουπόνια
            </div>
          </div>

          <div className="flex gap-7 flex-wrap items-center">
            <Link href="/">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-diafano.png"
                alt="Boost Out · Eat · Drink · Save"
                className="h-[96px] md:h-[110px] w-auto block"
              />
            </Link>
            <Link href="/explore" className="hover:text-[#FAFAFA] transition">
              Προσφορές
            </Link>
            <a href="#faq" className="hover:text-[#FAFAFA] transition">
              Συχνές ερωτήσεις
            </a>
            <Link
              href="/merchant/apply"
              className="hover:text-[#FAFAFA] transition"
            >
              Για επιχειρήσεις
            </Link>
            <Link href="/login" className="hover:text-[#FAFAFA] transition">
              Σύνδεση
            </Link>
            <span className="ml-auto">© 2026 Boost Out</span>
          </div>
        </div>
      </footer>

      {/* MODAL ΕΠΙΛΟΓΗΣ ΕΓΓΡΑΦΗΣ */}
      {signupModalOpen && (
        <div
          onClick={() => setSignupModalOpen(false)}
          className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-5 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#18181B] border border-[#27272A] rounded-3xl p-8 max-w-[560px] w-full relative"
          >
            <button
              type="button"
              onClick={() => setSignupModalOpen(false)}
              aria-label="Κλείσιμο"
              className="absolute top-3.5 right-4 text-[#A1A1AA] hover:text-white text-3xl leading-none cursor-pointer"
            >
              &times;
            </button>
            <h3 className="text-2xl font-bold mb-1.5">Κάνε εγγραφή</h3>
            <p className="text-[#A1A1AA] mb-5">
              Πώς θες να χρησιμοποιήσεις το Boost Out;
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Link
                href="/login"
                className="block border border-[#27272A] hover:border-[#FE6E00] rounded-[18px] p-5 transition"
              >
                <b className="block text-[17px] mb-1">Θέλω να βγω</b>
                <span className="text-[#A1A1AA] text-[14px]">
                  Βρες προσφορές με έκπτωση κοντά σου
                </span>
              </Link>
              <Link
                href="/merchant/apply"
                className="block border border-[#27272A] hover:border-[#FE6E00] rounded-[18px] p-5 transition"
              >
                <b className="block text-[17px] mb-1">Έχω κατάστημα</b>
                <span className="text-[#A1A1AA] text-[14px]">
                  Γράψε το κατάστημά σου και φέρε περισσότερους πελάτες
                </span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}