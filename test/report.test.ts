import { describe, expect, it } from "vitest";
import type { Item, OutfitLog } from "../shared/types";
import { buildReport } from "../src/lib/report";

const base: Item = {
  id: "x", name: "옷", brand: null, category: "top", sub_category: null, colors: [], material: null, fit: null, season: [], style_tags: [], warmth: null,
  image_key: null, original_shop_url: null, purchase_price: null, wear_count: 0, last_worn_date: null, notes: null, ai_status: null, laundry: false, created_at: "2026-12-01 00:00:00",
};
const it2 = (o: Partial<Item>): Item => ({ ...base, ...o });
const log = (worn_date: string): OutfitLog => ({ id: worn_date, worn_date, outfit_id: null, item_ids: [], weather_summary: null, selfie_key: null, rating: null, occasion_tags: [], note: null, created_at: worn_date });

describe("옷장 리포트", () => {
  const today = new Date("2026-12-26T12:00:00");
  const items = [
    it2({ id: "a", category: "top", colors: ["네이비"], purchase_price: 60000, wear_count: 6, last_worn_date: "2026-12-20", season: ["fall", "winter"] }),
    it2({ id: "b", category: "bottom", colors: ["네이비"], purchase_price: 40000, wear_count: 2, last_worn_date: "2026-05-01" }),
    it2({ id: "c", category: "accessory", colors: ["브라운"], created_at: "2026-08-01 00:00:00", laundry: true }),
    it2({ id: "d", ai_status: "pending" }),
  ];
  const r = buildReport(items, [log("2026-12-03"), log("2026-12-20"), log("2026-11-30")], today);

  it("숫자: AI 대기 중인 옷은 빼고, 산 돈·평균 1회당 가격·이번 달 기록", () => {
    expect(r.total).toBe(3);
    expect(r.spent).toBe(100000);
    expect(r.pricedCount).toBe(2);
    expect(r.avgCpw).toBe(15000); // (10000 + 20000) / 2
    expect(r.wornThisMonth).toBe(2);
    expect(r.laundry).toBe(1);
  });

  it("분포와 순위", () => {
    expect(r.byCategory).toEqual([{ category: "top", count: 1 }, { category: "bottom", count: 1 }, { category: "accessory", count: 1 }]);
    expect(r.byColor[0]).toEqual({ color: "네이비", count: 2 });
    expect(r.bySeason.find((s) => s.season === "winter")?.count).toBe(1);
    expect(r.mostWorn.map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("정리 후보: 90일 넘게 안 입은 새 옷, 180일 넘게 안 입은 옷", () => {
    expect(r.declutter.map((d) => d.item.id).sort()).toEqual(["b", "c"]);
    expect(r.declutter.find((d) => d.item.id === "c")?.reason).toContain("한 번도 안 입었어요");
    expect(r.declutter.find((d) => d.item.id === "b")?.reason).toContain("지났어요");
  });
});
