import { useEffect, useState } from 'react';

const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 60 * 60 * 24 * 365],
  ['month', 60 * 60 * 24 * 30],
  ['week', 60 * 60 * 24 * 7],
  ['day', 60 * 60 * 24],
  ['hour', 60 * 60],
  ['minute', 60],
];

// "5 minutes ago", "in 2 hours", ... kept current while it's on screen
const RelativeTime = ({ date }: { date: Date | string }) => {
  const [now, setNow] = useState(() => Date.now());
  const seconds = Math.round((new Date(date).getTime() - now) / 1000);

  useEffect(() => {
    const timer = setInterval(
      () => setNow(Date.now()),
      Math.abs(seconds) < 60 ? 1000 : 60 * 1000
    );
    return () => clearInterval(timer);
  }, [seconds]);

  const [unit, size] = UNITS.find(([, size]) => Math.abs(seconds) >= size) ?? [
    'second',
    1,
  ];
  return <>{formatter.format(Math.round(seconds / size), unit)}</>;
};

export default RelativeTime;
