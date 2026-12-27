"use client";

import { useEffect, useState } from "react";
import { checkConsumerTicketQuota, ConsumerQuotaResult } from "@/lib/consumerQuota";

export function ConsumerPlanCard({
  userId,
  userEmail,
}: {
  userId: string;
  userEmail: string;
}) {
  const [quota, setQuota] = useState<ConsumerQuotaResult | null>(null);
  const [loadingCheckout, setLoadingCheckout] = useState(false);

  useEffect(() => {
    checkConsumerTicketQuota(userId)
      .then(setQuota)
      .catch(console.error);
  }, [userId]);

  const handleUpgrade = async () => {
    setLoadingCheckout(true);
    try {
      const res = await fetch("/api/checkout/consumer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, userEmail }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        alert(data.error || "Σφάλμα σύνδεσης με το Stripe.");
      }
    } catch (err) {
      console.error(err);
      alert("Σφάλμα εκκίνησης πληρωμής.");
    } finally {
      setLoadingCheckout(false);
    }
  };

  if (!quota) return null;

  return (
    <section className="bg-card border border-border-theme rounded-3xl p-6 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-brand-text">
            Πλάνο Εισιτηρίων Boost Out
          </span>
          <h2 className="text-base font-black text-text-main mt-0.5">
            {quota.tier === "unlimited_paid" && "⭐ Unlimited (€2,99/μήνα) — Ενεργό"}
            {quota.tier === "trial_3m" && "🎉 3 Μήνες Δωρεάν Απεριόριστα"}
            {quota.tier === "basic_3_per_month" &&
              `🎟️ Βασικό Πλάνο — Απομένουν ${Math.max(0, (quota.limit ?? 3) - quota.usedThisMonth)} από ${quota.limit} εισιτήρια αυτόν τον μήνα`}
          </h2>
          <p className="text-xs text-text-muted mt-1">
            {quota.tier === "unlimited_paid"
              ? "Έχεις απεριόριστα εισιτήρια και QR codes κάθε μήνα χωρίς όριο."
              : quota.tier === "trial_3m"
              ? "Απολαμβάνεις απεριόριστα εισιτήρια για τους πρώτους 3 μήνες. Μετά ισχύουν 3 εισιτήρια/μήνα ή €2,99/μήνα για απεριόριστα."
              : "Αναβάθμισε με €2,99/μήνα για απεριόριστα εισιτήρια & QR codes χωρίς μηνιαίο όριο."}
          </p>
        </div>
        {quota.tier === "basic_3_per_month" && (
        /* {quota.tier !== "unlimited_paid" && ( */
          <button
            type="button"
            disabled={loadingCheckout}
            onClick={handleUpgrade}
            className="px-5 py-3 bg-brand hover:bg-brand-hover text-white font-bold text-xs rounded-xl shadow-sm transition cursor-pointer shrink-0 disabled:opacity-50"
          >
            {loadingCheckout
              ? "Μετάβαση στο Stripe..."
              : "⚡ Αναβάθμιση σε Απεριόριστα (€2,99/μήνα)"}
          </button>
        )}
      </div>
    </section>
  );
}