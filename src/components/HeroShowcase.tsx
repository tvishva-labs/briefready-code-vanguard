import { lazy, Suspense } from "react";
import {
  ArrowRight,
  Database,
  Play,
  Rocket,
  ShieldCheck,
  Star,
  Zap,
} from "lucide-react";
import type { RobotMood } from "./RobotMascot3D.tsx";

const RobotMascot3D = lazy(() =>
  import("./RobotMascot3D.tsx").then((m) => ({ default: m.RobotMascot3D })),
);

interface HeroShowcaseProps {
  robotMood: RobotMood;
  onTryBakerySample: () => void;
  onSeeHonesty: () => void;
  onJumpToWorkspace: () => void;
}

export function HeroShowcase({
  robotMood,
  onTryBakerySample,
  onSeeHonesty,
  onJumpToWorkspace,
}: HeroShowcaseProps) {
  return (
    <section aria-label="BriefReady introduction" className="relative pt-1 pb-4 space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-4 items-center">
        {/* LEFT SIDE: Copy + CTAs */}
        <div className="lg:col-span-5 space-y-6 relative z-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#00F5D4]/40 bg-[#071832]/90 px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.09em] text-[#E6EEFF] uppercase shadow-[0_0_20px_rgba(0,245,212,0.16)]">
            <Rocket className="h-3.5 w-3.5 text-[#00F5D4]" aria-hidden="true" />
            Brief clarity for freelancers
          </div>

          <h1 className="text-4xl sm:text-5xl xl:text-[56px] font-extrabold tracking-tight leading-[1.05] text-white">
            Don&apos;t guess the
            <br />
            client&apos;s needs.
            <br />
            <span className="relative inline-block pb-2.5">
              <span className="headline-gradient">Clarify them.</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 340 20"
                className="animate-underline-glow absolute left-0 -bottom-1 w-full h-4"
                fill="none"
              >
                <defs>
                  <linearGradient id="swooshGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#873BFF" />
                    <stop offset="50%" stopColor="#2563FF" />
                    <stop offset="100%" stopColor="#00F5D4" />
                  </linearGradient>
                </defs>
                <path
                  d="M3 13C82 3 206 3 336 10"
                  stroke="url(#swooshGrad)"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                />
                <path
                  d="M16 17C102 11 198 11 278 14"
                  stroke="#00F5D4"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  opacity="0.65"
                />
              </svg>
            </span>
          </h1>

          <p className="max-w-lg text-sm sm:text-base font-light leading-relaxed text-[#C2CEE8]">
            Paste the vague message a client sent you. BriefReady sorts it into what&apos;s confirmed,
            unclear and missing &mdash; quoting their own words, verified by code &mdash; then ranks
            the questions that unlock the work.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <button
              type="button"
              onClick={onTryBakerySample}
              className="cta-cyan-solid inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm cursor-pointer"
            >
              <Zap className="h-4 w-4 fill-current" aria-hidden="true" />
              Try the bakery sample
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onSeeHonesty}
              className="cta-ghost inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-medium cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current text-[#00F5D4]" aria-hidden="true" />
              See how it stays honest
            </button>
          </div>
        </div>

        {/* RIGHT SIDE: Exact IMAGE 1 Robot Character & Floating Dashboard Composition */}
        <div className="lg:col-span-7 relative flex items-center justify-center lg:-mr-4">
          <Suspense
            fallback={
              <div
                aria-hidden="true"
                className="w-full max-w-[540px] aspect-[892/726] rounded-3xl bg-[#07142D]/50 animate-pulse"
              />
            }
          >
            <RobotMascot3D
              mood={robotMood}
              size="hero"
              onActionClick={onJumpToWorkspace}
            />
          </Suspense>
        </div>
      </div>

      {/* 4 glowing Trust Feature Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          {
            icon: ShieldCheck,
            title: "Evidence-checked by code",
            desc: "Every confirmed point must match a contiguous quote in the source text.",
            color: "#00F5D4",
          },
          {
            icon: Zap,
            title: "Never guesses",
            desc: "Anything unsupported stays Unclear or Missing — never invented as fact.",
            color: "#38BDF8",
          },
          {
            icon: Star,
            title: "You approve every item",
            desc: "Approve, edit, or reject every point before sharing a single question.",
            color: "#A855F7",
          },
          {
            icon: Database,
            title: "Optional sign-in & storage",
            desc: "Sign in with Google, email, or use Guest Mode. Only projects you save are stored in SQLite.",
            color: "#22C55E",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="glass-panel glass-panel-hover rounded-2xl p-4 flex items-start gap-3"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border"
                style={{
                  borderColor: `${card.color}55`,
                  backgroundColor: `${card.color}18`,
                  color: card.color,
                  boxShadow: `0 0 18px ${card.color}26`,
                }}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-xs font-semibold text-white">{card.title}</h2>
                <p className="mt-0.5 text-[11px] font-light text-[#94A8CE] leading-snug">
                  {card.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
