export interface FeatureGroup {
  title: string;
  items: readonly string[];
}

export const FEATURE_GROUPS: readonly FeatureGroup[] = [
  {
    title: "Χώρος",
    items: [
      "Τραπέζια έξω",
      "Θερμαινόμενος εξωτερικός χώρος",
      "Εσωτερικός χώρος",
      "Ταράτσα/θέα",
      "Κήπος",
      "Χώρος για καπνιστές",
    ],
  },
  {
    title: "Για ποιον είναι",
    items: [
      "Φιλικό για κατοικίδια",
      "Φιλικό για παιδιά",
      "Μεγάλες παρέες",
      "Για ραντεβού",
      "Για δουλειά με laptop, με Wi-Fi",
    ],
  },
  {
    title: "Πρόσβαση και ανέσεις",
    items: [
      "Πρόσβαση με αμαξίδιο",
      "Πάρκινγκ κοντά",
      "Πληρωμή με κάρτα",
      "Ζωντανή μουσική",
    ],
  },
  {
    title: "Διατροφή",
    items: ["Vegan/vegetarian επιλογές", "Χωρίς γλουτένη"],
  },
] as const;

export const ALL_VENUE_FEATURES: readonly string[] = FEATURE_GROUPS.flatMap(
  (g) => g.items
);

export const CONSUMER_CATEGORIES = [
  { key: "Όλα", icon: "✨" },
  { key: "Καφές", icon: "☕" },
  { key: "Φαγητό", icon: "🍽️" },
  { key: "Ποτό", icon: "🍸" },
  { key: "Brunch", icon: "🥐" },
  { key: "Πίτσα", icon: "🍕" },
  { key: "Γλυκό", icon: "🍰" },
] as const;

export const CAROUSEL_SECTIONS = [
  { icon: "☕", title: "Καφές", catKey: "Καφές" },
  { icon: "🍽️", title: "Φαγητό", catKey: "Φαγητό" },
  { icon: "🍸", title: "Ποτό", catKey: "Ποτό" },
  { icon: "🥐", title: "Brunch", catKey: "Brunch" },
  { icon: "🍕", title: "Πίτσα", catKey: "Πίτσα" },
  { icon: "🍰", title: "Γλυκά", catKey: "Γλυκό" },
] as const;

/** Αντιστοιχίζει οποιαδήποτε κατηγορία καταστήματος από το Firestore στις 6 βασικές κατηγορίες πελάτη */
export function normalizeConsumerCategory(rawCategory?: string): string {
  const c = (rawCategory || "").toLowerCase();
  if (c.includes("πίτσ") || c.includes("πιτσ") || c.includes("pizza")) {
    return "Πίτσα";
  }
  if (c.includes("brunch") || c.includes("πρωιν")) {
    return "Brunch";
  }
  if (c.includes("καφ") || c.includes("coffee") || c.includes("cafe")) {
    return "Καφές";
  }
  if (
    c.includes("ποτ") ||
    c.includes("bar") ||
    c.includes("μπαρ") ||
    c.includes("κοκτ") ||
    c.includes("cocktail") ||
    c.includes("wine") ||
    c.includes("ουζ")
  ) {
    return "Ποτό";
  }
  if (
    c.includes("γλυκ") ||
    c.includes("ζαχαροπλ") ||
    c.includes("παγωτ") ||
    c.includes("gelato")
  ) {
    return "Γλυκό";
  }
  return "Φαγητό";
}

/** Υπολογισμός απόστασης σε μέτρα (Haversine) */
export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function formatDistanceEl(meters: number): string {
  if (meters < 1000) return `${meters} μ.`;
  return `${(meters / 1000).toLocaleString("el-GR", {
    maximumFractionDigits: 1,
  })} χλμ.`;
}