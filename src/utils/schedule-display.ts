type Timing = { date: string; end?: string };
type Live = Timing & {
  slug: string;
  title: string;
  site: string;
  images?: string[];
  time_tbd?: boolean;
};

export function scheduleExpiry(event: Timing) {
  if (event.end) return Date.parse(event.end);
  // 終了不明なら最長12時間。翌日に「開演中」と断定しない。
  const hour = 3600000;
  const start = Date.parse(event.date);
  const jst = new Date(start + 9 * hour);
  const midnight = jst.setUTCHours(24, 0, 0, 0) - 9 * hour;
  return Math.min(start + 12 * hour, midnight);
}

// 再ビルドまでに何件終了しても次の予定を選べるよう、今後の全件を渡す。
export function liveCandidates(events: Live[]) {
  return events.map(event => ({
    sl: event.slug,
    t: Date.parse(event.date),
    expires: scheduleExpiry(event),
    ti: event.title,
    s: event.site,
    im: event.images?.[0] ?? null,
    tbd: !!event.time_tbd,
  }));
}
