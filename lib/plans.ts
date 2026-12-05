// --- B2B: ΠΑΚΕΤΑ ΚΑΤΑΣΤΗΜΑΤΩΝ (ανά κατάστημα) ---
export type SubscriptionPlanId = "launch_free_6m" | "annual_12m";

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  label: string;
  durationMonths: number;
  price: number; // Συνολικό ποσό ή μηνιαία χρέωση
  monthlyEquivalent: number;
  badge?: string;
  description: string;
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionPlanId, SubscriptionPlan> = {
  launch_free_6m: {
    id: "launch_free_6m",
    label: "Περίοδος Εκκίνησης (6 Μήνες Δωρεάν)",
    durationMonths: 6,
    price: 0,
    monthlyEquivalent: 0,
    badge: "ΔΩΡΕΑΝ ΕΚΚΙΝΗΣΗ",
    description: "6 μήνες δωρεάν πρόσβαση χωρίς δέσμευση, ανά κατάστημα",
  },
  annual_12m: {
    id: "annual_12m",
    label: "12-μηνο Συμβόλαιο (€9,99/μήνα)",
    durationMonths: 12,
    price: 119.88,
    monthlyEquivalent: 9.99,
    badge: "€9,99 / μήνα",
    description: "Πλήρης πρόσβαση για 12 μήνες μετά την περίοδο εκκίνησης",
  },
};

export const PLAN_LIST = Object.values(SUBSCRIPTION_PLANS);

// --- B2C: ΠΑΚΕΤΑ ΚΑΤΑΝΑΛΩΤΩΝ ---
export const CONSUMER_QUOTA = {
  FREE_UNLIMITED_MONTHS: 3, // Πρώτοι 3 μήνες απεριόριστα
  BASIC_MONTHLY_TICKETS: 3, // Μετά τους 3 μήνες: 3 εισιτήρια/μήνα
  UNLIMITED_MONTHLY_PRICE: 3, // €3/μήνα για απεριόριστα
} as const;