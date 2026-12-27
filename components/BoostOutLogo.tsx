"use client";

interface BoostOutLogoProps {
  variant?: "default" | "transparent";
  className?: string;
  showTagline?: boolean;
}

export function BoostOutLogo({
  variant = "default",
  className = "h-12 w-auto",
}: BoostOutLogoProps) {
  const src = variant === "transparent" ? "/logo-diafano.png" : "/logo.png";

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={src}
      alt="Boost Out · Eat · Drink · Save"
      className={`block object-contain ${variant === "default" ? "rounded-xl" : ""} ${className}`}
    />
  );
}