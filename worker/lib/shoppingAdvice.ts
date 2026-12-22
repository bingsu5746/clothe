import type { Item, ShoppingAdvice, ShoppingPick } from "../../shared/types";
import { CATEGORIES } from "../../shared/types";
import { wardrobeForPrompt } from "./db";
import { arr, obj, S, type Schema } from "./gemini";
import { shoppingLinks } from "./shopping";
import { asArray, asCategory, asNumber, asRecord, asString, asStringArray, isRecord } from "./validate";

/** AI 쇼핑 추천: 지금 옷장에 더하면 코디가 가장 많이 늘어나는 옷 */
export const SHOPPING_ADVICE_SCHEMA: Schema = obj({
  summary: S.str,
  picks: arr(
    obj({
      name: S.str,
      category: { type: "STRING", enum: [...CATEGORIES] },
      colors: S.strArr,
      reason: S.str,
      pairs_with_item_ids: S.strArr,
      new_outfits: { type: "INTEGER" },
      priority: { type: "INTEGER" },
      search_query: S.str,
    }),
  ),
});

export function shoppingAdvicePrompt(items: Item[], profileText: string | null): string {
  return `너는 사용자의 개인 스타일리스트야. 아래 "내 옷장"을 보고, 새로 사면 지금 가진 옷과 조합이 가장 많이 늘어나는 옷을 4~6개 추천해.

규칙:
- 옷장에 이미 비슷한 역할의 옷(같은 종류·비슷한 색)이 있으면 추천하지 마. 빈 곳을 채우는 옷을 골라.
- 유행을 타지 않고 여러 옷과 돌려 입기 좋은 기본템을 우선하되, 옷장의 스타일(style)과 어울려야 해.
- 계절이 한쪽에 몰려 있으면 부족한 계절도 고려해.
- pairs_with_item_ids: 그 옷과 같이 입기 좋은 "내 옷장"의 id만 (최대 6개). 목록에 없는 id는 절대 넣지 마.
- new_outfits: 그 옷을 사면 새로 만들 수 있는 코디 수를 현실적으로 추정한 정수 (0~20).
- priority: 1(가장 먼저 사면 좋음) ~ 3(여유 있을 때).
- name: 쇼핑몰에서 찾기 쉬운 구체적인 이름 (예: "아이보리 케이블 니트 가디건").
- search_query: 쇼핑몰 검색창에 넣을 짧은 검색어 (예: "아이보리 케이블 가디건").
- category: outer, top, bottom, dress, shoes, bag, accessory 중 하나 (영어 그대로).
- reason: 왜 이 옷인지 한두 문장 (어떤 내 옷과 입으면 좋은지 포함).
- summary: 지금 옷장의 특징과 부족한 점을 두세 문장으로.
${profileText ? `- 아래 프로필(퍼스널 컬러·체형)에 맞는 색과 핏을 골라. 워스트 컬러는 피해.\n\n프로필:\n${profileText}\n` : ""}
모든 글은 한국어로.

내 옷장:
${wardrobeForPrompt(items)}`;
}

/** 신뢰할 수 없는 값(AI 응답·캐시)을 ShoppingAdvice로 정리한다. 옷장에 없는 id는 지운다. */
export function sanitizeShoppingAdvice(raw: unknown, validIds: Set<string>, profileUsed: boolean, now: string): ShoppingAdvice {
  const r = asRecord(raw);
  const picks: ShoppingPick[] = [];
  for (const x of asArray(r.picks)) {
    if (!isRecord(x)) continue;
    const name = asString(x.name, "", 80).trim();
    if (!name) continue;
    const query = asString(x.search_query, "", 60).trim() || name;
    const n = asNumber(x.new_outfits);
    const pr = asNumber(x.priority);
    picks.push({
      name,
      category: asCategory(x.category, "top"),
      colors: asStringArray(x.colors, 5, 20),
      reason: asString(x.reason, "", 400),
      pairs_with_item_ids: [...new Set(asStringArray(x.pairs_with_item_ids, 12, 64).filter((id) => validIds.has(id)))].slice(0, 6),
      new_outfits: Math.min(20, Math.max(0, Math.round(n ?? 0))),
      priority: pr === 1 || pr === 2 || pr === 3 ? pr : 2,
      search_query: query,
      links: shoppingLinks(query),
    });
    if (picks.length >= 6) break;
  }
  picks.sort((a, b) => a.priority - b.priority || b.new_outfits - a.new_outfits);
  return { summary: asString(r.summary, "", 600), picks, profile_used: profileUsed, generated_at: asString(r.generated_at, now) || now };
}
