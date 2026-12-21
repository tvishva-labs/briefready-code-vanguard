import { useEffect, useState } from "react";

const STARS = [
  { x: 6, y: 12, s: 2, d: 0 },
  { x: 14, y: 38, s: 1.5, d: 0.9 },
  { x: 22, y: 74, s: 2, d: 1.6 },
  { x: 31, y: 18, s: 1.5, d: 2.3 },
  { x: 42, y: 58, s: 2, d: 0.4 },
  { x: 54, y: 10, s: 2.5, d: 1.2 },
  { x: 63, y: 42, s: 1.5, d: 2.8 },
  { x: 74, y: 15, s: 2, d: 0.6 },
  { x: 82, y: 66, s: 2.5, d: 1.9 },
  { x: 91, y: 28, s: 1.5, d: 0.2 },
  { x: 95, y: 80, s: 2, d: 2.5 },
  { x: 18, y: 88, s: 1.5, d: 1.1 },
  { x: 48, y: 84, s: 2, d: 0.7 },
  { x: 70, y: 92, s: 1.5, d: 2.1 },
  { x: 86, y: 8, s: 2, d: 1.4 },
  { x: 36, y: 34, s: 1.5, d: 3.1 },
];

export function AmbientBackdrop() {
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const handleMove = (e: MouseEvent) => {
      setCursor({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener("pointermove", handleMove, { passive: true });
    return () => window.removeEventListener("pointermove", handleMove);
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Subtle animated neon grid */}
      <div className="animated-grid absolute inset-0 opacity-75" />

      {/* Cursor-responsive soft lighting */}
      {cursor && (
        <div
          className="hidden md:block absolute h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-35 transition-transform duration-150 ease-out"
          style={{
            left: cursor.x,
            top: cursor.y,
            background:
              "radial-gradient(circle, rgba(0,245,212,0.16) 0%, rgba(37,99,255,0.08) 42%, transparent 72%)",
          }}
        />
      )}

      {/* Glowing gradient orbs */}
      <div
        className="orb-float-a absolute -top-24 -left-24 h-[420px] w-[420px] rounded-full blur-3xl opacity-35"
        style={{ background: "radial-gradient(circle, #00F5D4 0%, transparent 70%)" }}
      />
      <div
        className="orb-float-b absolute top-16 -right-28 h-[480px] w-[480px] rounded-full blur-3xl opacity-40"
        style={{ background: "radial-gradient(circle, #873BFF 0%, transparent 70%)" }}
      />
      <div
        className="orb-float-a absolute bottom-0 left-1/3 h-[380px] w-[380px] rounded-full blur-3xl opacity-25"
        style={{ background: "radial-gradient(circle, #2563FF 0%, transparent 70%)" }}
      />

      {/* Twinkling stars / particles */}
      {STARS.map((star, idx) => (
        <span
          key={idx}
          className="star-dot absolute rounded-full"
          style={{
            left: `${star.x}%`,
            top: `${star.y}%`,
            width: `${star.s}px`,
            height: `${star.s}px`,
            backgroundColor: idx % 3 === 0 ? "#00F5D4" : idx % 3 === 1 ? "#A78BFA" : "#60A5FA",
            boxShadow:
              idx % 3 === 0
                ? "0 0 8px rgba(0,245,212,0.85)"
                : "0 0 8px rgba(135,59,255,0.8)",
            animationDelay: `${star.d}s`,
          }}
        />
      ))}

      {/* Subtle bottom neon waves */}
      <svg
        className="absolute bottom-0 left-0 w-full h-44 opacity-30"
        viewBox="0 0 1440 180"
        preserveAspectRatio="none"
        fill="none"
      >
        <defs>
          <linearGradient id="waveCyan" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#00F5D4" stopOpacity="0.65" />
            <stop offset="48%" stopColor="#2563FF" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#873BFF" stopOpacity="0.6" />
          </linearGradient>
        </defs>
        <path
          d="M0 120C240 60 440 165 720 110C1000 55 1200 150 1440 96V180H0V120Z"
          fill="url(#waveCyan)"
          fillOpacity="0.22"
        />
        <path
          d="M0 120C240 60 440 165 720 110C1000 55 1200 150 1440 96"
          stroke="url(#waveCyan)"
          strokeWidth="1.6"
        />
      </svg>
    </div>
  );
}
