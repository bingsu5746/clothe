import { describe, expect, it } from "vitest";
import { parseCategory } from "../worker/lib/validate";
import { sanitizeTagging } from "../worker/routes/items";

describe("카테고리 알아내기 (AI 답이 영어 코드가 아니어도)", () => {
  it("영어 코드·한국어 이름·흔한 옷 이름", () => {
    const cases: [string, string][] = [
      ["bottom", "bottom"], ["Bottom", "bottom"], ["하의", "bottom"], ["Pants", "bottom"], ["청바지", "bottom"], ["슬랙스", "bottom"], ["스커트", "bottom"], ["sweatpants", "bottom"],
      ["아우터", "outer"], ["데님 재킷", "outer"], ["트렌치코트", "outer"], ["cardigan", "outer"],
      ["상의", "top"], ["니트", "top"], ["T-shirt", "top"], ["옥스퍼드 셔츠", "top"], ["dress shirt", "top"],
      ["원피스", "dress"], ["신발", "shoes"], ["스니커즈", "shoes"], ["가방", "bag"], ["토트백", "bag"],
      ["액세서리", "accessory"], ["가죽 벨트", "accessory"], ["시계", "accessory"],
    ];
    for (const [text, want] of cases) expect([text, parseCategory(text)]).toEqual([text, want]);
  });

  it("모르는 말이면 null", () => {
    expect(parseCategory("뭔가", "", null, 3)).toBeNull();
  });

  it("AI 태깅: 카테고리가 이상하면 세부 종류·이름으로 맞춘다", () => {
    expect(sanitizeTagging({ name: "연청 와이드 데님", category: "하의", sub_category: "청바지" }).category).toBe("bottom");
    expect(sanitizeTagging({ name: "차콜 슬랙스", category: "clothing", sub_category: "슬랙스" }).category).toBe("bottom");
    expect(sanitizeTagging({ name: "검정 로퍼", category: "", sub_category: "" }).category).toBe("shoes");
    expect(sanitizeTagging({ name: "흰 셔츠", category: "top" }).category).toBe("top");
  });
});
