import { CATEGORIES, SEASONS, type Category, type Item, type OutfitLog, type Season } from "../../shared/types";

export interface ClosetReport {
  total: number;
  pricedCount: number;
  spent: number;
  /** 가격과 착용 기록이 있는 옷의 평균 1회당 가격 */
  avgCpw: number | null;
  wornThisMonth: number;
  byCategory: { category: Category; count: number }[];
  byColor: { color: string; count: number }[];
  bySeason: { season: Season; count: number }[];
  mostWorn: Item[];
  /** 정리 후보: 등록 90일 넘었는데 한 번도 안 입음, 또는 마지막 착용이 180일 넘음 */
  declutter: { item: Item; reason: string }[];
  laundry: number;
}

const DAY = 86_400_000;

function daysSince(date: string | null, today: Date): number | null {
  if (!date) return null;
  const t = Date.parse(date.slice(0, 10) + "T00:00:00");
  return Number.isFinite(t) ? Math.floor((today.getTime() - t) / DAY) : null;
}

/** 옷과 착용 기록으로 옷장 리포트를 계산한다 (서버 호출·AI 없음) */
export function buildReport(items: Item[], logs: OutfitLog[], today = new Date()): ClosetReport {
  const real = items.filter((i) => i.ai_status !== "pending");
  const priced = real.filter((i) => i.purchase_price != null && i.purchase_price > 0);
  const withCpw = priced.filter((i) => i.wear_count > 0);
  const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

  const colorCount = new Map<string, number>();
  for (const i of real) {
    const c = i.colors[0]?.trim();
    if (c) colorCount.set(c, (colorCount.get(c) ?? 0) + 1);
  }

  const declutter: ClosetReport["declutter"] = [];
  for (const i of real) {
    const owned = daysSince(i.created_at, today);
    const idle = daysSince(i.last_worn_date, today);
    if (i.wear_count === 0 && owned != null && owned >= 90) declutter.push({ item: i, reason: `등록하고 ${owned}일 동안 한 번도 안 입었어요` });
    else if (idle != null && idle >= 180) declutter.push({ item: i, reason: `마지막으로 입은 지 ${idle}일 지났어요` });
  }
  declutter.sort((a, b) => (daysSince(b.item.last_worn_date ?? b.item.created_at, today) ?? 0) - (daysSince(a.item.last_worn_date ?? a.item.created_at, today) ?? 0));

  return {
    total: real.length,
    pricedCount: priced.length,
    spent: priced.reduce((s, i) => s + (i.purchase_price ?? 0), 0),
    avgCpw: withCpw.length ? Math.round(withCpw.reduce((s, i) => s + (i.purchase_price ?? 0) / i.wear_count, 0) / withCpw.length) : null,
    wornThisMonth: logs.filter((l) => l.worn_date.startsWith(month)).length,
    byCategory: CATEGORIES.map((category) => ({ category, count: real.filter((i) => i.category === category).length })).filter((x) => x.count > 0),
    byColor: [...colorCount.entries()].map(([color, count]) => ({ color, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    bySeason: SEASONS.map((season) => ({ season, count: real.filter((i) => i.season.includes(season)).length })),
    mostWorn: [...real].filter((i) => i.wear_count > 0).sort((a, b) => b.wear_count - a.wear_count).slice(0, 5),
    declutter: declutter.slice(0, 12),
    laundry: real.filter((i) => i.laundry).length,
  };
}
