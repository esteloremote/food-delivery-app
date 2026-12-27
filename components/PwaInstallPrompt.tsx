"use client";

import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "boostout_pwa_dismissed_at";
const DISMISS_DAYS = 7;

export function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showAndroidBanner, setShowAndroidBanner] = useState(false);
  const [showIosBanner, setShowIosBanner] = useState(false);
  const [showIosGuideModal, setShowIosGuideModal] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // 1. Καταχώριση Service Worker (απαραίτητο για Android install prompt)
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((err) => {
        console.warn("SW registration skipped:", err);
      });
    }

    // 2. Αν τρέχει ήδη ως εγκατεστημένη εφαρμογή, δεν δείχνουμε τίποτα
    const nav = window.navigator as Navigator & { standalone?: boolean };
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      nav.standalone === true;
    if (isStandalone) return;

    // 3. Αν το έκλεισε πρόσφατα ο χρήστης, σεβόμαστε την επιλογή του για 7 μέρες
    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || "0");
    if (
      dismissedAt &&
      Date.now() - dismissedAt < DISMISS_DAYS * 24 * 60 * 60 * 1000
    ) {
      return;
    }

    const ua = window.navigator.userAgent || "";
    const isIos =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);

    if (isIos) {
      // Έλεγχος αν είναι Safari (σε Chrome/Instagram στο iOS πρέπει να ανοίξει σε Safari)
      const isCriOS = /CriOS|FxiOS|EdgiOS|Instagram|FBAN|FBAV/i.test(ua);
      setIsIosSafari(!isCriOS);
      setShowIosBanner(true);
      return;
    }

    if (isAndroid) {
      const handleBeforeInstallPrompt = (e: Event) => {
        e.preventDefault();
        setDeferredPrompt(e as BeforeInstallPromptEvent);
        setShowAndroidBanner(true);
      };

      const handleAppInstalled = () => {
        setShowAndroidBanner(false);
        setDeferredPrompt(null);
      };

      window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.addEventListener("appinstalled", handleAppInstalled);

      return () => {
        window.removeEventListener(
          "beforeinstallprompt",
          handleBeforeInstallPrompt
        );
        window.removeEventListener("appinstalled", handleAppInstalled);
      };
    }
  }, []);

  const handleDismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setShowAndroidBanner(false);
    setShowIosBanner(false);
    setShowIosGuideModal(false);
  };

  const handleAndroidInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setShowAndroidBanner(false);
    } else {
      handleDismiss();
    }
    setDeferredPrompt(null);
  };

  if (!showAndroidBanner && !showIosBanner) return null;

  return (
    <>
      {/* Μπάρα Εγκατάστασης (πάνω από το Bottom Nav) */}
      <div className="fixed bottom-[78px] left-3 right-3 z-40 max-w-md mx-auto">
        <div className="bg-[#18181B]/95 backdrop-blur-md border border-[#FF6D00]/60 rounded-2xl p-3 shadow-[0_12px_40px_rgba(0,0,0,0.7)] flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/icon-192.png"
            alt="Boost Out"
            className="w-11 h-11 rounded-xl border border-[#2A2A2E] shrink-0 object-cover"
          />

          <div className="flex-1 min-w-0">
            <div className="text-xs font-extrabold text-white truncate">
              Εγκατάσταση Boost Out
            </div>
            <div className="text-[11px] text-[#9B9BA3] truncate">
              Γρήγορη πρόσβαση από την αρχική οθόνη
            </div>
          </div>

          {showAndroidBanner ? (
            <button
              type="button"
              onClick={handleAndroidInstall}
              className="px-3.5 py-2 rounded-xl bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-xs shrink-0 cursor-pointer transition"
            >
              Εγκατάσταση
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowIosGuideModal(true)}
              className="px-3.5 py-2 rounded-xl bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-xs shrink-0 cursor-pointer transition"
            >
              Προσθήκη
            </button>
          )}

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Κλείσιμο"
            className="text-[#9B9BA3] hover:text-white text-sm px-1 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Modal Οδηγιών για iOS (Safari) */}
      {showIosGuideModal && (
        <div
          onClick={() => setShowIosGuideModal(false)}
          className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-6 max-w-sm w-full space-y-4"
          >
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icons/apple-touch-icon.png"
                alt="Boost Out"
                className="w-12 h-12 rounded-2xl border border-[#2A2A2E]"
              />
              <div className="flex-1">
                <h3 className="text-base font-extrabold text-white">
                  Πρόσθεσε το Boost Out
                </h3>
                <p className="text-xs text-[#9B9BA3]">
                  Εγκατάσταση στο iPhone σε 2 κινήσεις
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuideModal(false)}
                className="text-[#9B9BA3] hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            {!isIosSafari && (
              <div className="p-3 rounded-xl bg-[#FF6D00]/15 border border-[#FF6D00]/40 text-xs text-white">
                ⚠️ Άνοιξε πρώτα τη σελίδα στο <strong>Safari</strong> για να
                εμφανιστεί η επιλογή εγκατάστασης.
              </div>
            )}

            <ol className="space-y-3 text-xs text-[#D4D4D8]">
              <li className="flex items-start gap-3 bg-[#0A0A0C] border border-[#2A2A2E] rounded-2xl p-3">
                <span className="w-6 h-6 rounded-full bg-[#FF6D00] text-black font-extrabold grid place-items-center shrink-0">
                  1
                </span>
                <span>
                  Πάτα το κουμπί <strong>Κοινοποίηση</strong>{" "}
                  <span className="inline-block px-1.5 py-0.5 rounded bg-[#18181B] border border-[#2A2A2E] font-mono text-[11px]">
                    ↑
                  </span>{" "}
                  στο κάτω μέρος του Safari.
                </span>
              </li>
              <li className="flex items-start gap-3 bg-[#0A0A0C] border border-[#2A2A2E] rounded-2xl p-3">
                <span className="w-6 h-6 rounded-full bg-[#FF6D00] text-black font-extrabold grid place-items-center shrink-0">
                  2
                </span>
                <span>
                  Κύλισε προς τα κάτω και πάτα{" "}
                  <strong className="text-white">
                    «Προσθήκη στην οθόνη Αφετηρίας»
                  </strong>{" "}
                  και μετά <strong>«Προσθήκη»</strong>.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={handleDismiss}
              className="w-full py-3 rounded-[14px] bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold text-sm cursor-pointer"
            >
              Το κατάλαβα
            </button>
          </div>
        </div>
      )}
    </>
  );
}