import React from "react";

interface LogoProps {
  size?: "sm" | "md" | "lg" | "xl";
  showText?: boolean;
  layout?: "horizontal" | "vertical";
  variant?: "mark-only" | "full";
  className?: string;
}

export function Logo({
  size = "md",
  showText = false,
  layout = "horizontal",
  variant = "mark-only",
  className = "",
}: LogoProps) {
  // Determine dimensions
  const dimensions = {
    sm: { box: "h-8 w-8", text: "text-lg" },
    md: { box: "h-10 w-10", text: "text-2xl" },
    lg: { box: "h-16 w-16", text: "text-4xl" },
    xl: { box: "h-24 w-24", text: "text-6xl" },
  }[size];

  const isVertical = layout === "vertical";

  return (
    <div
      className={`inline-flex ${
        isVertical ? "flex-col items-center text-center space-y-3" : "items-center space-x-3"
      } ${className}`}
    >
      {/* Logo Icon SVG */}
      <div className={`relative ${dimensions.box} flex-shrink-0`}>
        <svg
          viewBox="0 0 100 100"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full drop-shadow-md transition-transform duration-300 hover:scale-105"
        >
          <defs>
            <linearGradient id="brandGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6366F1" /> {/* Indigo 500 */}
              <stop offset="50%" stopColor="#3B82F6" /> {/* Blue 500 */}
              <stop offset="100%" stopColor="#14B8A6" /> {/* Teal 500 */}
            </linearGradient>
            <linearGradient id="strokeGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#e0f2fe" />
            </linearGradient>
            <linearGradient id="markGradientOnly" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#4F46E5" />
              <stop offset="50%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#0D9488" />
            </linearGradient>
          </defs>

          {variant === "full" ? (
            <>
              {/* Rounded background container */}
              <rect width="100" height="100" rx="24" fill="url(#brandGradient)" />
              {/* White stylized E-Signature mark */}
              <path
                d="M72 30C58 26 38 28 34 38C30 48 42 50 54 48C62 47 68 43 60 55C52 67 36 65 30 72C24 79 38 82 52 80C64 78 82 72 88 68"
                stroke="url(#strokeGradient)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Glowing interactive signing point */}
              <circle cx="88" cy="68" r="4.5" fill="#10B981" />
            </>
          ) : (
            <>
              {/* Colorful stylized E-Signature mark on transparent bg */}
              <path
                d="M72 30C58 26 38 28 34 38C30 48 42 50 54 48C62 47 68 43 60 55C52 67 36 65 30 72C24 79 38 82 52 80C64 78 82 72 88 68"
                stroke="url(#markGradientOnly)"
                strokeWidth="8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Dynamic point */}
              <circle cx="88" cy="68" r="5" fill="#0D9488" />
            </>
          )}
        </svg>
      </div>

      {/* Brand Text */}
      {showText && (
        <span
          className={`font-sans font-extrabold tracking-tight bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-950 dark:from-white dark:via-blue-100 dark:to-teal-50 bg-clip-text text-transparent ${dimensions.text}`}
        >
          E<span className="font-semibold text-indigo-600 dark:text-teal-400 font-sans">-</span>Sign
        </span>
      )}
    </div>
  );
}
