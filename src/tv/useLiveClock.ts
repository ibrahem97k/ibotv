import { useEffect, useState } from 'react';
import type { Language } from '../shared/tvTypes.ts';

const KURDISH_DAYS = [
  'یەکشەممە',
  'دووشەممە',
  'سێشەممە',
  'چوارشەممە',
  'پێنجشەممە',
  'هەینی',
  'شەممە',
];

const ENGLISH_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export interface LiveClockData {
  dayName: string;
  dateStr: string;
  timeStr: string;
  nowMs: number;
}

export function useLiveClock(language: Language): LiveClockData {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const d = new Date(now);
  const dayName = language === 'ckb' ? KURDISH_DAYS[d.getDay()] : ENGLISH_DAYS[d.getDay()];
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');

  return {
    dayName,
    dateStr: `${y}/${m}/${day}`,
    timeStr: `${hh}:${mm}:${ss}`,
    nowMs: now,
  };
}
