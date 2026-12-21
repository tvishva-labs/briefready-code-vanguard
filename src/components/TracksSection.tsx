import { ArrowUpRight } from 'lucide-react';
import { TRACKS } from '../data/hackathonData';
import { SafeImage } from './SafeImage';

interface TracksSectionProps {
  onSelectTrack: (trackId: string) => void;
}

function CivicDiagramVisual() {
  return (
    <div
      aria-hidden="true"
      className="h-full min-h-[220px] w-full bg-[#0F172A] p-6 flex flex-col justify-between text-slate-200 relative overflow-hidden"
    >
      <div className="flex items-center justify-between text-xs font-mono text-slate-400">
        <span>Transit &amp; Civic Graph</span>
        <span className="tabular-nums">SF Bay · Open Feed</span>
      </div>

      <svg
        viewBox="0 0 360 120"
        className="w-full h-auto my-4"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <line x1="20" y1="60" x2="340" y2="60" stroke="#334155" strokeWidth="1.5" />
        <path d="M40 95 L120 40 L210 60 L290 25 L335 60" stroke="#60A5FA" strokeWidth="2" />
        <path d="M40 60 L120 85 L210 60 L290 88" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="4 4" />
        <circle cx="40" cy="95" r="5" fill="#1D4ED8" stroke="#DBEAFE" strokeWidth="1.5" />
        <circle cx="120" cy="40" r="5" fill="#1D4ED8" stroke="#DBEAFE" strokeWidth="1.5" />
        <circle cx="210" cy="60" r="6" fill="#FFFFFF" stroke="#1D4ED8" strokeWidth="2" />
        <circle cx="290" cy="25" r="5" fill="#1D4ED8" stroke="#DBEAFE" strokeWidth="1.5" />
        <circle cx="335" cy="60" r="4" fill="#94A3B8" />
        <circle cx="120" cy="85" r="4" fill="#64748B" />
        <circle cx="290" cy="88" r="4" fill="#64748B" />
      </svg>

      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Public APIs · Accessibility · Hardware</span>
        <span className="font-mono text-slate-300 tabular-nums">14 nodes</span>
      </div>
    </div>
  );
}

export function TracksSection({ onSelectTrack }: TracksSectionProps) {
  const [devTrack, climateTrack, hardwareTrack, civicTrack] = TRACKS;

  return (
    <section id="tracks" className="max-w-6xl mx-auto px-6 py-20 lg:py-24 scroll-mt-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-[#1D4ED8] mb-2">Challenge tracks</p>
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900">
            Four problems worth spending a weekend on
          </h2>
        </div>
        <p className="text-sm text-slate-600 max-w-sm leading-relaxed">
          Teams enter one primary track for judging. Pick any card below to pre-select it when registering.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <article className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
            <SafeImage
              src={devTrack.image!}
              alt={devTrack.imageAlt!}
              fallbackTitle={devTrack.title}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-6 sm:p-8 flex flex-col flex-1 justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-3">
                <span>{devTrack.focusAreas}</span>
                <span className="font-mono text-slate-900 font-medium tabular-nums">
                  {devTrack.prize} track prize
                </span>
              </div>
              <h3 className="text-2xl font-semibold tracking-tight text-slate-900 mb-2.5">
                {devTrack.index}. {devTrack.title}
              </h3>
              <p className="text-[15px] text-slate-600 leading-relaxed max-w-[62ch]">
                {devTrack.summary}
              </p>
            </div>
            <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs text-slate-500">Deliverable: {devTrack.deliverable}</span>
              <button
                type="button"
                onClick={() => onSelectTrack(devTrack.id)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1D4ED8] hover:text-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Enter track
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </article>

        <article className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
            <SafeImage
              src={climateTrack.image!}
              alt={climateTrack.imageAlt!}
              fallbackTitle={climateTrack.title}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-6 sm:p-8 flex flex-col flex-1 justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-3">
                <span>{climateTrack.focusAreas}</span>
                <span className="font-mono text-slate-900 font-medium tabular-nums">
                  {climateTrack.prize} track prize
                </span>
              </div>
              <h3 className="text-2xl font-semibold tracking-tight text-slate-900 mb-2.5">
                {climateTrack.index}. {climateTrack.title}
              </h3>
              <p className="text-[15px] text-slate-600 leading-relaxed">
                {climateTrack.summary}
              </p>
            </div>
            <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs text-slate-500">Real datasets required</span>
              <button
                type="button"
                onClick={() => onSelectTrack(climateTrack.id)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1D4ED8] hover:text-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Enter track
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </article>

        <article className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
            <SafeImage
              src={hardwareTrack.image!}
              alt={hardwareTrack.imageAlt!}
              fallbackTitle={hardwareTrack.title}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-6 sm:p-8 flex flex-col flex-1 justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-3">
                <span>{hardwareTrack.focusAreas}</span>
                <span className="font-mono text-slate-900 font-medium tabular-nums">
                  {hardwareTrack.prize} track prize
                </span>
              </div>
              <h3 className="text-2xl font-semibold tracking-tight text-slate-900 mb-2.5">
                {hardwareTrack.index}. {hardwareTrack.title}
              </h3>
              <p className="text-[15px] text-slate-600 leading-relaxed">
                {hardwareTrack.summary}
              </p>
            </div>
            <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs text-slate-500">On-site electronics bench</span>
              <button
                type="button"
                onClick={() => onSelectTrack(hardwareTrack.id)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1D4ED8] hover:text-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Enter track
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </article>

        <article className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-5">
            <CivicDiagramVisual />
          </div>
          <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-3">
                <span>{civicTrack.focusAreas}</span>
                <span className="font-mono text-slate-900 font-medium tabular-nums">
                  {civicTrack.prize} track prize
                </span>
              </div>
              <h3 className="text-2xl font-semibold tracking-tight text-slate-900 mb-2.5">
                {civicTrack.index}. {civicTrack.title}
              </h3>
              <p className="text-[15px] text-slate-600 leading-relaxed">
                {civicTrack.summary}
              </p>
            </div>
            <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs text-slate-500">Deliverable: {civicTrack.deliverable}</span>
              <button
                type="button"
                onClick={() => onSelectTrack(civicTrack.id)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1D4ED8] hover:text-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Enter track
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
