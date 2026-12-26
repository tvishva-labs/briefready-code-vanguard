import { CheckCircle2, FileText, HelpCircle, Sparkles } from "lucide-react";

interface ParticleSpec {
  id: number;
  left: string;
  top: string;
  size: number;
  color: string;
  delay: string;
  duration: string;
  desktopOnly?: boolean;
}

const PARTICLES: ParticleSpec[] = [
  { id: 1, left: "6%", top: "18%", size: 2.5, color: "#00F5D4", delay: "0s", duration: "9s" },
  { id: 2, left: "14%", top: "68%", size: 2, color: "#38BDF8", delay: "1.4s", duration: "11s" },
  { id: 3, left: "22%", top: "36%", size: 3, color: "#5EFCE0", delay: "0.8s", duration: "12s", desktopOnly: true },
  { id: 4, left: "29%", top: "14%", size: 2, color: "#8B5CF6", delay: "2.2s", duration: "10s", desktopOnly: true },
  { id: 5, left: "38%", top: "82%", size: 2.5, color: "#00F5D4", delay: "3.1s", duration: "13s", desktopOnly: true },
  { id: 6, left: "62%", top: "16%", size: 2.5, color: "#38BDF8", delay: "0.5s", duration: "11.5s", desktopOnly: true },
  { id: 7, left: "71%", top: "79%", size: 3, color: "#A78BFA", delay: "2.6s", duration: "10.5s", desktopOnly: true },
  { id: 8, left: "79%", top: "28%", size: 2, color: "#00F5D4", delay: "1.9s", duration: "12.5s", desktopOnly: true },
  { id: 9, left: "86%", top: "62%", size: 2.5, color: "#8B5CF6", delay: "0.3s", duration: "9.5s" },
  { id: 10, left: "93%", top: "22%", size: 3, color: "#5EFCE0", delay: "2.9s", duration: "11s" },
  { id: 11, left: "11%", top: "48%", size: 1.8, color: "#A78BFA", delay: "4s", duration: "14s", desktopOnly: true },
  { id: 12, left: "19%", top: "84%", size: 2.2, color: "#00F5D4", delay: "1.1s", duration: "10s" },
  { id: 13, left: "83%", top: "86%", size: 2.2, color: "#38BDF8", delay: "3.5s", duration: "13s" },
  { id: 14, left: "91%", top: "44%", size: 1.8, color: "#C4B5FD", delay: "2.0s", duration: "11.5s", desktopOnly: true },
  { id: 15, left: "4%", top: "80%", size: 2, color: "#38BDF8", delay: "0.7s", duration: "12s", desktopOnly: true },
  { id: 16, left: "48%", top: "8%", size: 2, color: "#5EFCE0", delay: "2.4s", duration: "10s" },
  { id: 17, left: "54%", top: "90%", size: 2, color: "#A78BFA", delay: "1.6s", duration: "12s", desktopOnly: true },
  { id: 18, left: "26%", top: "58%", size: 1.8, color: "#38BDF8", delay: "3.8s", duration: "11s", desktopOnly: true },
  { id: 19, left: "75%", top: "48%", size: 2, color: "#00F5D4", delay: "0.9s", duration: "10.5s", desktopOnly: true },
  { id: 20, left: "66%", top: "9%", size: 2, color: "#C4B5FD", delay: "2.8s", duration: "13.5s", desktopOnly: true },
];

const STARS = [
  { id: 1, left: "9%", top: "12%", size: 4, delay: "0.2s", color: "#7CFFE9" },
  { id: 2, left: "24%", top: "24%", size: 3, delay: "1.6s", color: "#E0F2FE", desktopOnly: true },
  { id: 3, left: "76%", top: "15%", size: 4, delay: "0.9s", color: "#DDD6FE" },
  { id: 4, left: "89%", top: "33%", size: 3, delay: "2.5s", color: "#7CFFE9", desktopOnly: true },
  { id: 5, left: "16%", top: "74%", size: 3.5, delay: "3.1s", color: "#BAE6FD" },
  { id: 6, left: "84%", top: "73%", size: 3.5, delay: "1.1s", color: "#C4B5FD" },
  { id: 7, left: "42%", top: "10%", size: 2.5, delay: "2.2s", color: "#E0F2FE", desktopOnly: true },
  { id: 8, left: "58%", top: "86%", size: 2.5, delay: "0.4s", color: "#7CFFE9", desktopOnly: true },
];

/**
 * Lightweight, pure CSS + SVG animated background environment for the Login Page.
 * Layered behind the login card (z-0, pointer-events-none, aria-hidden) with zero 3D libraries.
 */
export function LoginBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#030817]"
      aria-hidden="true"
    >
      {/* 1. Multi-zone cinematic ambient lighting: Teal (left), Electric Blue (center), Violet/Purple (right) */}
      <div
        className="login-glow-drift absolute -left-[14%] top-[-8%] h-[620px] w-[620px] rounded-full blur-[120px]"
        style={{
          background:
            "radial-gradient(circle, rgba(0, 212, 184, 0.28) 0%, rgba(0, 148, 136, 0.14) 42%, transparent 72%)",
        }}
      />
      <div
        className="login-glow-drift-alt absolute left-1/2 top-1/2 h-[540px] w-[760px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[130px]"
        style={{
          background:
            "radial-gradient(ellipse, rgba(37, 99, 255, 0.24) 0%, rgba(14, 165, 233, 0.1) 48%, transparent 74%)",
        }}
      />
      <div
        className="login-glow-drift absolute -right-[12%] top-[10%] h-[600px] w-[600px] rounded-full blur-[125px]"
        style={{
          background:
            "radial-gradient(circle, rgba(139, 92, 246, 0.28) 0%, rgba(88, 28, 135, 0.15) 45%, transparent 72%)",
        }}
      />
      {/* Deep lower teal/violet blend for atmospheric depth */}
      <div
        className="absolute bottom-[-12%] left-[20%] h-[360px] w-[60%] rounded-full blur-[120px]"
        style={{
          background:
            "linear-gradient(90deg, rgba(0, 245, 212, 0.13) 0%, rgba(37, 99, 255, 0.14) 50%, rgba(139, 92, 246, 0.16) 100%)",
        }}
      />

      {/* 2. Slowly drifting soft gradient waves */}
      <div
        className="login-wave-a absolute -inset-x-[15%] top-[12%] h-[340px] opacity-35 blur-[80px]"
        style={{
          background:
            "linear-gradient(105deg, transparent 10%, rgba(0, 245, 212, 0.16) 34%, rgba(37, 99, 255, 0.16) 54%, rgba(139, 92, 246, 0.18) 74%, transparent 90%)",
        }}
      />
      <div
        className="login-wave-b hidden sm:block absolute -inset-x-[15%] bottom-[16%] h-[280px] opacity-30 blur-[85px]"
        style={{
          background:
            "linear-gradient(255deg, transparent 12%, rgba(139, 92, 246, 0.18) 38%, rgba(56, 189, 248, 0.14) 58%, rgba(0, 245, 212, 0.12) 78%, transparent 92%)",
        }}
      />

      {/* 3. Subtle futuristic grid pattern with radial edge mask */}
      <div
        className="animated-grid absolute inset-0 opacity-60"
        style={{
          maskImage:
            "radial-gradient(ellipse 78% 72% at 50% 48%, rgba(0,0,0,0.85) 15%, rgba(0,0,0,0.28) 65%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 78% 72% at 50% 48%, rgba(0,0,0,0.85) 15%, rgba(0,0,0,0.28) 65%, transparent 100%)",
        }}
      />

      {/* 4. Three large, subtle rotating orbital rings framing the card (kept outside the form center) */}
      <svg
        className="hidden sm:block absolute left-1/2 top-1/2 h-[880px] w-[880px] -translate-x-1/2 -translate-y-1/2 opacity-55"
        viewBox="0 0 880 880"
        fill="none"
      >
        <defs>
          <linearGradient id="loginOrbitCyan" x1="0" y1="0" x2="880" y2="880" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00F5D4" stopOpacity="0.65" />
            <stop offset="45%" stopColor="#38BDF8" stopOpacity="0.12" />
            <stop offset="80%" stopColor="#2563FF" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#00F5D4" stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id="loginOrbitViolet" x1="880" y1="0" x2="0" y2="880" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.6" />
            <stop offset="50%" stopColor="#2563FF" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#00F5D4" stopOpacity="0.4" />
          </linearGradient>
          <filter id="loginSoftGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Outer slow cyan/blue ring */}
        <g className="origin-center animate-spin-slow" style={{ transformOrigin: "440px 440px" }}>
          <circle
            cx="440"
            cy="440"
            r="395"
            stroke="url(#loginOrbitCyan)"
            strokeWidth="1.2"
            strokeDasharray="12 10 88 14"
            filter="url(#loginSoftGlow)"
          />
          <circle cx="440" cy="45" r="3.5" fill="#7CFFE9" opacity="0.85" />
          <circle cx="835" cy="440" r="2.8" fill="#38BDF8" opacity="0.7" />
        </g>

        {/* Mid reverse violet/cyan orbital ring */}
        <g className="origin-center animate-spin-reverse-slow" style={{ transformOrigin: "440px 440px" }}>
          <circle
            cx="440"
            cy="440"
            r="325"
            stroke="url(#loginOrbitViolet)"
            strokeWidth="1.4"
            strokeDasharray="120 40 24 30"
            opacity="0.75"
            filter="url(#loginSoftGlow)"
          />
          <circle cx="115" cy="440" r="3" fill="#C4B5FD" opacity="0.85" />
          <circle cx="440" cy="765" r="2.6" fill="#00F5D4" opacity="0.7" />
        </g>

        {/* Inner subtle tilted ellipse ring framing the card perimeter */}
        <g transform="rotate(-14 440 440)" opacity="0.5">
          <ellipse
            cx="440"
            cy="440"
            rx="370"
            ry="295"
            stroke="url(#loginOrbitCyan)"
            strokeWidth="0.9"
            strokeDasharray="4 10"
          />
        </g>
      </svg>

      {/* 5. Soft animated curved light trails + travelling light points */}
      <svg
        className="hidden md:block absolute inset-0 h-full w-full opacity-55"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <defs>
          <linearGradient id="trailCyan" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#00F5D4" stopOpacity="0" />
            <stop offset="50%" stopColor="#00F5D4" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="trailViolet" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0" />
            <stop offset="50%" stopColor="#A78BFA" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#00F5D4" stopOpacity="0" />
          </linearGradient>
          <path id="curvePathLeft" d="M -40 240 C 160 180, 220 430, 390 480" />
          <path id="curvePathRight" d="M 1480 620 C 1270 570, 1210 340, 1050 260" />
          <path id="curvePathTop" d="M 180 -20 C 420 140, 980 60, 1260 190" />
        </defs>

        <use href="#curvePathLeft" stroke="rgba(0,245,212,0.1)" strokeWidth="1" />
        <use
          href="#curvePathLeft"
          stroke="url(#trailCyan)"
          strokeWidth="1.6"
          className="login-trail-sweep"
        />

        <use href="#curvePathRight" stroke="rgba(139,92,246,0.12)" strokeWidth="1" />
        <use
          href="#curvePathRight"
          stroke="url(#trailViolet)"
          strokeWidth="1.6"
          className="login-trail-sweep"
          style={{ animationDelay: "3s" }}
        />

        <use href="#curvePathTop" stroke="rgba(56,189,248,0.08)" strokeWidth="0.9" />
        <use
          href="#curvePathTop"
          stroke="url(#trailCyan)"
          strokeWidth="1.2"
          className="login-trail-sweep"
          style={{ animationDelay: "5.2s", animationDuration: "12s" }}
        />

        {/* Particles travelling along curved SVG paths (hidden under prefers-reduced-motion) */}
        <circle className="motion-reduce:hidden" r="2.8" fill="#7CFFE9" opacity="0.85">
          <animateMotion dur="9s" repeatCount="indefinite" rotate="auto">
            <mpath href="#curvePathLeft" />
          </animateMotion>
        </circle>
        <circle className="motion-reduce:hidden" r="2.5" fill="#C4B5FD" opacity="0.8">
          <animateMotion dur="11s" begin="2s" repeatCount="indefinite" rotate="auto">
            <mpath href="#curvePathRight" />
          </animateMotion>
        </circle>
        <circle className="motion-reduce:hidden" r="2.2" fill="#38BDF8" opacity="0.7">
          <animateMotion dur="14s" begin="1s" repeatCount="indefinite" rotate="auto">
            <mpath href="#curvePathTop" />
          </animateMotion>
        </circle>
      </svg>

      {/* 6. Glowing interconnected AI neural network nodes on left & right outer edges */}
      <svg
        className="hidden lg:block absolute left-0 top-0 h-full w-[30%] opacity-55"
        viewBox="0 0 380 900"
        preserveAspectRatio="xMinYMid meet"
        fill="none"
      >
        {/* Subtle digital circuit traces */}
        <path
          d="M 18 140 H 78 L 108 170 H 158 M 40 720 H 104 L 132 692 H 196 M 10 460 H 64 L 84 480"
          stroke="rgba(0, 245, 212, 0.14)"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <rect x="155" y="167" width="6" height="6" rx="1" fill="#00F5D4" fillOpacity="0.4" />
        <rect x="193" y="689" width="6" height="6" rx="1" fill="#38BDF8" fillOpacity="0.4" />

        {/* Network links */}
        <g stroke="rgba(0, 245, 212, 0.22)" strokeWidth="1">
          <line x1="68" y1="220" x2="178" y2="275" />
          <line x1="178" y1="275" x2="112" y2="410" />
          <line x1="112" y1="410" x2="215" y2="510" />
          <line x1="68" y1="220" x2="112" y2="410" />
          <line x1="112" y1="410" x2="72" y2="590" />
          <line x1="72" y1="590" x2="215" y2="510" />
          <line x1="215" y1="510" x2="164" y2="660" />
        </g>

        {/* Animated pulses travelling along links */}
        <line
          x1="68"
          y1="220"
          x2="178"
          y2="275"
          stroke="#5EFCE0"
          strokeWidth="1.6"
          className="login-net-pulse"
        />
        <line
          x1="112"
          y1="410"
          x2="215"
          y2="510"
          stroke="#38BDF8"
          strokeWidth="1.6"
          className="login-net-pulse"
          style={{ animationDelay: "1.8s" }}
        />
        <line
          x1="72"
          y1="590"
          x2="215"
          y2="510"
          stroke="#00F5D4"
          strokeWidth="1.5"
          className="login-net-pulse"
          style={{ animationDelay: "3.2s" }}
        />

        {/* Nodes */}
        {[
          { cx: 68, cy: 220, r: 4, fill: "#00F5D4" },
          { cx: 178, cy: 275, r: 3.5, fill: "#38BDF8" },
          { cx: 112, cy: 410, r: 4.5, fill: "#5EFCE0" },
          { cx: 215, cy: 510, r: 3.5, fill: "#38BDF8" },
          { cx: 72, cy: 590, r: 3.5, fill: "#00F5D4" },
          { cx: 164, cy: 660, r: 3, fill: "#7CFFE9" },
        ].map((n, i) => (
          <g key={i}>
            <circle cx={n.cx} cy={n.cy} r={n.r + 6} fill={n.fill} fillOpacity="0.12" />
            <circle cx={n.cx} cy={n.cy} r={n.r} fill={n.fill} fillOpacity="0.82" />
          </g>
        ))}
      </svg>

      <svg
        className="hidden lg:block absolute right-0 top-0 h-full w-[30%] opacity-55"
        viewBox="0 0 380 900"
        preserveAspectRatio="xMaxYMid meet"
        fill="none"
      >
        {/* Subtle digital circuit traces */}
        <path
          d="M 362 185 H 294 L 268 211 H 214 M 342 745 H 276 L 248 717 H 184 M 370 430 H 316 L 296 450"
          stroke="rgba(167, 139, 250, 0.16)"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <rect x="208" y="208" width="6" height="6" rx="1" fill="#A78BFA" fillOpacity="0.4" />
        <rect x="178" y="714" width="6" height="6" rx="1" fill="#00F5D4" fillOpacity="0.4" />

        {/* Network links */}
        <g stroke="rgba(167, 139, 250, 0.22)" strokeWidth="1">
          <line x1="312" y1="260" x2="196" y2="318" />
          <line x1="196" y1="318" x2="274" y2="455" />
          <line x1="274" y1="455" x2="176" y2="545" />
          <line x1="312" y1="260" x2="274" y2="455" />
          <line x1="274" y1="455" x2="316" y2="625" />
          <line x1="316" y1="625" x2="176" y2="545" />
          <line x1="176" y1="545" x2="226" y2="670" />
        </g>

        {/* Animated pulses */}
        <line
          x1="312"
          y1="260"
          x2="196"
          y2="318"
          stroke="#C4B5FD"
          strokeWidth="1.6"
          className="login-net-pulse"
          style={{ animationDelay: "0.7s" }}
        />
        <line
          x1="274"
          y1="455"
          x2="176"
          y2="545"
          stroke="#00F5D4"
          strokeWidth="1.6"
          className="login-net-pulse"
          style={{ animationDelay: "2.5s" }}
        />
        <line
          x1="316"
          y1="625"
          x2="274"
          y2="455"
          stroke="#A78BFA"
          strokeWidth="1.5"
          className="login-net-pulse"
          style={{ animationDelay: "3.9s" }}
        />

        {/* Nodes */}
        {[
          { cx: 312, cy: 260, r: 4, fill: "#A78BFA" },
          { cx: 196, cy: 318, r: 3.5, fill: "#38BDF8" },
          { cx: 274, cy: 455, r: 4.5, fill: "#C4B5FD" },
          { cx: 176, cy: 545, r: 3.5, fill: "#00F5D4" },
          { cx: 316, cy: 625, r: 3.5, fill: "#8B5CF6" },
          { cx: 226, cy: 670, r: 3, fill: "#5EFCE0" },
        ].map((n, i) => (
          <g key={i}>
            <circle cx={n.cx} cy={n.cy} r={n.r + 6} fill={n.fill} fillOpacity="0.12" />
            <circle cx={n.cx} cy={n.cy} r={n.r} fill={n.fill} fillOpacity="0.82" />
          </g>
        ))}
      </svg>

      {/* 7. Floating holographic elements around the card at different depths */}
      {/* Top-left: Small glowing AI symbol */}
      <div
        className="login-holo-a hidden md:flex fixed left-[14%] top-[20%] h-11 w-11 items-center justify-center rounded-2xl border border-[#00F5D4]/30 bg-[#051829]/45 backdrop-blur-md shadow-[0_0_24px_rgba(0,245,212,0.18)] opacity-75"
      >
        <Sparkles className="h-5 w-5 text-[#5EFCE0]" strokeWidth={1.6} />
      </div>

      {/* Left-lower: Client brief document outline (slightly deeper/softer) */}
      <div
        className="login-holo-b hidden md:flex fixed left-[18%] bottom-[24%] h-14 w-12 items-center justify-center rounded-2xl border border-[#38BDF8]/25 bg-[#07152D]/40 backdrop-blur-sm shadow-[0_0_20px_rgba(56,189,248,0.14)] opacity-60 -rotate-6"
        style={{ animationDelay: "1.4s" }}
      >
        <FileText className="h-6 w-6 text-[#7DD3FC]" strokeWidth={1.4} />
      </div>

      {/* Top-right: Floating verification checkmark */}
      <div
        className="login-holo-b hidden md:flex fixed right-[16%] top-[22%] h-11 w-11 items-center justify-center rounded-2xl border border-[#00F5D4]/30 bg-[#06202C]/45 backdrop-blur-md shadow-[0_0_24px_rgba(0,245,212,0.2)] opacity-70 rotate-3"
        style={{ animationDelay: "0.8s" }}
      >
        <CheckCircle2 className="h-5 w-5 text-[#00F5D4]" strokeWidth={1.6} />
      </div>

      {/* Right-lower: Clarification question mark */}
      <div
        className="login-holo-a hidden md:flex fixed right-[15%] bottom-[26%] h-12 w-12 items-center justify-center rounded-2xl border border-[#A78BFA]/30 bg-[#140E2E]/45 backdrop-blur-md shadow-[0_0_24px_rgba(139,92,246,0.22)] opacity-65"
        style={{ animationDelay: "2.1s" }}
      >
        <HelpCircle className="h-5 w-5 text-[#C4B5FD]" strokeWidth={1.6} />
      </div>

      {/* Distant mini holographic AI badge (mobile-safe subtle touch) */}
      <div
        className="login-holo-a flex md:hidden fixed left-5 top-8 h-9 w-9 items-center justify-center rounded-xl border border-[#00F5D4]/25 bg-[#051829]/40 opacity-50"
      >
        <Sparkles className="h-4 w-4 text-[#5EFCE0]" strokeWidth={1.6} />
      </div>
      <div
        className="login-holo-b flex md:hidden fixed right-5 top-10 h-9 w-9 items-center justify-center rounded-xl border border-[#A78BFA]/25 bg-[#140E2E]/40 opacity-50"
      >
        <CheckCircle2 className="h-4 w-4 text-[#C4B5FD]" strokeWidth={1.6} />
      </div>

      {/* 8. Floating particles and twinkling stars */}
      {PARTICLES.map((p) => (
        <span
          key={p.id}
          className={`login-particle absolute rounded-full ${p.desktopOnly ? "hidden md:block" : ""}`}
          style={{
            left: p.left,
            top: p.top,
            width: `${p.size}px`,
            height: `${p.size}px`,
            backgroundColor: p.color,
            boxShadow: `0 0 ${p.size * 4}px ${p.color}`,
            animationDelay: p.delay,
            animationDuration: p.duration,
          }}
        />
      ))}

      {STARS.map((s) => (
        <span
          key={s.id}
          className={`login-star absolute rounded-full ${s.desktopOnly ? "hidden sm:block" : ""}`}
          style={{
            left: s.left,
            top: s.top,
            width: `${s.size}px`,
            height: `${s.size}px`,
            backgroundColor: s.color,
            boxShadow: `0 0 10px ${s.color}, 0 0 20px rgba(0, 245, 212, 0.35)`,
            animationDelay: s.delay,
          }}
        />
      ))}

      {/* 9. Bottom glowing energy wave (cyan line + violet accents + soft reflection & blur) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 h-32 sm:h-40 overflow-hidden">
        {/* Soft upward glow reflection */}
        <div
          className="absolute inset-x-0 bottom-0 h-24 opacity-45 blur-2xl"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(0, 245, 212, 0.25) 28%, rgba(56, 189, 248, 0.22) 52%, rgba(139, 92, 246, 0.28) 76%, transparent 100%)",
          }}
        />
        <svg
          className="login-wave-a absolute -left-[6%] bottom-0 h-full w-[112%]"
          viewBox="0 0 1440 160"
          preserveAspectRatio="none"
          fill="none"
        >
          <defs>
            <linearGradient id="loginWaveLineA" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00F5D4" stopOpacity="0" />
              <stop offset="22%" stopColor="#00F5D4" stopOpacity="0.8" />
              <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.9" />
              <stop offset="78%" stopColor="#8B5CF6" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="loginWaveFillA" x1="0" y1="0" x2="0" y2="160" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00F5D4" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#030817" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M 0 112 C 260 66, 480 142, 740 100 C 990 58, 1210 132, 1440 94 L 1440 160 L 0 160 Z"
            fill="url(#loginWaveFillA)"
          />
          <path
            d="M 0 112 C 260 66, 480 142, 740 100 C 990 58, 1210 132, 1440 94"
            stroke="url(#loginWaveLineA)"
            strokeWidth="1.6"
            opacity="0.85"
          />
          <path
            d="M 0 112 C 260 66, 480 142, 740 100 C 990 58, 1210 132, 1440 94"
            stroke="url(#loginWaveLineA)"
            strokeWidth="6"
            opacity="0.22"
            style={{ filter: "blur(5px)" }}
          />
        </svg>

        <svg
          className="login-wave-b hidden sm:block absolute -left-[6%] bottom-0 h-full w-[112%]"
          viewBox="0 0 1440 160"
          preserveAspectRatio="none"
          fill="none"
        >
          <defs>
            <linearGradient id="loginWaveLineB" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0" />
              <stop offset="30%" stopColor="#A78BFA" stopOpacity="0.5" />
              <stop offset="65%" stopColor="#00F5D4" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#00F5D4" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M 0 128 C 290 148, 520 84, 810 118 C 1060 146, 1260 88, 1440 114"
            stroke="url(#loginWaveLineB)"
            strokeWidth="1.2"
            opacity="0.7"
          />
        </svg>
      </div>
    </div>
  );
}
