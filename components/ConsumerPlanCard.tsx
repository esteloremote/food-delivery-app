"use client";

import { useEffect, useState } from "react";
import {
  checkConsumerTicketQuota,
  ConsumerQuotaResult,
} from "@/lib/consumerQuota";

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

  if (quota.tier === "unlimited_paid") {
    return (
      <div className="bg-[#18181B] border border-[#FF6D00] rounded-2xl p-4 space-y-1">
        <div className="font-bold text-sm text-white">
          ♾️ Απεριόριστα εισιτήρια
        </div>
        <p className="text-xs text-[#9B9BA3]">
          2,99 € τον μήνα. Κάνε όσες κρατήσεις θες.
        </p>
      </div>
    );
  }

  const isTrial = quota.tier === "trial_3m";
  const limit = quota.limit ?? 3;
  const used = isTrial ? 0 : Math.min(limit, quota.usedThisMonth);
  const left = Math.max(0, limit - used);

  return (
    <div
      className={`bg-[#18181B] rounded-2xl p-4 space-y-2.5 border ${
        isTrial ? "border-[#FF6D00]" : "border-[#2A2A2E]"
      }`}
    >
      <div className="font-bold text-sm text-white">
        {isTrial
          ? "🎉 3 μήνες δωρεάν, απεριόριστα εισιτήρια"
          : "Τα εισιτήριά σου αυτόν τον μήνα"}
      </div>

      {/* 3 πράσινες/κόκκινες τελείες */}
      <div
        className="flex items-center gap-2.5 py-0.5"
        role="img"
        aria-label={`${left} από ${limit} εισιτήρια διαθέσιμα`}
      >
        {[0, 1, 2].map((idx) => (
          <span
            key={idx}
            className="w-[22px] h-[22px] rounded-full inline-block"
            style={{
              backgroundColor: idx < used ? "#e53935" : "#4caf50",
            }}
          />
        ))}
      </div>

      {isTrial ? (
        <p className="text-xs text-[#9B9BA3]">
          Μετά: 3 εισιτήρια τον μήνα ή 2,99 € τον μήνα για απεριόριστα.
        </p>
      ) : (
        <>
          <p className="text-xs text-[#9B9BA3]">
            {left > 0
              ? `${left} από ${limit} διαθέσιμα`
              : `Χρησιμοποίησες και τα ${limit} εισιτήρια`}{" "}
            · πράσινο = διαθέσιμο, κόκκινο = χρησιμοποιήθηκε
          </p>
          <p className="text-xs text-[#9B9BA3]">
            Θέλεις περισσότερα; 2,99 € τον μήνα για απεριόριστα.
          </p>
          <button
            type="button"
            disabled={loadingCheckout}
            onClick={handleUpgrade}
            className="w-full py-2.5 bg-[#FF6D00] hover:bg-[#F05100] text-black font-bold text-xs rounded-xl transition cursor-pointer disabled:opacity-50"
          >
            {loadingCheckout
              ? "Μετάβαση στο Stripe..."
              : "Απεριόριστα για 2,99 € τον μήνα"}
          </button>
        </>
      )}
    </div>
  );
}