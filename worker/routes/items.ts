import { Hono } from "hono";
import type { AppEnv, Env } from "../env";
import { SEASONS, type ItemTagging } from "../../shared/types";
import { cacheGet, cachePut, getAllItems, rowToItem, type Row } from "../lib/db";
import { findDormantItems } from "../lib/dormant";
import { geminiJson, loadImage, TAGGING_SCHEMA } from "../lib/gemini";
import { deleteUnreferencedImages } from "../lib/images";
import { createLog } from "../lib/logs";
import { fetchProduct, saveRemoteImage } from "../lib/shop";
import { taggingPrompt } from "../lib/stylist";
import { HttpError, newId, todayKST } from "../lib/util";
import { isPhash, isSamePhoto } from "../../shared/phash";
import type { AutotagResult } from "../../shared/types";
import {
  asNumber, asRecord, asString, asStringArray, isRecord, optBool, optCategory, optDate, optImageKey, optInt, optLink, optStr, optStrArray, paramId, parseCategory, readIdList, chunk, readJson, reqUrl,
  type Body,
} from "../lib/validate";
import { readLogFields, toLogInput } from "./logs";

const app = new Hono<AppEnv>();

type SqlValue = string | number | null;

/** 요청 본문에서 옷 필드를 읽어 DB 컬럼 값으로 바꾼다 (보낸 필드만) */
export function readItemFields(b: Body): Record<string, SqlValue> {
  const out: Record<string, SqlValue> = {};
  const put = (key: string, v: SqlValue | undefined) => {
    if (v !== undefined) out[key] = v;
  };
  put("name", optStr(b, "name", 120, "이름"));
  put("brand", optStr(b, "brand", 80, "브랜드"));
  put("category", optCategory(b));
  put("sub_category", optStr(b, "sub_category", 60, "세부 종류"));
  put("material", optStr(b, "material", 80, "소재"));
  put("fit", optStr(b, "fit", 60, "핏"));
  put("warmth", optInt(b, "warmth", { min: 1, max: 5 }, "보온성"));
  put("image_key", optImageKey(b, "image_key", "사진"));
  put("original_shop_url", optLink(b, "original_shop_url", 2000, "쇼핑몰 링크"));
  put("purchase_price", optInt(b, "purchase_price", { min: 0, max: 1_000_000_000 }, "구매 가격"));
  put("wear_count", optInt(b, "wear_count", { min: 0, max: 100000 }, "착용 횟수"));
  put("last_worn_date", optDate(b, "last_worn_date", "마지막 착용일"));
  put("notes", optStr(b, "notes", 1000, "메모"));
  const colors = optStrArray(b, "colors", { maxItems: 10, maxLen: 30 }, "색");
  if (colors !== undefined) out.colors = JSON.stringify(colors);
  const season = optStrArray(b, "season", { maxItems: 4, maxLen: 10 }, "계절");
  if (season !== undefined) {
    if (season.some((s) => !SEASONS.some((x) => x === s))) throw new HttpError(400, "계절: spring, summer, fall, winter 중에서 골라 주세요");
    out.season = JSON.stringify(season);
  }
  const tags = optStrArray(b, "style_tags", { maxItems: 15, maxLen: 30 }, "스타일 태그");
  if (tags !== undefined) out.style_tags = JSON.stringify(tags);
  // 직접 입력한 마지막 착용일은 기준값으로도 저장 (착용 기록을 지워도 이 날짜 아래로 내려가지 않음, worker/lib/wear.ts)
  if ("last_worn_date" in out) out.base_last_worn_date = out.last_worn_date;
  if ("name" in out && out.name === null) throw new HttpError(400, "이름을 입력해 주세요");
  if ("category" in out && out.category === null) throw new HttpError(400, "카테고리를 골라 주세요");
  if ("wear_count" in out && out.wear_count === null) out.wear_count = 0;
  return out;
}

app.get("/", async (c) => c.json(await getAllItems(c.env.DB)));

/** 장롱템 목록 (기준은 worker/lib/dormant.ts) */
app.get("/dormant", async (c) => {
  const items = await getAllItems(c.env.DB);
  return c.json(findDormantItems(items, todayKST(), 50));
});

/** 사진 한 장의 옷 정보 태깅 (Gemini). 결과는 이미지별로 D1에 캐시해서 같은 사진은 다시 부르지 않는다. */
export async function tagItemImage(env: Env, imageKey: string): Promise<ItemTagging> {
  // v2: 카테고리를 영어 코드로만 받던 때 잘못 "상의"가 된 결과는 다시 받는다
  const cacheKey = `tag2:${imageKey}`;
  const cached = await cacheGet(env.DB, cacheKey);
  if (isRecord(cached) && typeof cached.name === "string") return sanitizeTagging(cached);
  const img = await loadImage(env, imageKey);
  const tagging = sanitizeTagging(await geminiJson(env, taggingPrompt(), TAGGING_SCHEMA, [img], 0.3));
  await cachePut(env.DB, cacheKey, tagging);
  return tagging;
}

/** 사진으로 옷 정보 자동 태깅 (결과는 이미지별로 캐시) */
app.post("/analyze", async (c) => {
  const b = await readJson(c);
  const image_key = optImageKey(b, "image_key", "사진");
  if (!image_key) throw new HttpError(400, "image_key가 필요해요");
  return c.json(await tagItemImage(c.env, image_key));
});

export function sanitizeTagging(raw: unknown): ItemTagging {
  const r = asRecord(raw);
  const warmth = asNumber(r.warmth);
  return {
    name: asString(r.name, "", 120) || "새 옷",
    // 카테고리 칸 → 없거나 모르는 말이면 세부 종류·이름에서 알아낸다 (예: sub_category "청바지" → 하의)
    category: parseCategory(r.category) ?? parseCategory(r.sub_category, r.name) ?? "top",
    sub_category: asString(r.sub_category, "", 60),
    colors: asStringArray(r.colors, 10, 30),
    material: asString(r.material, "", 80),
    fit: asString(r.fit, "", 60),
    season: asStringArray(r.season, 4, 10).flatMap((s) => SEASONS.filter((x) => x === s.toLowerCase())),
    style_tags: asStringArray(r.style_tags, 8, 30),
    warmth: Math.min(5, Math.max(1, Math.round(warmth ?? 3))),
  };
}

/** 쇼핑몰 URL → 상품 정보 + 이미지 R2 저장 */
app.post("/import-url", async (c) => {
  const url = reqUrl(await readJson(c));
  const product = await fetchProduct(url).catch((e: unknown) => {
    throw new HttpError(502, e instanceof Error ? e.message : "페이지를 불러오지 못했어요");
  });
  const image_key = product.image_url ? await saveRemoteImage(c.env.BUCKET, product.image_url) : null;
  return c.json({ ...product, image_key });
});

/**
 * 착용 기록 (예전부터 있던 엔드포인트. POST /logs 와 같은 규칙).
 * 같은 날짜에 같은 옷 조합을 다시 보내면 기록을 새로 만들지 않고 횟수도 올리지 않는다 (duplicate: true).
 */
app.post("/wear", async (c) => {
  const { log, duplicate } = await createLog(c.env, toLogInput(readLogFields(await readJson(c))));
  // 갱신된 옷(wear_count, last_worn_date)을 같이 돌려준다 → 화면이 날짜/횟수를 추측하지 않아도 됨 (추가 필드)
  const { results } = await c.env.DB.prepare(`SELECT * FROM items WHERE id IN (${log.item_ids.map(() => "?").join(",")})`)
    .bind(...log.item_ids)
    .all<Row>();
  return c.json({ ok: true, log_id: log.id, duplicate, worn_date: log.worn_date, items: results.map(rowToItem) });
});

/** 이 컬럼을 직접 고치면 AI 대기를 끝낸다 */
const TAG_COLUMNS = ["name", "category", "sub_category", "colors", "material", "fit", "season", "style_tags", "warmth"];

/** 올리기 전에 확인: 이 지문과 같은 사진의 옷이 이미 옷장에 있으면 돌려준다 */
app.post("/find-duplicate", async (c) => {
  const b = await readJson(c);
  if (!isPhash(b.phash)) throw new HttpError(400, "사진 지문이 필요해요");
  const phash = b.phash;
  const { results } = await c.env.DB.prepare("SELECT * FROM items WHERE phash IS NOT NULL ORDER BY created_at ASC").all<Row>();
  const hit = results.find((r) => isSamePhoto(typeof r.phash === "string" ? r.phash : null, phash));
  return c.json({ duplicate: hit ? rowToItem(hit) : null });
});

/**
 * AI가 사진을 보고 이름·카테고리·색 등을 채운다 (여러 장 한 번에 등록한 옷).
 * 이미 끝났거나 사용자가 직접 고친 옷이면 그대로 돌려준다. AI가 사진을 못 읽으면(안전 필터 등) "직접 입력 필요"로 표시.
 * 한도(429)·키 없음(503)·일시 오류는 대기 상태를 유지한 채 오류를 돌려준다 → 나중에 다시.
 */
/** 여러 벌 한 번에 지우기 → { deleted } */
app.post("/delete", async (c) => {
  const ids = readIdList(await readJson(c));
  const keys: (string | null)[] = [];
  let deleted = 0;
  for (const part of chunk(ids)) {
    const marks = part.map(() => "?").join(",");
    const rows = await c.env.DB.prepare(`SELECT image_key FROM items WHERE id IN (${marks})`).bind(...part).all<{ image_key: string | null }>();
    keys.push(...rows.results.map((r) => r.image_key));
    const r = await c.env.DB.prepare(`DELETE FROM items WHERE id IN (${marks})`).bind(...part).run();
    deleted += r.meta.changes ?? 0;
  }
  // 스크랩/위시리스트/피팅 기록 등이 같은 이미지를 쓰면 지우지 않음
  await deleteUnreferencedImages(c.env, keys);
  return c.json({ deleted });
});

app.post("/:id/autotag", async (c) => {
  const id = paramId(c);
  const row = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first<Row>();
  if (!row) throw new HttpError(404, "옷을 찾을 수 없어요");
  const item = rowToItem(row);
  // force: 이미 정리된 옷도 사용자가 골라서 "AI로 다시 정리"를 누른 경우 (이름·카테고리·색을 AI 결과로 바꾼다)
  const force = c.req.query("force") === "true";
  if ((!force && item.ai_status !== "pending") || !item.image_key) {
    const res: AutotagResult = { item, tagged: false };
    return c.json(res);
  }
  let tag: ItemTagging;
  try {
    tag = await tagItemImage(c.env, item.image_key);
  } catch (e) {
    if (e instanceof HttpError && e.status === 422 && !force) {
      await c.env.DB.prepare("UPDATE items SET ai_pending = 2 WHERE id = ? AND ai_pending = 1").bind(id).run();
    }
    throw e;
  }
  // 그 사이 사용자가 고쳤으면(ai_pending=0) 덮어쓰지 않는다
  await c.env.DB.prepare(
    `UPDATE items SET name = ?, category = ?, sub_category = ?, colors = ?, material = ?, fit = ?, season = ?, style_tags = ?, warmth = ?,
       ai_pending = 0, updated_at = datetime('now') WHERE id = ?${force ? "" : " AND ai_pending = 1"}`,
  )
    .bind(
      tag.name, tag.category, tag.sub_category || null, JSON.stringify(tag.colors), tag.material || null, tag.fit || null,
      JSON.stringify(tag.season), JSON.stringify(tag.style_tags), tag.warmth, id,
    )
    .run();
  const after = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first<Row>();
  if (!after) throw new HttpError(404, "옷을 찾을 수 없어요");
  const res: AutotagResult = { item: rowToItem(after), tagged: true };
  return c.json(res);
});

app.get("/:id", async (c) => {
  const row = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(paramId(c)).first<Row>();
  if (!row) throw new HttpError(404, "옷을 찾을 수 없어요");
  return c.json(rowToItem(row));
});

app.post("/", async (c) => {
  const b = await readJson(c);
  const data = readItemFields(b);
  // 여러 장 한 번에 등록: 사진만 먼저 저장하고 AI가 나중에 정보를 채운다 (POST /items/:id/autotag)
  if (optBool(b, "ai_pending", "AI 대기")) {
    if (!data.image_key) throw new HttpError(400, "AI가 채우려면 사진이 필요해요");
    data.ai_pending = 1;
    data.name ??= "새 옷";
    data.category ??= "top";
  }
  if (b.phash !== undefined && b.phash !== null) {
    if (!isPhash(b.phash)) throw new HttpError(400, "사진 지문 형식이 올바르지 않아요");
    data.phash = b.phash;
  }
  if (!data.name) throw new HttpError(400, "이름을 입력해 주세요");
  if (!data.category) throw new HttpError(400, "카테고리를 골라 주세요");
  const id = newId();
  const cols = ["id", ...Object.keys(data)];
  await c.env.DB.prepare(`INSERT INTO items (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
    .bind(id, ...Object.values(data))
    .run();
  const row = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first<Row>();
  if (!row) throw new HttpError(500, "옷을 저장하지 못했어요");
  return c.json(rowToItem(row), 201);
});

app.patch("/:id", async (c) => {
  const id = paramId(c);
  const data = readItemFields(await readJson(c));
  const keys = Object.keys(data);
  const before = await c.env.DB.prepare("SELECT image_key FROM items WHERE id = ?").bind(id).first<{ image_key: string | null }>();
  if (!before) throw new HttpError(404, "옷을 찾을 수 없어요");
  if (keys.length) {
    // 착용 횟수/마지막 착용일만 바뀐 경우에는 updated_at을 건드리지 않는다 (AI 추천 캐시가 불필요하게 무효화되지 않게)
    const touch = keys.some((k) => k !== "wear_count" && k !== "last_worn_date" && k !== "base_last_worn_date");
    // 이름·카테고리 등을 직접 고쳤으면 AI가 나중에 덮어쓰지 않게 "대기 중"을 끝낸다
    const edited = keys.some((k) => TAG_COLUMNS.includes(k));
    await c.env.DB.prepare(
      `UPDATE items SET ${keys.map((k) => `${k} = ?`).join(", ")}${touch ? ", updated_at = datetime('now')" : ""}${edited ? ", ai_pending = 0" : ""} WHERE id = ?`,
    )
      .bind(...Object.values(data), id)
      .run();
    if ("image_key" in data && before.image_key && before.image_key !== data.image_key) await deleteUnreferencedImages(c.env, [before.image_key]);
  }
  const row = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first<Row>();
  if (!row) throw new HttpError(404, "옷을 찾을 수 없어요");
  return c.json(rowToItem(row));
});

app.delete("/:id", async (c) => {
  const id = paramId(c);
  const row = await c.env.DB.prepare("SELECT image_key FROM items WHERE id = ?").bind(id).first<{ image_key: string | null }>();
  await c.env.DB.prepare("DELETE FROM items WHERE id = ?").bind(id).run();
  // 스크랩/위시리스트/피팅 기록 등이 같은 이미지를 쓰면 지우지 않음
  await deleteUnreferencedImages(c.env, [row?.image_key]);
  return c.json({ ok: true });
});

export default app;
