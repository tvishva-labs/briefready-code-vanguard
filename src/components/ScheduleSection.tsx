import { useMemo, useState } from 'react';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import {
  DayKey,
  SCHEDULE_SESSIONS,
  SessionFormat,
} from '../data/hackathonData';

interface ScheduleSectionProps {
  savedIds: string[];
  onToggleSave: (sessionId: string) => void;
}

const DAY_TABS: { key: DayKey; label: string }[] = [
  { key: 'all', label: 'All Days' },
  { key: 'fri', label: 'Fri, Feb 19' },
  { key: 'sat', label: 'Sat, Feb 20' },
  { key: 'sun', label: 'Sun, Feb 21' },
];

const FORMAT_TABS: { key: SessionFormat; label: string }[] = [
  { key: 'all', label: 'All Formats' },
  { key: 'Keynote', label: 'Keynotes' },
  { key: 'Workshop', label: 'Workshops' },
  { key: 'Milestone', label: 'Milestones' },
];

export function ScheduleSection({ savedIds, onToggleSave }: ScheduleSectionProps) {
  const [selectedDay, setSelectedDay] = useState<DayKey>('all');
  const [selectedFormat, setSelectedFormat] = useState<SessionFormat>('all');
  const [savedOnly, setSavedOnly] = useState(false);

  const filteredSessions = useMemo(() => {
    return SCHEDULE_SESSIONS.filter((session) => {
      if (selectedDay !== 'all' && session.day !== selectedDay) return false;
      if (selectedFormat !== 'all' && session.format !== selectedFormat) return false;
      if (savedOnly && !savedIds.includes(session.id)) return false;
      return true;
    });
  }, [selectedDay, selectedFormat, savedOnly, savedIds]);

  const handleResetFilters = () => {
    setSelectedDay('all');
    setSelectedFormat('all');
    setSavedOnly(false);
  };

  return (
    <section
      id="schedule"
      className="bg-white border-y border-slate-200 scroll-mt-16"
    >
      <div className="max-w-6xl mx-auto px-6 py-20 lg:py-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#1D4ED8] mb-2">Weekend schedule</p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900">
              48 hours from check-in to final demos
            </h2>
          </div>
          <p className="text-sm text-slate-600 max-w-sm leading-relaxed">
            All times in Pacific Standard Time (PST). Bookmark sessions to keep your weekend plan saved in this browser.
          </p>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-8 border-b border-slate-200">
          <div
            role="group"
            aria-label="Filter schedule by day"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md self-start"
          >
            {DAY_TABS.map((tab) => {
              const active = selectedDay === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setSelectedDay(tab.key)}
                  aria-pressed={active}
                  className={`min-h-[36px] px-3.5 py-1.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Filter schedule by format"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md"
            >
              {FORMAT_TABS.map((tab) => {
                const active = selectedFormat === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setSelectedFormat(tab.key)}
                    aria-pressed={active}
                    className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setSavedOnly((prev) => !prev)}
              aria-pressed={savedOnly}
              className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                savedOnly
                  ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
              }`}
            >
              {savedOnly ? (
                <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="tabular-nums">Saved ({savedIds.length})</span>
            </button>
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="py-16 text-center border-b border-slate-200">
            <p className="text-base font-medium text-slate-900 mb-2">
              {savedOnly
                ? 'No saved sessions match these filters.'
                : 'No sessions match the selected filters.'}
            </p>
            <p className="text-sm text-slate-600 mb-5">
              {savedOnly
                ? 'Click the bookmark button on any session to build your weekend agenda.'
                : 'Try viewing all days or switching back to all formats.'}
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-900 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border-b border-slate-200">
            {filteredSessions.map((session) => {
              const isSaved = savedIds.includes(session.id);
              return (
                <div
                  key={session.id}
                  className="py-6 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start hover:bg-slate-50/70 transition-colors -mx-3 px-3 rounded-sm"
                >
                  <div className="md:col-span-3 flex md:flex-col items-baseline gap-2 md:gap-0.5">
                    <span className="font-mono text-base font-medium text-slate-900 tabular-nums">
                      {session.time} PST
                    </span>
                    <span className="text-xs text-slate-500">{session.dayLabel}</span>
                  </div>

                  <div className="md:col-span-7">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
                      <span className="font-medium text-slate-700">{session.format}</span>
                      <span aria-hidden="true">·</span>
                      <span>{session.room}</span>
                      <span aria-hidden="true">·</span>
                      <span>{session.host}</span>
                    </div>
                    <h3 className="text-lg font-semibold tracking-tight text-slate-900 mb-1">
                      {session.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed max-w-[65ch]">
                      {session.description}
                    </p>
                  </div>

                  <div className="md:col-span-2 flex md:justify-end">
                    <button
                      type="button"
                      onClick={() => onToggleSave(session.id)}
                      aria-label={
                        isSaved
                          ? `Remove ${session.title} from saved agenda`
                          : `Save ${session.title} to agenda`
                      }
                      aria-pressed={isSaved}
                      className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSaved
                          ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/10 text-[#1D4ED8]'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {isSaved ? (
                        <>
                          <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Saved
                        </>
                      ) : (
                        <>
                          <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          Save
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
