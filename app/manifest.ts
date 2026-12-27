import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Boost Out · Eat · Drink · Save",
    short_name: "Boost Out",
    description:
      "Δυναμικές εκπτώσεις έως 50% σε εστιατόρια, καφέ και μπαρ σε πραγματικό χρόνο.",
    start_url: "/explore",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0A0A0C",
    theme_color: "#0A0A0C",
    lang: "el",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}