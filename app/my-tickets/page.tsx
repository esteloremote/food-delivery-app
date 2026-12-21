"use client";

import { useRouter } from "next/navigation";
import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import {
  collection,
  query,
  where,
  onSnapshot,
  doc,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { elDateToIso, getTodayIsoDate } from "@/lib/schedule";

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
  status: "confirmed" | "used" | "checked_in" | "cancelled";
  createdAt?: { toMillis?: () => number };
}

export default function MyTicketsPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [tickets, setTickets] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [authChecked, setAuthChecked] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setCurrentUser(null);
        setTickets([]);
        setLoading(false);
        setAuthChecked(true);
        router.replace("/login");
        return;
      }
      setCurrentUser(user);
      setAuthChecked(true);
    });
    return () => unsubAuth();
  }, [router]);

  useEffect(() => {
    if (!currentUser) return;

    const q = query(
      collection(db, "bookings"),
      where("customerId", "==", currentUser.uid)
    );

    const unsub = onSnapshot(q, (snapshot) => {
      const list: BookingRecord[] = [];
      snapshot.forEach((d) => {
        list.push({ id: d.id, ...(d.data() as Omit<BookingRecord, "id">) });
      });
      setTickets(list);
      setLoading(false);
    });

    return () => unsub();
  }, [currentUser]);

  // Ταξινόμηση: Ενεργά πρώτα, μετά Εξαργυρωμένα, μετά Ακυρωμένα (πιο πρόσφατα επάνω)
  const sortedTickets = useMemo(() => {
    const priority = (status: BookingRecord["status"]) => {
      if (status === "confirmed") return 0;
      if (status === "checked_in" || status === "used") return 1;
      return 2;
    };

    return [...tickets].sort((a, b) => {
      const pDiff = priority(a.status) - priority(b.status);
      if (pDiff !== 0) return pDiff;
      return (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
    });
  }, [tickets]);

  const handleShare = async (ticket: BookingRecord) => {
    const shareText = `🍽️ Έκλεισα τραπέζι στο "${ticket.venueName}" μέσω Boost Out!\n📅 Ημερομηνία: ${ticket.date}\n⏰ Ώρα: ${ticket.timeWindow}\n👥 Άτομα: ${ticket.partySize}\n🎁 Έκπτωση: ${ticket.discount}\n🎟️ Κωδικός Κράτησης: ${ticket.ticketCode}\n\nΡαντεβού εκεί!`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Κράτηση Boost Out - ${ticket.venueName}`,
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

  const handleCancelTicket = async (ticket: BookingRecord) => {
    if (
      !window.confirm(
        `Θέλετε σίγουρα να ακυρώσετε την κράτηση ${ticket.ticketCode} στο "${ticket.venueName}"; Το τραπέζι θα αποδεσμευτεί.`
      )
    ) {
      return;
    }

    setCancellingId(ticket.id);
    try {
      const bookingRef = doc(db, "bookings", ticket.id);
      const isRealSlot =
        Boolean(ticket.slotId) &&
        !ticket.slotId!.startsWith("panic-") &&
        !ticket.slotId!.startsWith("microzone-") &&
        !ticket.slotId!.startsWith("bounty-") &&
        !ticket.slotId!.startsWith("rain-");
      const isFlashOrBounty =
              Boolean(ticket.slotId) &&
              (ticket.slotId!.startsWith("panic-") || ticket.slotId!.startsWith("bounty-"));
      await runTransaction(db, async (transaction) => {
        const bSnap = await transaction.get(bookingRef);
        if (!bSnap.exists()) throw new Error("Η κράτηση δεν βρέθηκε.");
        const bData = bSnap.data();
        if (bData.status !== "confirmed") {
          throw new Error("Μόνο ενεργές κρατήσεις μπορούν να ακυρωθούν.");
        }

        // Όλα τα reads πρώτα μέσα στο Firestore transaction
        let slotRef = null;
        let slotSnap = null;
        if (isRealSlot && ticket.slotId) {
          slotRef = doc(db, "slots", ticket.slotId);
          slotSnap = await transaction.get(slotRef);
        }

        let venueRef = null;
        let venueSnap = null;
        if (isFlashOrBounty && ticket.venueId) {
          venueRef = doc(db, "venues", ticket.venueId);
          venueSnap = await transaction.get(venueRef);
        }

        // Ενημέρωση booking σε cancelled
        transaction.update(bookingRef, {
          status: "cancelled",
          cancelledAt: serverTimestamp(),
          cancelledBy: "customer",
        });

        // Επιστροφή τραπεζιού στο slot
        if (slotRef && slotSnap && slotSnap.exists()) {
          const slotData = slotSnap.data();
          const totalTables = slotData.totalTables ?? slotData.availableTables ?? 1;
          const bookingIso =
            ticket.isoDate || elDateToIso(ticket.date) || getTodayIsoDate();
          const isRecurring = Boolean(
            slotData.dayOfWeek && slotData.dayOfWeek !== "Σήμερα"
          );

          if (typeof slotData.dailyBookings?.[bookingIso] === "number") {
            const nextBooked = Math.max(0, slotData.dailyBookings[bookingIso] - 1);
            const nextAvailable = Math.min(totalTables, totalTables - nextBooked);
            transaction.update(slotRef, {
              [`dailyBookings.${bookingIso}`]: nextBooked,
              ...(!isRecurring ? { availableTables: nextAvailable } : {}),
            });
          } else if (!isRecurring) {
            const nextAvailable = Math.min(
              totalTables,
              (slotData.availableTables ?? 0) + 1
            );
            transaction.update(slotRef, { availableTables: nextAvailable });
          }
        }

        if (venueRef && venueSnap && venueSnap.exists()) {
          const vData = venueSnap.data();
          const nowCheck = Date.now();
          if (
            ticket.slotId?.startsWith("panic-") &&
            typeof vData.panicDealExpiresAt === "number" &&
            vData.panicDealExpiresAt > nowCheck
          ) {
            const maxT = vData.panicDealTotalTables ?? 3;
            const nextT = Math.min(maxT, (vData.panicDealTables ?? 0) + 1);
            transaction.update(venueRef, {
              panicDealTables: nextT,
              panicDealActive: true,
            });
          } else if (
            ticket.slotId?.startsWith("bounty-") &&
            typeof vData.bountyExpiresAt === "number" &&
            vData.bountyExpiresAt > nowCheck
          ) {
            transaction.update(venueRef, {
              bountyTables: 1,
              bountyActive: true,
            });
          }
        }
      });
    } catch (err) {
      console.error("Cancel ticket error:", err);
      const msg =
        err instanceof Error ? err.message : "Σφάλμα κατά την ακύρωση.";
      alert(msg);
    } finally {
      setCancellingId(null);
    }
  };

  if (!authChecked || !currentUser) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center text-sm text-text-muted">
        Ανακατεύθυνση στη σύνδεση...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface text-text-main p-6">
      <header className="max-w-4xl mx-auto flex items-center justify-between pb-6 border-b border-border-theme">
        <div>
          <Link
            href="/explore"
            className="text-xs text-text-muted hover:text-text-main transition font-medium"
          >
            ← Επιστροφή
          </Link>
          <h1 className="text-2xl font-black text-text-main mt-1">
            🎟️ Τα Εισιτήριά μου
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-text-muted font-medium hidden sm:inline">
            👤 {currentUser.displayName || currentUser.email}
          </span>
          <button
            onClick={() => signOut(auth)}
            className="text-xs px-3 py-1.5 bg-card hover:bg-subtle text-text-muted hover:text-red-600 rounded-xl transition border border-border-theme shadow-sm cursor-pointer"
          >
            Αποσύνδεση
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto py-8 space-y-6">
        {loading ? (
          <div className="text-center py-20 text-text-muted text-sm">
            Φόρτωση εισιτηρίων...
          </div>
        ) : sortedTickets.length === 0 ? (
          <div className="bg-card border border-border-theme p-12 rounded-3xl text-center space-y-3 shadow-sm">
            <span className="text-4xl">🎟️</span>
            <h3 className="text-lg font-bold text-text-main">
              Δεν έχετε ενεργά εισιτήρια
            </h3>
            <p className="text-xs text-text-muted max-w-sm mx-auto">
              Εξερευνήστε τις διαθέσιμες προσφορές και κλείστε το τραπέζι σας με έκπτωση!
            </p>
            <div className="pt-2">
              <Link
                href="/explore"
                className="inline-block px-5 py-2.5 bg-brand hover:bg-brand-hover text-white font-bold rounded-xl text-xs transition shadow-sm"
              >
                Αναζήτηση Προσφορών →
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {sortedTickets.map((t) => {
              const isUsed = t.status === "used" || t.status === "checked_in";
              const isCancelled = t.status === "cancelled";
              const isActive = t.status === "confirmed";

              return (
                <div
                  key={t.id}
                  className={`bg-card border rounded-3xl p-6 shadow-sm flex flex-col justify-between space-y-4 transition ${
                    isActive
                      ? "border-border-theme hover:border-brand"
                      : "border-border-theme opacity-60"
                  }`}
                >
                  <div className="flex justify-between items-start gap-3">
                    <div>
                      <span
                        className={`text-[10px] uppercase font-bold px-2.5 py-1 rounded-full ${
                          isActive
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : isUsed
                            ? "bg-subtle text-text-muted border border-border-theme"
                            : "bg-red-50 text-red-700 border border-red-200"
                        }`}
                      >
                        {isActive
                          ? "✓ Ενεργό"
                          : isUsed
                          ? "Εξαργυρωμένο"
                          : "✕ Ακυρωμένο"}
                      </span>
                      <h2 className="text-xl font-bold text-text-main mt-2">
                        {t.venueName}
                      </h2>
                      <p className="text-xs text-text-muted">
                        📅 {t.date} | ⏰ {t.timeWindow}
                      </p>
                      <p className="text-xs text-text-main mt-1">
                        👥 {t.partySize} άτομα | Έκπτωση:{" "}
                        <strong className="text-brand-text font-bold">
                          {t.discount}
                        </strong>
                      </p>
                    </div>

                    <div
                      className={`bg-subtle border border-border-theme p-2.5 rounded-xl shrink-0 ${
                        isCancelled ? "opacity-30 grayscale" : ""
                      }`}
                    >
                      <QRCodeSVG
                        value={`Boost Out:${t.ticketCode}|${t.venueName}|${t.partySize}P`}
                        size={90}
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border-theme flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-brand-text text-sm">
                      {t.ticketCode}
                    </span>

                    <div className="flex items-center gap-2">
                      {isActive && (
                        <>
                          <button
                            type="button"
                            disabled={cancellingId === t.id}
                            onClick={() => handleCancelTicket(t)}
                            className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 rounded-xl text-xs font-semibold transition cursor-pointer border border-red-200 disabled:opacity-50"
                          >
                            {cancellingId === t.id ? "Ακύρωση..." : "✕ Ακύρωση"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleShare(t)}
                            className="px-3 py-1.5 bg-subtle hover:bg-border-theme text-text-main rounded-xl text-xs font-semibold transition flex items-center gap-1 cursor-pointer border border-border-theme"
                          >
                            <span>📲</span> Κοινοποίηση
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}