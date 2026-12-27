// --- B2B: ΠΑΚΕΤΑ ΚΑΤΑΣΤΗΜΑΤΩΝ (ανά κατάστημα) ---
export type SubscriptionPlanId = "launch_free_6m" | "monthly" | "annual_12m";

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  label: string;
  durationMonths: number;
  price: number; // Τελικό ποσό χρέωσης περιόδου σε €
  monthlyEquivalent: number;
  stripeInterval?: "month" | "year";
  stripeUnitAmount?: number; // σε cents
  badge?: string;
  description: string;
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionPlanId, SubscriptionPlan> = {
  launch_free_6m: {
    id: "launch_free_6m",
    label: "Πρώτοι 6 Μήνες Δωρεάν",
    durationMonths: 6,
    price: 0,
    monthlyEquivalent: 0,
    badge: "ΞΕΚΙΝΑ ΕΔΩ",
    description: "6 μήνες δωρεάν ανά κατάστημα, χωρίς κάρτα και χωρίς δέσμευση.",
  },
  monthly: {
    id: "monthly",
    label: "Μηνιαίο Πλάνο (€9,99/μήνα)",
    durationMonths: 1,
    price: 9.99,
    monthlyEquivalent: 9.99,
    stripeInterval: "month",
    stripeUnitAmount: 999,
    badge: "ΧΩΡΙΣ ΔΕΣΜΕΥΣΗ",
    description: "Μηνιαία χρέωση €9,99/μήνα χωρίς ετήσια δέσμευση.",
  },
  annual_12m: {
    id: "annual_12m",
    label: "Ετήσιο Πλάνο (€7,99/μήνα)",
    durationMonths: 12,
    price: 95.88,
    monthlyEquivalent: 7.99,
    stripeInterval: "year",
    stripeUnitAmount: 9588,
    badge: "ΚΕΡΔΙΖΕΙΣ 24€",
    description: "€95,88 σε μία ετήσια πληρωμή (αντί €119,88).",
  },
};

export const PLAN_LIST = Object.values(SUBSCRIPTION_PLANS);

// --- B2C: ΠΑΚΕΤΑ ΚΑΤΑΝΑΛΩΤΩΝ ---
export const CONSUMER_QUOTA = {
  FREE_UNLIMITED_MONTHS: 3, // Πρώτοι 3 μήνες δωρεάν, απεριόριστες κρατήσεις
  BASIC_MONTHLY_TICKETS: 3, // Μετά τους 3 μήνες: 3 δωρεάν κρατήσεις/μήνα
  UNLIMITED_MONTHLY_PRICE: 2.99, // €2,99/μήνα για απεριόριστες κρατήσεις
  UNLIMITED_STRIPE_CENTS: 299,
} as const;