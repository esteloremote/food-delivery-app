export function BoostOutLogo({ showTagline = true }: { showTagline?: boolean }) {
  return (
    <div className="flex items-center gap-3 group">
      <div className="w-11 h-11 rounded-2xl bg-[#09090B] flex items-center justify-center shadow-md border border-orange-500/50 shrink-0">
        <svg
          width="38"
          height="38"
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="Boost Out Logo"
        >
          <path
            d="M9 17V30C9 32.2 10.6 34 12.6 34V52H14.8V34C16.8 34 18.4 32.2 18.4 30V17H16.6V26.5H15.2V17H13.4V26.5H12V17H9Z"
            fill="#E4E4E7"
          />
          <path
            d="M51 17C48.5 17 47 21 47 28V34H49.4V52H51.8V17H51Z"
            fill="#E4E4E7"
          />
          <circle
            cx="32"
            cy="28"
            r="14"
            stroke="#F97316"
            strokeWidth="4.5"
            fill="#111114"
          />
          <circle
            cx="32"
            cy="28"
            r="10.5"
            stroke="#FFFFFF"
            strokeWidth="1.2"
            strokeOpacity="0.35"
            fill="none"
          />
          <path
            d="M32 21.5V28L36.8 31.2"
            stroke="#FFFFFF"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="28" r="2" fill="#F97316" />
          <g transform="translate(41, 31) rotate(12)">
            <path
              d="M5 0H18L22 6L18 19H2L0 6L5 0Z"
              fill="#F97316"
              stroke="#09090B"
              strokeWidth="1.5"
            />
            <circle cx="11" cy="4.5" r="1.6" fill="#09090B" />
            <text
              x="11"
              y="15.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontWeight="900"
              fontSize="10"
            >
              %
            </text>
          </g>
        </svg>
      </div>
      <div className="flex flex-col">
        <span className="font-black text-xl tracking-tight leading-none">
          Boost <span className="text-orange-500">Out</span>
        </span>
        {showTagline && (
          <span className="text-[10px] font-semibold tracking-wide text-text-muted mt-0.5">
            Eat · Drink · Save • Off-Peak Discounts
          </span>
        )}
      </div>
    </div>
  );
}