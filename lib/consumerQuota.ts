import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { CONSUMER_QUOTA } from "@/lib/plans";

export interface ConsumerQuotaResult {
  canBook: boolean;
  tier: "trial_3m" | "unlimited_paid" | "basic_3_per_month";
  usedThisMonth: number;
  limit: number | null; // null = απεριόριστα
  reason?: string;
}

export async function checkConsumerTicketQuota(
  userId: string
): Promise<ConsumerQuotaResult> {
  const userSnap = await getDoc(doc(db, "users", userId));
  const userData = userSnap.exists() ? userSnap.data() : {};

  // 1. Έχει ενεργή πληρωμένη συνδρομή €3/μήνα;
  if (
    userData?.consumerSubscription?.status === "active" &&
    userData?.consumerSubscription?.plan === "unlimited"
  ) {
    return {
      canBook: true,
      tier: "unlimited_paid",
      usedThisMonth: 0,
      limit: null,
    };
  }

  // 2. Είναι ακόμα στους πρώτους 3 μήνες από την εγγραφή;
  const createdMs: number =
    typeof userData?.createdAt === "number"
      ? userData.createdAt
      : userData?.createdAt?.toMillis?.() || Date.now();

  const threeMonthsLater = new Date(createdMs);
  threeMonthsLater.setMonth(
    threeMonthsLater.getMonth() + CONSUMER_QUOTA.FREE_UNLIMITED_MONTHS
  );

  if (Date.now() < threeMonthsLater.getTime()) {
    return {
      canBook: true,
      tier: "trial_3m",
      usedThisMonth: 0,
      limit: null,
    };
  }

  // 3. Μετά τους 3 μήνες (Βασικό Επίπεδο: 3 εισιτήρια/μήνα)
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const q = query(
    collection(db, "bookings"),
    where("customerId", "==", userId)
  );
  const snap = await getDocs(q);

  const usedThisMonth = snap.docs.filter((d) => {
    const data = d.data();
    if (data.status === "cancelled") return false;
    const bookingMs = data.createdAt?.toMillis?.() || 0;
    return bookingMs >= startOfMonth;
  }).length;

  const limit = CONSUMER_QUOTA.BASIC_MONTHLY_TICKETS;

  if (usedThisMonth >= limit) {
    return {
      canBook: false,
      tier: "basic_3_per_month",
      usedThisMonth,
      limit,
      reason: `Έχεις εξαντλήσει τα ${limit} δωρεάν εισιτήρια του μήνα. Αναβάθμισε σε Απεριόριστα με €${CONSUMER_QUOTA.UNLIMITED_MONTHLY_PRICE}/μήνα!`,
    };
  }

  return {
    canBook: true,
    tier: "basic_3_per_month",
    usedThisMonth,
    limit,
  };
}