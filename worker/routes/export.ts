import { Hono } from "hono";
import type { AppEnv } from "../env";
import { rowToInspiration, rowToItem, rowToLog, rowToOutfit, rowToWish, type Row } from "../lib/db";
import { getProfile } from "../lib/profile";
import { rowToTrip } from "../lib/trips";
import { rowToTryOn } from "../lib/tryon";
import { parseJsonUnknown, todayKST } from "../lib/util";

/**
 * 내 데이터 내보내기 (백업): 옷·코디·착용 기록·스크랩·위시리스트·여행·체크리스트·피팅 기록·프로필·설정을 JSON 한 파일로.
 * 사진 파일은 넣지 않고 R2 key와 앱 안 주소(/api/images/...)만 적는다.
 * 로그인 잠금·세션 키(login_*)와 AI 캐시는 넣지 않는다.
 */
const app = new Hono<AppEnv>();

app.get("/", async (c) => {
  const db = c.env.DB;
  const [items, outfits, logs, inspirations, wishlist, trips, tryons, lists, listItems, settings] = await db.batch<Row>([
    db.prepare("SELECT * FROM items ORDER BY created_at ASC"),
    db.prepare("SELECT * FROM outfits ORDER BY created_at ASC"),
    db.prepare("SELECT * FROM outfit_logs ORDER BY worn_date ASC, created_at ASC"),
    db.prepare("SELECT * FROM inspirations ORDER BY created_at ASC"),
    db.prepare("SELECT * FROM wishlist ORDER BY created_at ASC"),
    db.prepare("SELECT * FROM trips ORDER BY created_at ASC"),
    db.prepare("SELECT * FROM tryons ORDER BY created_at ASC"),
    db.prepare("SELECT * FROM checklists ORDER BY position ASC, created_at ASC"),
    db.prepare("SELECT * FROM checklist_items ORDER BY position ASC, created_at ASC"),
    db.prepare("SELECT key, value FROM settings WHERE key NOT LIKE 'login_%' ORDER BY key"),
  ]);
  const settingsOut: Record<string, unknown> = {};
  for (const r of settings.results) {
    const v = parseJsonUnknown(String(r.value ?? ""));
    if (v !== undefined) settingsOut[String(r.key)] = v;
  }
  const body = {
    app: "clothe",
    format: 1,
    exported_at: new Date().toISOString(),
    note: "사진 파일은 들어 있지 않아요. image_key는 앱에서 /api/images/<image_key> 로 볼 수 있어요.",
    profile: await getProfile(db),
    items: items.results.map(rowToItem),
    outfits: outfits.results.map(rowToOutfit),
    outfit_logs: logs.results.map(rowToLog),
    inspirations: inspirations.results.map(rowToInspiration),
    wishlist: wishlist.results.map(rowToWish),
    trips: trips.results.map(rowToTrip),
    tryons: tryons.results.map(rowToTryOn),
    checklists: lists.results.map((l) => ({
      id: String(l.id),
      title: String(l.title ?? ""),
      items: listItems.results.filter((i) => i.checklist_id === l.id).map((i) => ({ id: String(i.id), text: String(i.text ?? ""), checked: i.checked === 1 })),
    })),
    settings: settingsOut,
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="clothe-backup-${todayKST()}.json"`,
    },
  });
});

export default app;
