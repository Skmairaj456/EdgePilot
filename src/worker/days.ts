const DAY = 86_400_000;

/** How far local time is ahead of UTC at a moment, in milliseconds. */
function offsetAt(time: number, format: Intl.DateTimeFormat): number {
  const parts = Object.fromEntries(
    format.formatToParts(time).map((part) => [part.type, Number(part.value)]),
  );
  const local = Date.UTC(
    parts.year!,
    parts.month! - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return local - Math.floor(time / 1000) * 1000;
}

/**
 * The first moment of each local day, from `count - 1` days ago to tomorrow, so `count + 1` values.
 * Days last 23 or 25 hours when the clocks change, so they cannot be counted in milliseconds.
 */
export function dayStarts(now: number, timeZone: string, count: number): number[] {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  const localToday = Math.floor((now + offsetAt(now, format)) / DAY) * DAY;
  return Array.from({ length: count + 1 }, (_, i) => {
    const midnight = localToday + (i - count + 1) * DAY;
    // The offsets before and after midnight. When the clocks change, take the first that is not
    // still the day before.
    const [first, second] = [midnight - DAY, midnight + DAY]
      .map((near) => midnight - offsetAt(near, format))
      .sort((a, b) => a - b) as [number, number];
    return first + offsetAt(first, format) >= midnight ? first : second;
  });
}
