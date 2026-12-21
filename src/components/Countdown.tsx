import { useEffect, useState } from 'react';
import { EVENT_META } from '../data/hackathonData';

interface TimeParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isLive: boolean;
}

function getTimeRemaining(): TimeParts {
  const target = new Date(EVENT_META.kickoffIso).getTime();
  const now = Date.now();
  const diff = target - now;

  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isLive: true };
  }

  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((diff / (1000 * 60)) % 60),
    seconds: Math.floor((diff / 1000) % 60),
    isLive: false,
  };
}

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

export function Countdown() {
  const [time, setTime] = useState<TimeParts>(() => getTimeRemaining());

  useEffect(() => {
    const id = window.setInterval(() => {
      setTime(getTimeRemaining());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  if (time.isLive) {
    return (
      <p className="text-sm font-medium text-slate-700">
        Kickoff is underway — submissions close Sunday, Feb 21 at 11:30 PST.
      </p>
    );
  }

  return (
    <div aria-label="Time until kickoff" className="flex flex-wrap items-baseline gap-x-5 gap-y-2 pt-5 border-t border-slate-200">
      <span className="text-xs font-medium text-slate-500">Time to kickoff</span>
      <div className="flex items-baseline gap-4 font-mono text-sm text-slate-900 tabular-nums">
        <span>
          <strong className="font-medium">{pad(time.days)}</strong>
          <span className="text-slate-500 ml-1">d</span>
        </span>
        <span className="text-slate-300" aria-hidden="true">/</span>
        <span>
          <strong className="font-medium">{pad(time.hours)}</strong>
          <span className="text-slate-500 ml-1">h</span>
        </span>
        <span className="text-slate-300" aria-hidden="true">/</span>
        <span>
          <strong className="font-medium">{pad(time.minutes)}</strong>
          <span className="text-slate-500 ml-1">m</span>
        </span>
        <span className="text-slate-300" aria-hidden="true">/</span>
        <span>
          <strong className="font-medium">{pad(time.seconds)}</strong>
          <span className="text-slate-500 ml-1">s</span>
        </span>
      </div>
    </div>
  );
}
