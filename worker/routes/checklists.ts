import { Hono } from "hono";
import type { AppEnv } from "../env";
import { DEFAULT_CHECKLISTS, type Checklist, type ChecklistItem } from "../../shared/types";
import type { Row } from "../lib/db";
import { HttpError, newId } from "../lib/util";
import { optBool, optStr, optStrArray, paramId, readJson, reqStr } from "../lib/validate";

/**
 * 체크리스트: 나가기 전에 확인할 것들 (데이트 전, 출근 전 …).
 * 처음 열 때 "데이트 전" 기본 목록을 한 번 만들어 두고(settings.checklists_seeded), 그 뒤로는 지우거나 고쳐도 다시 만들지 않는다.
 */
const app = new Hono<AppEnv>();

const MAX_LISTS = 20;
const MAX_ITEMS = 100;
const SEEDED_KEY = "checklists_seeded";

function rowToItem(r: Row): ChecklistItem {
  return { id: String(r.id), text: String(r.text ?? ""), checked: r.checked === 1 };
}

async function seedOnce(db: D1Database): Promise<void> {
  const seeded = await db.prepare("SELECT 1 FROM settings WHERE key = ?").bind(SEEDED_KEY).first();
  if (seeded) return;
  const stmts: D1PreparedStatement[] = [
    // 다른 요청이 먼저 만들었으면 여기서 막힌다 (key가 PRIMARY KEY)
    db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)").bind(SEEDED_KEY, "true"),
  ];
  const claimed = await db.batch(stmts);
  if ((claimed[0].meta.changes ?? 0) === 0) return;
  const inserts: D1PreparedStatement[] = [];
  DEFAULT_CHECKLISTS.forEach((list, li) => {
    const id = newId();
    inserts.push(db.prepare("INSERT INTO checklists (id, title, position) VALUES (?, ?, ?)").bind(id, list.title, li));
    list.items.forEach((text, i) => inserts.push(db.prepare("INSERT INTO checklist_items (id, checklist_id, text, position) VALUES (?, ?, ?, ?)").bind(newId(), id, text, i)));
  });
  await db.batch(inserts);
}

async function listAll(db: D1Database): Promise<Checklist[]> {
  const [lists, items] = await db.batch<Row>([
    db.prepare("SELECT * FROM checklists ORDER BY position ASC, created_at ASC"),
    db.prepare("SELECT * FROM checklist_items ORDER BY position ASC, created_at ASC"),
  ]);
  const byList = new Map<string, ChecklistItem[]>();
  for (const r of items.results) {
    const key = String(r.checklist_id);
    if (!byList.has(key)) byList.set(key, []);
    byList.get(key)!.push(rowToItem(r));
  }
  return lists.results.map((r) => ({ id: String(r.id), title: String(r.title ?? ""), items: byList.get(String(r.id)) ?? [], created_at: String(r.created_at ?? "") }));
}

async function getList(db: D1Database, id: string): Promise<Checklist> {
  const list = (await listAll(db)).find((l) => l.id === id);
  if (!list) throw new HttpError(404, "체크리스트를 찾을 수 없어요");
  return list;
}

app.get("/", async (c) => {
  await seedOnce(c.env.DB);
  return c.json(await listAll(c.env.DB));
});

/** 새 체크리스트 { title, items?: string[] } */
app.post("/", async (c) => {
  const b = await readJson(c);
  const title = reqStr(b, "title", 40, "체크리스트 이름을 입력해 주세요");
  const items = optStrArray(b, "items", { maxItems: MAX_ITEMS, maxLen: 120 }, "항목") ?? [];
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM checklists").first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_LISTS) throw new HttpError(400, `체크리스트는 ${MAX_LISTS}개까지 만들 수 있어요`);
  const id = newId();
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO checklists (id, title, position) VALUES (?, ?, ?)").bind(id, title, count?.n ?? 0),
    ...items.filter((t) => t.trim()).map((text, i) => c.env.DB.prepare("INSERT INTO checklist_items (id, checklist_id, text, position) VALUES (?, ?, ?, ?)").bind(newId(), id, text.trim(), i)),
  ]);
  return c.json(await getList(c.env.DB, id), 201);
});

app.patch("/items/:itemId", async (c) => {
  const itemId = c.req.param("itemId");
  const b = await readJson(c);
  const text = optStr(b, "text", 120, "항목");
  const checked = optBool(b, "checked", "체크");
  if (text === null) throw new HttpError(400, "항목 내용을 입력해 주세요");
  const row = await c.env.DB.prepare("SELECT checklist_id FROM checklist_items WHERE id = ?").bind(itemId).first<{ checklist_id: string }>();
  if (!row) throw new HttpError(404, "항목을 찾을 수 없어요");
  if (text !== undefined) await c.env.DB.prepare("UPDATE checklist_items SET text = ? WHERE id = ?").bind(text, itemId).run();
  if (checked !== undefined) await c.env.DB.prepare("UPDATE checklist_items SET checked = ? WHERE id = ?").bind(checked ? 1 : 0, itemId).run();
  return c.json(await getList(c.env.DB, row.checklist_id));
});

app.delete("/items/:itemId", async (c) => {
  const itemId = c.req.param("itemId");
  const row = await c.env.DB.prepare("SELECT checklist_id FROM checklist_items WHERE id = ?").bind(itemId).first<{ checklist_id: string }>();
  if (!row) throw new HttpError(404, "항목을 찾을 수 없어요");
  await c.env.DB.prepare("DELETE FROM checklist_items WHERE id = ?").bind(itemId).run();
  return c.json(await getList(c.env.DB, row.checklist_id));
});

app.patch("/:id", async (c) => {
  const id = paramId(c);
  const title = reqStr(await readJson(c), "title", 40, "체크리스트 이름을 입력해 주세요");
  await getList(c.env.DB, id);
  await c.env.DB.prepare("UPDATE checklists SET title = ? WHERE id = ?").bind(title, id).run();
  return c.json(await getList(c.env.DB, id));
});

app.delete("/:id", async (c) => {
  const id = paramId(c);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM checklist_items WHERE checklist_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM checklists WHERE id = ?").bind(id),
  ]);
  return c.json({ ok: true });
});

/** 항목 추가 { text } → 맨 아래에 */
app.post("/:id/items", async (c) => {
  const id = paramId(c);
  const text = reqStr(await readJson(c), "text", 120, "항목 내용을 입력해 주세요");
  const list = await getList(c.env.DB, id);
  if (list.items.length >= MAX_ITEMS) throw new HttpError(400, `항목은 ${MAX_ITEMS}개까지 넣을 수 있어요`);
  const max = await c.env.DB.prepare("SELECT COALESCE(MAX(position), -1) AS p FROM checklist_items WHERE checklist_id = ?").bind(id).first<{ p: number }>();
  await c.env.DB.prepare("INSERT INTO checklist_items (id, checklist_id, text, position) VALUES (?, ?, ?, ?)").bind(newId(), id, text, (max?.p ?? -1) + 1).run();
  return c.json(await getList(c.env.DB, id), 201);
});

/** 다음 데이트를 위해 전부 체크 해제 */
app.post("/:id/reset", async (c) => {
  const id = paramId(c);
  await getList(c.env.DB, id);
  await c.env.DB.prepare("UPDATE checklist_items SET checked = 0 WHERE checklist_id = ?").bind(id).run();
  return c.json(await getList(c.env.DB, id));
});

export default app;
