type Timing = { date: string; end?: string };
type Live = Timing & {
  slug: string;
  title: string;
  site: string;
  images?: string[];
  time_tbd?: boolean;
};

export function scheduleExpiry(event: Timing) {
  return event.end ? Date.parse(event.end) : Date.parse(event.date) + 12 * 60 * 60 * 1000;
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
