import { useState, type MouseEvent } from "react";
import { AlertCircle, CheckCircle2, HelpCircle } from "lucide-react";

export type RobotMood =
  | "idle"
  | "curious"
  | "scanning"
  | "happy"
  | "thinking"
  | "pointing";

interface RobotMascot3DProps {
  mood: RobotMood;
  size?: "hero" | "compact";
  statusLabel?: string;
  className?: string;
  onActionClick?: () => void;
}

// High-resolution master reference matching IMAGE 1 exactly (1672 x 941).
const IMAGE_1_SRC = "/assets/aistudio/image_77338834.png";

// Pixel-exact crop geometry derived from 1672 x 941:
// Hero stage: x=780..1672 (892px), y=90..816 (726px)
//   - Cleanly excludes navbar (y<=81), "the" text (x<=778), CTA button (x<=758), and trust bar (y>=819)
//   - Preserves 100% of robot, purple ears, antenna, hands on dashboard edge, dashboard, AI/check/? icons, rings & pedestal
const HERO_CROP_STYLE = {
  width: "187.44%",
  height: "129.61%",
  left: "-87.44%",
  top: "-12.40%",
  maxWidth: "none",
} as const;

// Compact companion: x=1074..1560 (486px), y=94..352 (258px)
//   - Frames the exact IMAGE 1 robot character (antenna, helmet, purple ear pods, glossy black face,
//     curved cyan glowing eyes & smile, and both rounded white hands resting on the dashboard top edge)
const COMPACT_CROP_STYLE = {
  width: "344.03%",
  height: "364.73%",
  left: "-220.99%",
  top: "-36.43%",
  maxWidth: "none",
} as const;

const MOOD_META: Record<
  RobotMood,
  { color: string; glow: string; label: string; tilt: string }
> = {
  idle: {
    color: "#00F5D4",
    glow: "rgba(0, 245, 212, 0.34)",
    label: "Ready to clarify",
    tilt: "rotate(0deg)",
  },
  curious: {
    color: "#38BDF8",
    glow: "rgba(56, 189, 248, 0.4)",
    label: "Reading your brief...",
    tilt: "rotate(-1.8deg) scale(1.02)",
  },
  scanning: {
    color: "#00F5D4",
    glow: "rgba(0, 245, 212, 0.52)",
    label: "Scanning & verifying...",
    tilt: "scale(1.03)",
  },
  happy: {
    color: "#22C55E",
    glow: "rgba(34, 197, 94, 0.42)",
    label: "Brief verified",
    tilt: "scale(1.025)",
  },
  thinking: {
    color: "#F59E0B",
    glow: "rgba(245, 158, 11, 0.42)",
    label: "Unclear items spotted",
    tilt: "rotate(1.6deg)",
  },
  pointing: {
    color: "#F43F5E",
    glow: "rgba(244, 63, 94, 0.42)",
    label: "Missing details found",
    tilt: "rotate(-2deg)",
  },
};

export function RobotMascot3D({
  mood,
  size = "hero",
  statusLabel,
  className = "",
  onActionClick,
}: RobotMascot3DProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const meta = MOOD_META[mood];

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (size !== "hero") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-py * 6).toFixed(2)),
      ry: Number((px * 7).toFixed(2)),
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  if (size === "compact") {
    return (
      <div
        className={`relative flex flex-col items-center gap-2.5 select-none ${className}`}
        aria-label={`BriefReady AI Assistant — ${statusLabel || meta.label}`}
      >
        {/* Floating mood indicator badge */}
        {mood === "thinking" && (
          <div className="animate-orbit-float absolute -top-2.5 right-3 z-20 flex h-8 w-8 items-center justify-center rounded-xl border border-[#F59E0B]/75 bg-[#2E1E08]/95 text-[#FCD34D] shadow-[0_0_18px_rgba(245,158,11,0.5)]">
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
          </div>
        )}
        {mood === "happy" && (
          <div className="animate-orbit-float absolute -top-2.5 right-3 z-20 flex h-8 w-8 items-center justify-center rounded-xl border border-[#22C55E]/75 bg-[#0A2C1E]/95 text-[#4ADE80] shadow-[0_0_18px_rgba(34,197,94,0.5)]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          </div>
        )}
        {mood === "pointing" && (
          <div className="animate-orbit-float absolute -top-2.5 left-3 z-20 flex h-8 w-8 items-center justify-center rounded-xl border border-[#F43F5E]/75 bg-[#320B1C]/95 text-[#FB7185] shadow-[0_0_18px_rgba(244,63,94,0.5)]">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
          </div>
        )}

        {/* Exact IMAGE 1 robot companion portal */}
        <div className="animate-hero-float w-full max-w-[280px]">
          <div
            className="relative w-full aspect-[486/258] overflow-hidden rounded-2xl border bg-[#030B1D] transition-all duration-300"
            style={{
              borderColor: `${meta.color}70`,
              boxShadow: `0 0 28px ${meta.glow}, inset 0 0 24px rgba(0,0,0,0.45)`,
              transform: meta.tilt,
            }}
          >
            <img
              src={IMAGE_1_SRC}
              alt="BriefReady AI robot assistant leaning forward with curved glowing cyan eyes and smile"
              draggable={false}
              className="pointer-events-none absolute select-none"
              style={COMPACT_CROP_STYLE}
            />

            {/* Soft vignette so edges blend cleanly into dark portal */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "linear-gradient(to right, #030B1D 0%, transparent 9%, transparent 92%, #030B1D 100%), linear-gradient(to bottom, rgba(3,8,23,0.45) 0%, transparent 10%, transparent 82%, #030817 100%)",
              }}
            />

            {/* Live scanning laser bar active ONLY while analysing */}
            {mood === "scanning" && (
              <div
                aria-hidden="true"
                className="animate-scan-beam pointer-events-none absolute inset-x-0 z-10 h-10 bg-gradient-to-b from-transparent via-[#00F5D4]/35 to-transparent"
              >
                <div className="absolute top-1/2 inset-x-0 h-[2px] bg-[#00F5D4] shadow-[0_0_16px_#00F5D4,0_0_28px_#00F5D4]" />
              </div>
            )}
          </div>
        </div>

        {statusLabel && (
          <div
            className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-medium text-white shadow-lg"
            style={{
              borderColor: `${meta.color}66`,
              backgroundColor: "rgba(6, 13, 33, 0.92)",
            }}
          >
            <span
              className={`h-2 w-2 rounded-full ${mood === "scanning" ? "animate-live-pulse" : ""}`}
              style={{ backgroundColor: meta.color, boxShadow: `0 0 8px ${meta.color}` }}
              aria-hidden="true"
            />
            {statusLabel}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full select-none ${className}`}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      aria-label={`BriefReady AI robot mascot interacting with floating analysis dashboard — ${statusLabel || meta.label}`}
      style={{ perspective: "1200px" }}
    >
      {/* Ambient pulsing cyan & violet glow behind the IMAGE 1 composition */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-6 -z-10 rounded-full blur-3xl opacity-45 transition-all duration-500"
        style={{
          background: `radial-gradient(circle at 58% 36%, ${meta.glow} 0%, rgba(135,59,255,0.34) 46%, rgba(37,99,255,0.22) 68%, transparent 80%)`,
        }}
      />

      {/* Subtle animated orbital ring accent behind the dashboard */}
      <div
        aria-hidden="true"
        className="pointer-events-none hidden sm:flex items-center justify-center absolute inset-0 -z-10"
      >
        <div className="animate-spin-slow h-[88%] w-[88%] rounded-full border border-dashed border-[#00F5D4]/20" />
        <div className="animate-spin-reverse-slow absolute h-[98%] w-[98%] rounded-full border border-[#873BFF]/20" />
      </div>

      {/* 3D tilt-interactive container holding the EXACT IMAGE 1 artwork */}
      <div
        className="animate-hero-float relative mx-auto w-full max-w-[760px] transition-transform duration-300 ease-out"
        style={{
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transformStyle: "preserve-3d",
        }}
      >
        <div
          className="relative w-full aspect-[892/726] overflow-hidden rounded-3xl"
          style={{
            // Feather outer edges so the deep navy artwork melts seamlessly into #030817
            WebkitMaskImage:
              "linear-gradient(to right, transparent 0%, black 5%, black 96%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 5%, black 91%, transparent 100%)",
            WebkitMaskComposite: "source-in",
            maskImage:
              "linear-gradient(to right, transparent 0%, black 5%, black 96%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 5%, black 91%, transparent 100%)",
            maskComposite: "intersect",
          }}
        >
          <img
            src={IMAGE_1_SRC}
            alt="BriefReady 3D robot assistant with rounded white helmet, glossy black digital face, glowing cyan curved eyes and smile, purple metallic ear pieces, and small antenna leaning over a floating glassmorphism BriefReady analysis dashboard"
            draggable={false}
            className="pointer-events-none absolute select-none"
            style={HERO_CROP_STYLE}
          />

          {/* Soft ambient shadow blend at the very bottom pedestal edge */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[10%]"
            style={{
              background: "linear-gradient(to bottom, transparent 0%, #030817 100%)",
            }}
          />

          {/* Dynamic scanning shimmer over the floating dashboard while live analysis runs */}
          {mood === "scanning" && (
            <div
              aria-hidden="true"
              className="animate-scan-beam pointer-events-none absolute inset-x-[12%] z-10 h-16 bg-gradient-to-b from-transparent via-[#00F5D4]/32 to-transparent"
            >
              <div className="absolute top-1/2 inset-x-0 h-[2px] bg-[#00F5D4] shadow-[0_0_20px_#00F5D4,0_0_38px_#00F5D4]" />
            </div>
          )}

          {/* Optional interactive click target over the dashboard's "Editable brief →" area */}
          {onActionClick && (
            <button
              type="button"
              onClick={onActionClick}
              aria-label="Scroll to the BriefReady live analysis workspace"
              className="absolute bottom-[11%] right-[8%] h-[11%] w-[30%] rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00F5D4]"
              title="Open the live analyser"
            />
          )}
        </div>
      </div>

      {/* Subtle reactive mood indicator floating below pedestal when active */}
      {statusLabel && (
        <div className="mt-1 flex justify-center">
          <div
            className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-[11px] font-medium text-white shadow-lg"
            style={{
              borderColor: `${meta.color}55`,
              backgroundColor: "rgba(6, 13, 33, 0.88)",
            }}
          >
            <span
              className={`h-2 w-2 rounded-full ${mood === "scanning" ? "animate-live-pulse" : ""}`}
              style={{ backgroundColor: meta.color, boxShadow: `0 0 8px ${meta.color}` }}
              aria-hidden="true"
            />
            {statusLabel}
          </div>
        </div>
      )}
    </div>
  );
}
