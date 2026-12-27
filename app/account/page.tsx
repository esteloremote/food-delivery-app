"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  onAuthStateChanged,
  updateProfile,
  sendPasswordResetEmail,
  signOut,
  deleteUser,
  User,
} from "firebase/auth";
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { ConsumerPlanCard } from "@/components/ConsumerPlanCard";

export default function AccountSettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const [displayName, setDisplayName] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [stripeNotice, setStripeNotice] = useState<string | null>(null);

  const [passwordResetMsg, setPasswordResetMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [sendingReset, setSendingReset] = useState(false);
  const [exportingData, setExportingData] = useState(false);

  // GDPR Account Deletion
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("upgraded") === "true") {
      setStripeNotice(
        "🎉 Η συνδρομή Boost Out Unlimited (€2,99/μήνα) ενεργοποιήθηκε!"
      );
    } else if (params.get("canceled") === "true") {
      setStripeNotice("Η αναβάθμιση ακυρώθηκε. Δεν έγινε καμία χρέωση.");
    }
  }, []);

  useEffect(() => {
    let unsubUserDoc = () => {};

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      if (!currentUser) {
        router.replace("/login");
        return;
      }
      setUser(currentUser);
      setDisplayName(currentUser.displayName || "");

      unsubUserDoc = onSnapshot(
        doc(db, "users", currentUser.uid),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (data.name && !currentUser.displayName) {
              setDisplayName(data.name);
            }
          }
          setLoading(false);
        },
        (err) => {
          if (err.code !== "permission-denied") console.error(err);
          setLoading(false);
        }
      );
    });

    return () => {
      unsubAuth();
      unsubUserDoc();
    };
  }, [router]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || displayName.trim().length < 2) return;

    setSaving(true);
    setMessage(null);
    try {
      const cleanName = displayName.trim();
      await updateProfile(user, { displayName: cleanName });
      await setDoc(
        doc(db, "users", user.uid),
        { name: cleanName, displayName: cleanName, updatedAt: serverTimestamp() },
        { merge: true }
      );
      setMessage("✓ Το όνομά σου ενημερώθηκε επιτυχώς!");
    } catch (err) {
      console.error(err);
      setMessage("✕ Σφάλμα κατά την αποθήκευση.");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!user?.email) return;
    setSendingReset(true);
    setPasswordResetMsg(null);
    try {
      await sendPasswordResetEmail(auth, user.email, {
        url: `${window.location.origin}/login`,
        handleCodeInApp: false,
      });
      setPasswordResetMsg({
        type: "success",
        text: "✓ Στάλθηκε email επαναφοράς κωδικού. Έλεγξε τα εισερχόμενά σου (ή τα Spam).",
      });
    } catch {
      setPasswordResetMsg({
        type: "error",
        text: "✕ Αδυναμία αποστολής email αλλαγής κωδικού. Δοκίμασε ξανά.",
      });
    } finally {
      setSendingReset(false);
    }
  };

  const handleExportMyData = async () => {
    if (!user) return;
    setExportingData(true);
    try {
      const userSnap = await getDoc(doc(db, "users", user.uid));
      const bookingsSnap = await getDocs(
        query(collection(db, "bookings"), where("customerId", "==", user.uid))
      );

      const exportPayload = {
        exportedAt: new Date().toISOString(),
        account: {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          profile: userSnap.exists() ? userSnap.data() : {},
        },
        bookings: bookingsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      };

      const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "boostout-my-data.json";
      a.click();
      URL.revokeObjectURL(url);
      setMessage("✓ Το αντίγραφο των δεδομένων σου κατέβηκε σε αρχείο JSON.");
    } catch (err) {
      console.error("GDPR export error:", err);
      setMessage("✕ Σφάλμα κατά την εξαγωγή δεδομένων.");
    } finally {
      setExportingData(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user || deleteConfirmText.trim().toUpperCase() !== "ΔΙΑΓΡΑΦΗ") return;

    setIsDeleting(true);
    setDeleteError(null);

    try {
      const merchantSnap = await getDoc(doc(db, "merchants", user.uid));
      if (merchantSnap.exists()) {
        setDeleteError(
          "Ο λογαριασμός σου συνδέεται με προφίλ επιχείρησης. Για ακύρωση συνδρομής και διαγραφή, επικοινώνησε με την υποστήριξη."
        );
        setIsDeleting(false);
        return;
      }

      await deleteDoc(doc(db, "users", user.uid));
      await deleteUser(user);
      router.replace("/");
    } catch (err: unknown) {
      console.error("Account deletion error:", err);
      const code = (err as { code?: string })?.code;
      if (code === "auth/requires-recent-login") {
        setDeleteError(
          "Για λόγους ασφαλείας, κάνε αποσύνδεση και ξανά σύνδεση πριν διαγράψεις τον λογαριασμό σου."
        );
      } else {
        setDeleteError("Παρουσιάστηκε σφάλμα κατά τη διαγραφή. Δοκίμασε ξανά.");
      }
    } finally {
      setIsDeleting(false);
    }
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-[#0A0A0C] flex items-center justify-center text-sm text-[#9B9BA3]">
        Φόρτωση ρυθμίσεων...
      </div>
    );
  }

  const isPasswordProvider = user.providerData.some(
    (p) => p.providerId === "password"
  );

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-white p-4 sm:p-6 antialiased">
      <div className="max-w-xl mx-auto space-y-5 pb-12">
        <header className="flex items-center justify-between pb-4 border-b border-[#2A2A2E]">
          <div>
            <h1 className="text-xl font-black">Λογαριασμός &amp; Απόρρητο</h1>
            <p className="text-xs text-[#9B9BA3]">
              Προφίλ, πλάνο εισιτηρίων &amp; ρυθμίσεις GDPR
            </p>
          </div>
          <Link
            href="/explore"
            className="text-xs font-bold px-3.5 py-2 bg-[#18181B] border border-[#2A2A2E] hover:border-[#FF6D00] rounded-xl transition"
          >
            ← Πίσω
          </Link>
        </header>

        {stripeNotice && (
          <div className="p-3.5 bg-[#FF6D00]/15 border border-[#FF6D00] text-white rounded-2xl text-xs font-bold">
            {stripeNotice}
          </div>
        )}

        {message && (
          <div className="p-3.5 bg-[#4caf50]/15 border border-[#4caf50]/40 text-[#4caf50] rounded-2xl text-xs font-bold">
            {message}
          </div>
        )}

        {/* Πλάνο Εισιτηρίων (3 τελείες / €2,99 Unlimited) */}
        <ConsumerPlanCard userId={user.uid} userEmail={user.email || ""} />

        {/* Προσωπικά Στοιχεία */}
        <section className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-5 sm:p-6 space-y-4">
          <h2 className="text-sm font-extrabold">Προσωπικά Στοιχεία</h2>

          <form onSubmit={handleSaveName} className="space-y-4">
            <div>
              <label className="block text-xs text-[#9B9BA3] mb-1.5">
                Ονοματεπώνυμο
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-[#FF6D00] focus:outline-none rounded-[14px] px-4 py-2.5 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-[#9B9BA3] mb-1.5">
                Email
              </label>
              <div className="flex items-center justify-between bg-[#0A0A0C] border border-[#2A2A2E] rounded-[14px] px-4 py-2.5 text-sm text-[#9B9BA3]">
                <span className="truncate">{user.email}</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#4caf50]/15 text-[#4caf50] shrink-0">
                  ✓ Επιβεβαιωμένο
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-[#FF6D00] hover:bg-[#F05100] text-black font-extrabold rounded-xl text-xs transition cursor-pointer disabled:opacity-50"
            >
              {saving ? "Αποθήκευση..." : "Αποθήκευση Αλλαγών"}
            </button>
          </form>
        </section>

        {/* Ασφάλεια & GDPR Δεδομένα */}
        <section className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-5 sm:p-6 space-y-3">
          <h2 className="text-sm font-extrabold">Ασφάλεια &amp; Δεδομένα</h2>

          {isPasswordProvider && (
            <div className="space-y-2">
              <button
                type="button"
                disabled={sendingReset}
                onClick={handlePasswordReset}
                className="w-full py-3 px-4 bg-[#0A0A0C] border border-[#2A2A2E] hover:border-[#FF6D00] text-white font-semibold rounded-xl text-xs transition text-left cursor-pointer disabled:opacity-50"
              >
                {sendingReset
                  ? "⏳ Αποστολή email..."
                  : "🔑 Αποστολή email για αλλαγή κωδικού πρόσβασης"}
              </button>

              {passwordResetMsg && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold border ${
                    passwordResetMsg.type === "success"
                      ? "bg-[#4caf50]/15 border-[#4caf50]/40 text-[#4caf50]"
                      : "bg-red-500/10 border-red-500/40 text-red-400"
                  }`}
                >
                  {passwordResetMsg.text}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={exportingData}
            onClick={handleExportMyData}
            className="w-full py-3 px-4 bg-[#0A0A0C] border border-[#2A2A2E] hover:border-[#FF6D00] text-white font-semibold rounded-xl text-xs transition text-left cursor-pointer disabled:opacity-50"
          >
            {exportingData
              ? "⏳ Προετοιμασία αρχείου..."
              : "📥 Λήψη των δεδομένων μου (Αντίγραφο JSON)"}
          </button>

          <button
            type="button"
            onClick={async () => {
              await signOut(auth);
              router.push("/");
            }}
            className="w-full py-3 px-4 bg-[#0A0A0C] border border-[#2A2A2E] hover:border-red-500/60 text-[#9B9BA3] hover:text-red-400 font-semibold rounded-xl text-xs transition text-left cursor-pointer"
          >
            🚪 Αποσύνδεση από τον λογαριασμό
          </button>
        </section>

        {/* Danger Zone - GDPR Διαγραφή */}
        <section className="bg-red-500/10 border border-red-500/30 rounded-3xl p-5 sm:p-6 space-y-3">
          <div>
            <h2 className="text-sm font-extrabold text-red-400">
              Διαγραφή Λογαριασμού (GDPR)
            </h2>
            <p className="text-xs text-[#9B9BA3] mt-1">
              Η διαγραφή είναι οριστική. Θα διαγραφεί το προφίλ σου και δεν θα
              μπορείς να το επαναφέρεις.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setDeleteConfirmText("");
              setDeleteError(null);
              setShowDeleteModal(true);
            }}
            className="px-4 py-2.5 bg-[#D32F2F] hover:bg-red-700 text-white font-bold rounded-xl text-xs transition cursor-pointer"
          >
            🗑️ Οριστική Διαγραφή Λογαριασμού
          </button>
        </section>
      </div>

      {/* Modal Επιβεβαίωσης Διαγραφής */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="bg-[#18181B] border border-[#2A2A2E] rounded-3xl p-6 max-w-sm w-full space-y-4">
            <h3 className="text-base font-black text-red-400">
              Είσαι σίγουρος για τη διαγραφή;
            </h3>
            <p className="text-xs text-[#9B9BA3] leading-relaxed">
              Αυτή η ενέργεια δεν αναιρείται. Για επιβεβαίωση, γράψε τη λέξη{" "}
              <strong className="text-white font-mono">ΔΙΑΓΡΑΦΗ</strong>{" "}
              παρακάτω:
            </p>

            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="ΔΙΑΓΡΑΦΗ"
              className="w-full bg-[#0A0A0C] border border-[#2A2A2E] focus:border-red-500 focus:outline-none rounded-xl px-4 py-2.5 text-sm text-white"
            />

            {deleteError && (
              <div className="p-3 bg-red-500/10 border border-red-500/40 text-red-400 rounded-xl text-xs font-semibold">
                {deleteError}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 py-2.5 bg-[#0A0A0C] border border-[#2A2A2E] text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Άκυρο
              </button>
              <button
                type="button"
                disabled={
                  isDeleting ||
                  deleteConfirmText.trim().toUpperCase() !== "ΔΙΑΓΡΑΦΗ"
                }
                onClick={handleDeleteAccount}
                className="flex-1 py-2.5 bg-[#D32F2F] hover:bg-red-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-40 cursor-pointer"
              >
                {isDeleting ? "Διαγραφή..." : "Οριστική Διαγραφή"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}