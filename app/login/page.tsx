"use client";

import { BoostOutLogo } from "@/components/BoostOutLogo";
import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
  updateProfile,
  User,
} from "firebase/auth";
import {
  doc,
  getDoc,
  setDoc,
  collection,
  query,
  where,
  getDocs,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

type UserRole = "customer" | "merchant";
type AuthMode = "signin" | "signup";

async function checkIsMerchant(uid: string, email?: string | null): Promise<boolean> {
  const mSnap = await getDoc(doc(db, "merchants", uid));
  if (mSnap.exists()) return true;

  if (email) {
    const q = query(
      collection(db, "merchants"),
      where("email", "==", email.toLowerCase().trim())
    );
    const snap = await getDocs(q);
    if (!snap.empty) return true;
  }
  return false;
}

function LampLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [lampOn, setLampOn] = useState(true);
  const [pullingCord, setPullingCord] = useState(false);

  const initialRole: UserRole =
    searchParams.get("role") === "merchant" ? "merchant" : "customer";
  const [role, setRole] = useState<UserRole>(initialRole);
  const [mode, setMode] = useState<AuthMode>("signin");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Νέος χρήστης με Google που πρέπει να βάλει/επιβεβαιώσει το όνομά του
  const [pendingGoogleUser, setPendingGoogleUser] = useState<User | null>(null);
  const [googleNameInput, setGoogleNameInput] = useState("");

  // Συγχρονισμός με το αποθηκευμένο Light / Dark theme της εφαρμογής
  useEffect(() => {
    const savedTheme = localStorage.getItem("boostout_theme");
    if (
      savedTheme === "dark" ||
      (!savedTheme && window.matchMedia("(prefers-color-scheme: dark)").matches)
    ) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setCheckingAuth(false);
        return;
      }

      // Αν συνδέθηκε με email/password και ΔΕΝ έχει επιβεβαιώσει το email του, τον κρατάμε εδώ
      const isPasswordUser = user.providerData.some(
        (p) => p.providerId === "password"
      );
      if (isPasswordUser && !user.emailVerified) {
        setCheckingAuth(false);
        return;
      }

      try {
        const isMerch = await checkIsMerchant(user.uid, user.email);
        if (isMerch && role === "merchant") {
          router.replace("/merchant");
          return;
        }

        // Αν μπήκε με Google για 1η φορά (δεν έχει ακόμα doc στο users), ζητάμε όνομα
        const userSnap = await getDoc(doc(db, "users", user.uid));
        if (!userSnap.exists()) {
          setPendingGoogleUser(user);
          setGoogleNameInput(user.displayName || "");
          setCheckingAuth(false);
          return;
        }

        router.replace("/explore");
      } catch {
        setCheckingAuth(false);
      }
    });
    return () => unsub();
  }, [router, role]);

  const handleToggleLamp = () => {
    setPullingCord(true);
    try {
      const ctx = new (window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(lampOn ? 240 : 420, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.06);
    } catch {
      // ignore
    }

    setTimeout(() => {
      setLampOn((prev) => !prev);
      setPullingCord(false);
    }, 160);
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg("Συμπλήρωσε πρώτα το email σου για να σου στείλουμε link επαναφοράς.");
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim(), {
        url: `${window.location.origin}/login`,
        handleCodeInApp: false,
      });
      setInfoMsg(
        "✓ Σας στάλθηκε email επαναφοράς κωδικού. Ελέγξτε τα εισερχόμενά σας (ή τα Spam)."
      );
    } catch {
      setErrorMsg("Αδυναμία αποστολής email επαναφοράς. Έλεγξε τη διεύθυνση email.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      if (mode === "signin") {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);

        // Έλεγχος επιβεβαίωσης email (για Πελάτες)
        if (role === "customer" && !cred.user.emailVerified) {
          await sendEmailVerification(cred.user, {
            url: `${window.location.origin}/login`,
          });
          await signOut(auth);
          setErrorMsg(
            "Το email σου δεν έχει επιβεβαιωθεί ακόμα. Σου στείλαμε νέο link επιβεβαίωσης — έλεγξε τα εισερχόμενά σου (ή τα Spam)."
          );
          setLoading(false);
          return;
        }

        if (role === "merchant") {
          const isMerch = await checkIsMerchant(cred.user.uid, cred.user.email);
          if (!isMerch) {
            setErrorMsg(
              "Αυτός ο λογαριασμός δεν είναι ενεργός Συνεργάτης. Άλλαξε σε «Πελάτης» ή υπέβαλε Αίτηση Συνεργασίας."
            );
            setLoading(false);
            return;
          }
          router.push("/merchant");
        } else {
          router.push("/explore");
        }
      } else {
        // ΕΓΓΡΑΦΗ ΠΕΛΑΤΗ με υποχρεωτική επιβεβαίωση email
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const cleanName = name.trim() || "Επισκέπτης";

        await updateProfile(cred.user, { displayName: cleanName });

        await setDoc(doc(db, "users", cred.user.uid), {
          email: cred.user.email?.toLowerCase(),
          displayName: cleanName,
          name: cleanName,
          streak: 0,
          favorites: [],
          createdAt: serverTimestamp(),
        });

        await sendEmailVerification(cred.user, {
          url: `${window.location.origin}/login`,
        });

        await signOut(auth);
        setMode("signin");
        setPassword("");
        setInfoMsg(
          "✓ Ο λογαριασμός δημιουργήθηκε! Σου στείλαμε email επιβεβαίωσης. Πάτα το link στο email σου (έλεγξε και τα Spam) για να μπορέσεις να συνδεθείς."
        );
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || "";
      if (code.includes("invalid-credential") || code.includes("wrong-password")) {
        setErrorMsg(
          "Λάθος email ή κωδικός πρόσβασης. (Αν είχες εγγραφεί με Google, πάτα «Συνέχεια με Google» παρακάτω.)"
        );
      } else if (code.includes("email-already-in-use")) {
        setErrorMsg(
          "Υπάρχει ήδη λογαριασμός με αυτό το email. Δοκίμασε «Είσοδος» ή «Συνέχεια με Google»."
        );
      } else if (code.includes("weak-password")) {
        setErrorMsg("Ο κωδικός πρέπει να έχει τουλάχιστον 6 χαρακτήρες.");
      } else {
        setErrorMsg("Παρουσιάστηκε σφάλμα. Δοκίμασε ξανά.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);

      if (role === "merchant") {
        const isMerch = await checkIsMerchant(cred.user.uid, cred.user.email);
        if (!isMerch) {
          await signOut(auth);
          setErrorMsg(
            "Δεν βρέθηκε ενεργός λογαριασμός Συνεργάτη για αυτό το Google email. Υπέβαλε πρώτα Αίτηση Συνεργασίας."
          );
          setLoading(false);
          return;
        }
        router.push("/merchant");
      } else {
        // Έλεγχος αν ο χρήστης υπάρχει ήδη στη βάση
        const userSnap = await getDoc(doc(db, "users", cred.user.uid));
        if (!userSnap.exists()) {
          // 1η φορά με Google → ζητάμε να επιβεβαιώσει/γράψει το όνομά του
          setPendingGoogleUser(cred.user);
          setGoogleNameInput(cred.user.displayName || "");
          setLoading(false);
          return;
        }
        router.push("/explore");
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || "";
      if (code.includes("account-exists-with-different-credential")) {
        setErrorMsg(
          "Υπάρχει ήδη λογαριασμός με αυτό το email μέσω κωδικού. Συνδέσου με Email & Κωδικό."
        );
      } else {
        setErrorMsg("Η σύνδεση με Google ακυρώθηκε.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteGoogleProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingGoogleUser || googleNameInput.trim().length < 2) {
      setErrorMsg("Παρακαλώ συμπλήρωσε το ονοματεπώνυμό σου (τουλάχιστον 2 χαρακτήρες).");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const cleanName = googleNameInput.trim();
      await updateProfile(pendingGoogleUser, { displayName: cleanName });
      await setDoc(
        doc(db, "users", pendingGoogleUser.uid),
        {
          email: pendingGoogleUser.email?.toLowerCase(),
          displayName: cleanName,
          name: cleanName,
          streak: 0,
          favorites: [],
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );
      setPendingGoogleUser(null);
      router.push("/explore");
    } catch {
      setErrorMsg("Σφάλμα κατά την αποθήκευση του προφίλ. Δοκίμασε ξανά.");
    } finally {
      setLoading(false);
    }
  };

  if (checkingAuth) {
    return <div className="min-h-screen bg-surface" />;
  }

  const isMerchant = role === "merchant";
  const glowColor = isMerchant ? "rgba(14, 165, 233, 0.22)" : "rgba(249, 115, 22, 0.22)";
  const bulbFill = !lampOn ? "#475569" : isMerchant ? "#38bdf8" : "#fb923c";
  const accentBg = isMerchant
    ? "bg-sky-600 hover:bg-sky-700 text-white"
    : "bg-brand hover:bg-brand-hover text-white";

  return (
    <div className="min-h-screen bg-surface text-text-main flex flex-col justify-between relative overflow-hidden select-none transition-colors duration-300">
      {/* Ambient Background Glow */}
      <div
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[780px] h-[520px] rounded-full blur-[130px] transition-all duration-700"
        style={{
          background: lampOn ? glowColor : "transparent",
        }}
      />

      {/* Top Bar */}
      <header className="relative z-10 max-w-6xl w-full mx-auto px-6 pt-6 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <span className={isMerchant ? "text-sky-600" : "text-brand"}>
            <BoostOutLogo showTagline={false} />
          </span>

          <span className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-subtle border border-border-theme text-text-muted">
            {isMerchant ? "B2B Partner Portal" : "Είσοδος"}
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="text-xs font-semibold px-3.5 py-1.5 rounded-full bg-card hover:bg-subtle border border-border-theme text-text-main transition shadow-sm"
          >
            ← Αρχική
          </Link>
          <button
            type="button"
            onClick={handleToggleLamp}
            className="text-xs font-semibold px-3.5 py-1.5 rounded-full bg-card hover:bg-subtle border border-border-theme text-text-main transition cursor-pointer shadow-sm"
          >
            {lampOn ? "💡 Σβήσε το φως" : "🔦 Άναψε το φως"}
          </button>
        </div>
      </header>

      {/* Main Split Area */}
      <main className="relative z-10 max-w-5xl w-full mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* ΑΡΙΣΤΕΡΑ: ΔΙΑΔΡΑΣΤΙΚΗ ΛΑΜΠΑ */}
        <div className="lg:col-span-5 flex flex-col items-center justify-center relative">
          <div className="relative w-72 h-80 flex items-center justify-center">
            <div
              className={`absolute top-24 left-28 w-72 h-64 origin-top-left pointer-events-none transition-opacity duration-500 ${
                lampOn ? "opacity-100" : "opacity-0"
              }`}
              style={{
                background: isMerchant
                  ? "linear-gradient(135deg, rgba(14,165,233,0.3) 0%, rgba(14,165,233,0.02) 75%, transparent 100%)"
                  : "linear-gradient(135deg, rgba(249,115,22,0.3) 0%, rgba(249,115,22,0.02) 75%, transparent 100%)",
                clipPath: "polygon(15% 0%, 45% 0%, 100% 100%, 0% 100%)",
                filter: "blur(10px)",
              }}
            />

            <svg
              viewBox="0 0 260 320"
              className="w-full h-full drop-shadow-xl overflow-visible"
            >
              <ellipse cx="95" cy="296" rx="52" ry="12" fill="#334155" />
              <ellipse cx="95" cy="292" rx="44" ry="9" fill="#475569" />
              <line x1="95" y1="290" x2="62" y2="185" stroke="#64748b" strokeWidth="8" strokeLinecap="round" />
              <circle cx="62" cy="185" r="9" fill="#f59e0b" />
              <circle cx="62" cy="185" r="4" fill="#1e293b" />
              <line x1="62" y1="185" x2="118" y2="92" stroke="#64748b" strokeWidth="7" strokeLinecap="round" />
              <circle cx="118" cy="92" r="8" fill="#f59e0b" />
              <path
                d="M 105 85 C 125 62, 168 68, 182 104 L 112 134 C 98 114, 96 96, 105 85 Z"
                fill="#1e293b"
                stroke="#475569"
                strokeWidth="2"
              />
              <ellipse
                cx="148"
                cy="120"
                rx="24"
                ry="11"
                transform="rotate(-23 148 120)"
                fill={bulbFill}
                className="transition-colors duration-300"
              />
              <g
                onClick={handleToggleLamp}
                className="cursor-pointer group"
                style={{
                  transform: pullingCord ? "translateY(14px)" : "translateY(0px)",
                  transition: "transform 0.16s cubic-bezier(0.34, 1.56, 0.64, 1)",
                }}
              >
                <rect x="130" y="122" width="36" height="75" fill="transparent" />
                <line
                  x1="148"
                  y1="124"
                  x2="148"
                  y2="178"
                  stroke="#94a3b8"
                  strokeWidth="2.5"
                  strokeDasharray="3 2"
                />
                <circle
                  cx="148"
                  cy="183"
                  r="7"
                  fill={isMerchant ? "#0284c7" : "#f97316"}
                  className="group-hover:scale-125 transition-transform origin-center"
                />
              </g>
            </svg>
          </div>

          <p className="text-xs text-text-muted text-center max-w-xs mt-1">
            Τράβηξε το <span className="text-text-main font-bold">κορδόνι της λάμπας</span> για να ανάψεις ή να σβήσεις τον φωτισμό.
          </p>
        </div>

        {/* ΔΕΞΙΑ: ΚΑΡΤΑ ΕΙΣΟΔΟΥ / ΕΓΓΡΑΦΗΣ (με tokens από globals.css) */}
        <div className="lg:col-span-7">
          <div
            className={`rounded-3xl p-6 sm:p-8 border transition-all duration-500 bg-card border-border-theme shadow-lg ${
              lampOn ? "opacity-100" : "opacity-55 hover:opacity-90"
            }`}
          >
            {/* ΒΗΜΑ ΟΝΟΜΑΤΟΣ ΓΙΑ ΝΕΟΥΣ ΧΡΗΣΤΕΣ GOOGLE */}
            {pendingGoogleUser ? (
              <form onSubmit={handleCompleteGoogleProfile} className="space-y-5">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-brand-text">
                    Ολοκλήρωση Εγγραφής Google
                  </span>
                  <h1 className="text-2xl font-black text-text-main mt-1">
                    Καλώς ήρθες στο Boost Out! 👋
                  </h1>
                  <p className="text-xs text-text-muted mt-1">
                    Πώς θα ήθελες να εμφανίζεται το όνομά σου στον λογαριασμό σου ({pendingGoogleUser.email});
                  </p>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                    ⚠️ {errorMsg}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-text-muted mb-1">
                    Ονοματεπώνυμο *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={googleNameInput}
                    onChange={(e) => setGoogleNameInput(e.target.value)}
                    placeholder="π.χ. Γιάννης Παπαδόπουλος"
                    className="w-full px-4 py-3 rounded-xl bg-subtle border border-border-theme text-sm text-text-main placeholder:text-text-muted focus:outline-none focus:border-brand"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await signOut(auth);
                      setPendingGoogleUser(null);
                    }}
                    className="px-4 py-3 rounded-xl bg-subtle hover:bg-border-theme text-text-main text-xs font-bold transition cursor-pointer"
                  >
                    Ακύρωση
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-3 rounded-xl bg-brand hover:bg-brand-hover text-white font-black text-sm transition shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {loading ? "Αποθήκευση..." : "Ολοκλήρωση & Είσοδος →"}
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* ΕΠΙΛΟΓΗ ΡΟΛΟΥ */}
                <div className="mb-6">
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">
                    1. Επίλεξε Περιβάλλον Εισόδου
                  </label>
                  <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-subtle border border-border-theme">
                    <button
                      type="button"
                      onClick={() => {
                        setRole("customer");
                        setLampOn(true);
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black transition flex items-center justify-center gap-2 cursor-pointer ${
                        role === "customer"
                          ? "bg-brand text-white shadow-sm"
                          : "text-text-muted hover:text-text-main"
                      }`}
                    >
                      <span>🍽️</span> Είμαι Πελάτης
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRole("merchant");
                        setLampOn(true);
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black transition flex items-center justify-center gap-2 cursor-pointer ${
                        role === "merchant"
                          ? "bg-sky-600 text-white shadow-sm"
                          : "text-text-muted hover:text-text-main"
                      }`}
                    >
                      <span>🏪</span> Είμαι Μαγαζάτορας
                    </button>
                  </div>
                </div>

                <div className="mb-5">
                  <h1 className="text-2xl font-black text-text-main">
                    {isMerchant
                      ? mode === "signin"
                        ? "Πύλη Συνεργατών Εστίασης"
                        : "Γίνε Συνεργάτης Boost Out"
                      : mode === "signin"
                      ? "Καλώς ήρθες στο Boost Out"
                      : "Δημιούργησε Λογαριασμό"}
                  </h1>
                  <p className="text-xs text-text-muted mt-1">
                    {isMerchant
                      ? "Διαχειρίσου τραπέζια, Flash Deals και κρατήσεις σε πραγματικό χρόνο."
                      : "Κλείσε τραπέζι τις σωστές ώρες και κέρδισε έως -50% έκπτωση."}
                  </p>
                </div>

                {/* Tabs */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-subtle border border-border-theme mb-5">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signin");
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                      mode === "signin"
                        ? "bg-card text-text-main shadow-sm"
                        : "text-text-muted hover:text-text-main"
                    }`}
                  >
                    Είσοδος (Sign In)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signup");
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                      mode === "signup"
                        ? "bg-card text-text-main shadow-sm"
                        : "text-text-muted hover:text-text-main"
                    }`}
                  >
                    {isMerchant ? "Αίτηση Συνεργασίας" : "Εγγραφή (Sign Up)"}
                  </button>
                </div>

                {errorMsg && (
                  <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                    ⚠️ {errorMsg}
                  </div>
                )}

                {infoMsg && (
                  <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                    {infoMsg}
                  </div>
                )}

                {isMerchant && mode === "signup" ? (
                  <div className="space-y-4 py-2">
                    <div className="p-4 rounded-2xl bg-subtle border border-border-theme text-xs text-text-main space-y-2 leading-relaxed">
                      <p className="font-bold text-sky-600">
                        Πώς λειτουργεί η εγγραφή καταστήματος:
                      </p>
                      <ol className="list-decimal list-inside space-y-1 text-text-muted">
                        <li>Υποβάλλεις τα στοιχεία επιχείρησης (ΑΦΜ) &amp; καταστήματος.</li>
                        <li>Ξεκινάς με 6 μήνες ΔΩΡΕΑΝ ανά κατάστημα.</li>
                        <li>Η ομάδα μας ελέγχει την αίτηση &amp; ενεργοποιεί τον λογαριασμό σου.</li>
                      </ol>
                    </div>

                    <Link
                      href="/merchant/apply"
                      className="block w-full text-center py-3.5 rounded-xl font-black text-sm bg-sky-600 hover:bg-sky-700 text-white transition shadow-sm"
                    >
                      Υποβολή Αίτησης Συνεργασίας →
                    </Link>
                  </div>
                ) : (
                  <>
                    <form onSubmit={handleSubmit} className="space-y-4">
                      {mode === "signup" && !isMerchant && (
                        <div>
                          <label className="block text-[11px] font-bold text-text-muted mb-1">
                            Ονοματεπώνυμο
                          </label>
                          <input
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="π.χ. Γιάννης Παπαδόπουλος"
                            className="w-full px-4 py-3 rounded-xl bg-subtle border border-border-theme text-sm text-text-main placeholder:text-text-muted focus:outline-none focus:border-brand"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-bold text-text-muted mb-1">
                          {isMerchant ? "Εταιρικό Email" : "Email"}
                        </label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder={isMerchant ? "info@restaurant.gr" : "you@example.com"}
                          className="w-full px-4 py-3 rounded-xl bg-subtle border border-border-theme text-sm text-text-main placeholder:text-text-muted focus:outline-none focus:border-brand"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-bold text-text-muted">
                            Κωδικός Πρόσβασης
                          </label>
                          {mode === "signin" && (
                            <button
                              type="button"
                              onClick={handleForgotPassword}
                              className="text-[11px] text-text-muted hover:text-text-main underline cursor-pointer"
                            >
                              Ξέχασες τον κωδικό;
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <input
                            type={showPassword ? "text" : "password"}
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className="w-full px-4 py-3 rounded-xl bg-subtle border border-border-theme text-sm text-text-main placeholder:text-text-muted focus:outline-none focus:border-brand pr-12"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-text-muted hover:text-text-main cursor-pointer"
                          >
                            {showPassword ? "🙈" : "👁️"}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className={`w-full py-3.5 rounded-xl font-black text-sm transition shadow-sm cursor-pointer disabled:opacity-50 ${accentBg}`}
                      >
                        {loading
                          ? "Σύνδεση..."
                          : isMerchant
                          ? "Είσοδος στο Merchant Dashboard →"
                          : mode === "signin"
                          ? "Είσοδος στο Boost Out →"
                          : "Εγγραφή & Αποστολή Επιβεβαίωσης →"}
                      </button>
                    </form>

                    {/* Divider & Google Sign-In */}
                    <div className="my-5 flex items-center gap-3">
                      <div className="h-px flex-1 bg-border-theme" />
                      <span className="text-[10px] uppercase tracking-widest text-text-muted font-bold">
                        ή συνέχεια με
                      </span>
                      <div className="h-px flex-1 bg-border-theme" />
                    </div>

                    <button
                      type="button"
                      onClick={handleGoogleAuth}
                      disabled={loading}
                      className="w-full py-3 rounded-xl bg-subtle hover:bg-border-theme border border-border-theme text-xs font-bold text-text-main flex items-center justify-center gap-2.5 transition cursor-pointer"
                    >
                      <span className="text-base">G</span> Συνέχεια με Google (
                      {isMerchant ? "Ενεργός Συνεργάτης" : "Πελάτης"})
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </main>

      <footer className="relative z-10 text-center pb-5 text-[11px] text-text-muted">
        Boost Out Platform • Διαχωρισμένο περιβάλλον Επισκεπτών &amp; Επιχειρήσεων Εστίασης
      </footer>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface" />}>
      <LampLoginContent />
    </Suspense>
  );
}