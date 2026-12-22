import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { migrate, MIGRATIONS, parseAddColumn, splitSql, type Migration } from "../worker/lib/migrate";
import { FakeD1 } from "./helpers/env";

const d1 = (db: FakeD1) => db as unknown as D1Database;
const INIT_SQL = readFileSync("migrations/0001_init.sql", "utf8");

function columns(db: FakeD1, table: string): string[] {
  return db.rows<{ name: string }>(`PRAGMA table_info(${table})`).map((r) => r.name);
}

/** from 버전부터 마지막 버전까지 (새 마이그레이션을 더해도 테스트를 고치지 않아도 되게) */
const versionsFrom = (from: number) => MIGRATIONS.map((m) => m.version).filter((v) => v >= from);

describe("splitSql / parseAddColumn", () => {
  it("0001은 전부 IF NOT EXISTS (운영 DB에서 아무것도 바꾸지 않음)", () => {
    const stmts = splitSql(INIT_SQL);
    expect(stmts.length).toBe(9);
    for (const s of stmts) expect(s).toMatch(/^CREATE (TABLE|INDEX) IF NOT EXISTS /);
  });

  it("0002는 CREATE ... IF NOT EXISTS, ALTER TABLE ADD COLUMN, 기준값 채우기 UPDATE 하나만 쓴다 (DROP/DELETE 없음)", () => {
    const stmts = splitSql(readFileSync("migrations/0002_features.sql", "utf8"));
    const other = stmts.filter((s) => !/^CREATE (TABLE|INDEX) IF NOT EXISTS /.test(s) && parseAddColumn(s) === null);
    expect(other).toHaveLength(1);
    expect(other[0]).toMatch(/^UPDATE items SET base_last_worn_date = last_worn_date\s+WHERE base_last_worn_date IS NULL/);
    for (const s of stmts) expect(s).not.toMatch(/\b(DROP|DELETE)\b/i);
  });

  it("0003은 ADD COLUMN 두 개와 예전 콜라주 스크랩 표시 UPDATE 하나뿐이다 (DROP/DELETE 없음)", () => {
    const stmts = splitSql(readFileSync("migrations/0003_covers.sql", "utf8"));
    expect(stmts.map(parseAddColumn).filter(Boolean)).toEqual([
      { table: "outfits", column: "cover_image_key" },
      { table: "inspirations", column: "kind" },
    ]);
    const other = stmts.filter((s) => parseAddColumn(s) === null);
    expect(other).toHaveLength(1);
    expect(other[0]).toMatch(/^UPDATE inspirations SET kind = 'collage'/);
    for (const s of stmts) expect(s).not.toMatch(/\b(DROP|DELETE)\b/i);
  });

  it("ADD COLUMN 문장에서 표/컬럼 이름을 뽑는다", () => {
    expect(parseAddColumn("ALTER TABLE wishlist ADD COLUMN validator_score INTEGER")).toEqual({ table: "wishlist", column: "validator_score" });
    expect(parseAddColumn('alter table "t" add "c" TEXT')).toEqual({ table: "t", column: "c" });
    expect(parseAddColumn("CREATE TABLE x (a)")).toBeNull();
  });

  it("MIGRATIONS 버전은 1부터 빈틈없이 이어진다", () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1));
  });
});

describe("migrate", () => {
  it("빈 DB: 모든 버전을 적용하고 기록한다", async () => {
    const db = new FakeD1();
    expect(await migrate(d1(db))).toEqual(versionsFrom(1));
    expect(db.rows("SELECT version, name FROM schema_migrations ORDER BY version")).toEqual([
      { version: 1, name: "0001_init" },
      { version: 2, name: "0002_features" },
      { version: 3, name: "0003_covers" },
      { version: 4, name: "0004_phash" },
      ...MIGRATIONS.slice(4).map((m) => ({ version: m.version, name: m.name })),
    ]);
    expect(columns(db, "outfit_logs")).toEqual(expect.arrayContaining(["selfie_key", "rating", "occasion_tags", "note"]));
    expect(columns(db, "wishlist")).toEqual(expect.arrayContaining(["validator_score", "validation", "recommended_links"]));
    for (const t of ["profile", "trips", "tryons"]) expect(columns(db, t).length).toBeGreaterThan(0);
  });

  it("두 번 실행해도 아무것도 다시 적용하지 않는다", async () => {
    const db = new FakeD1();
    await migrate(d1(db));
    expect(await migrate(d1(db))).toEqual([]);
    expect(db.rows("SELECT COUNT(*) AS n FROM schema_migrations")).toEqual([{ n: MIGRATIONS.length }]);
  });

  it("운영 DB 시뮬레이션: 0001 표 + 데이터만 있고 schema_migrations가 없어도 데이터를 지키며 올라간다", async () => {
    const db = new FakeD1();
    db.exec(INIT_SQL);
    db.exec(`INSERT INTO items (id, name, category, wear_count) VALUES ('i1', '셔츠', 'top', 3);
             INSERT INTO wishlist (id, name) VALUES ('w1', '코트');
             INSERT INTO outfit_logs (id, worn_date, item_ids) VALUES ('l1', '2026-11-01', '["i1"]');
             INSERT INTO settings (key, value) VALUES ('location', '{"lat":37.5}');`);

    expect(await migrate(d1(db))).toEqual(versionsFrom(1));
    expect(db.rows("SELECT id, name, wear_count FROM items")).toEqual([{ id: "i1", name: "셔츠", wear_count: 3 }]);
    expect(db.rows("SELECT id, validator_score, recommended_links FROM wishlist")).toEqual([{ id: "w1", validator_score: null, recommended_links: "[]" }]);
    expect(db.rows("SELECT id, selfie_key, occasion_tags FROM outfit_logs")).toEqual([{ id: "l1", selfie_key: null, occasion_tags: "[]" }]);
    expect(db.rows("SELECT value FROM settings")).toEqual([{ value: '{"lat":37.5}' }]);
  });

  it("0002까지 적용된 운영 DB: 0003이 기존 코디·스크랩을 지키고, 예전 콜라주 스크랩만 collage로 표시한다", async () => {
    const db = new FakeD1();
    await migrate(d1(db), MIGRATIONS.slice(0, 2));
    db.exec(`INSERT INTO outfits (id, name, item_ids) VALUES ('o1', '출근룩', '["i1"]');
             INSERT INTO inspirations (id, image_key, note) VALUES ('p1', 'img/a.webp', '핀터레스트'), ('c1', 'img/b.webp', '콜라주 보드에서 만든 코디'), ('n1', 'img/c.webp', NULL);`);
    expect(await migrate(d1(db))).toEqual(versionsFrom(3));
    expect(db.rows("SELECT id, name, cover_image_key FROM outfits")).toEqual([{ id: "o1", name: "출근룩", cover_image_key: null }]);
    expect(db.rows("SELECT id, kind FROM inspirations ORDER BY id")).toEqual([
      { id: "c1", kind: "collage" },
      { id: "n1", kind: "photo" },
      { id: "p1", kind: "photo" },
    ]);
  });

  it("0003까지 적용된 운영 DB: 0004가 스크랩을 지키고 지문 칸만 비워 둔다", async () => {
    const db = new FakeD1();
    await migrate(d1(db), MIGRATIONS.slice(0, 3));
    db.exec(`INSERT INTO inspirations (id, kind, image_key, note, analysis) VALUES ('p1', 'photo', 'img/a.webp', '핀터레스트', '{"summary":"s","pieces":[]}'), ('c1', 'collage', 'img/b.webp', NULL, NULL);`);
    expect(await migrate(d1(db))).toEqual(versionsFrom(4));
    expect(db.rows("SELECT id, kind, image_key, note, analysis, phash FROM inspirations ORDER BY id")).toEqual([
      { id: "c1", kind: "collage", image_key: "img/b.webp", note: null, analysis: null, phash: null },
      { id: "p1", kind: "photo", image_key: "img/a.webp", note: "핀터레스트", analysis: '{"summary":"s","pieces":[]}', phash: null },
    ]);
    expect(await migrate(d1(db))).toEqual([]);
  });

  it("0004까지 적용된 운영 DB: 0005·0006이 옷을 지키고 AI 대기·지문 칸과 체크리스트 표만 더한다", async () => {
    const db = new FakeD1();
    await migrate(d1(db), MIGRATIONS.slice(0, 4));
    db.exec(`INSERT INTO items (id, name, category, wear_count, image_key) VALUES ('i1', '셔츠', 'top', 7, 'img/s.webp');`);
    expect(await migrate(d1(db))).toEqual(versionsFrom(5));
    expect(db.rows("SELECT id, name, category, wear_count, image_key, ai_pending, phash FROM items")).toEqual([
      { id: "i1", name: "셔츠", category: "top", wear_count: 7, image_key: "img/s.webp", ai_pending: 0, phash: null },
    ]);
    expect(columns(db, "checklists")).toEqual(expect.arrayContaining(["id", "title", "position"]));
    expect(columns(db, "checklist_items")).toEqual(expect.arrayContaining(["id", "checklist_id", "text", "checked", "position"]));
  });

  it("마지막 착용일 기준값: 착용 기록으로 설명되지 않는 날짜만 보존한다", async () => {
    const db = new FakeD1();
    db.exec(INIT_SQL);
    db.exec(`INSERT INTO items (id, name, category, last_worn_date) VALUES ('manual', '코트', 'outer', '2026-03-01'), ('logged', '청바지', 'bottom', '2026-11-01'), ('never', '셔츠', 'top', NULL);
             INSERT INTO outfit_logs (id, worn_date, item_ids) VALUES ('l1', '2026-11-01', '["logged"]'), ('l2', '2026-11-02', 'not json');`);
    await migrate(d1(db));
    expect(db.rows("SELECT id, base_last_worn_date, last_worn_date FROM items ORDER BY id")).toEqual([
      { id: "logged", base_last_worn_date: null, last_worn_date: "2026-11-01" },
      { id: "manual", base_last_worn_date: "2026-03-01", last_worn_date: "2026-03-01" },
      { id: "never", base_last_worn_date: null, last_worn_date: null },
    ]);
  });

  it("컬럼 일부가 이미 있어도(수동 적용 등) 없는 것만 추가한다", async () => {
    const db = new FakeD1();
    db.exec(INIT_SQL);
    db.exec("ALTER TABLE wishlist ADD COLUMN validator_score INTEGER; ALTER TABLE outfit_logs ADD COLUMN note TEXT;");
    expect(await migrate(d1(db))).toEqual(versionsFrom(1));
    expect(columns(db, "wishlist").filter((c) => c === "validator_score")).toHaveLength(1);
    expect(columns(db, "wishlist")).toContain("validation_key");
  });

  it("중간에 실패하면 그 버전 전체를 되돌리고 기록하지 않는다", async () => {
    const db = new FakeD1();
    const broken: Migration[] = [
      { version: 1, name: "ok", sql: "CREATE TABLE a (id TEXT);" },
      { version: 2, name: "broken", sql: "ALTER TABLE a ADD COLUMN x TEXT; INSERT INTO no_such_table VALUES (1);" },
    ];
    await expect(migrate(d1(db), broken)).rejects.toThrow();
    expect(db.rows("SELECT version FROM schema_migrations")).toEqual([{ version: 1 }]);
    expect(columns(db, "a")).toEqual(["id"]); // ADD COLUMN도 롤백됨

    // 고친 뒤 다시 실행하면 이어서 적용된다
    broken[1] = { version: 2, name: "fixed", sql: "ALTER TABLE a ADD COLUMN x TEXT;" };
    expect(await migrate(d1(db), broken)).toEqual([2]);
    expect(columns(db, "a")).toEqual(["id", "x"]);
  });

  it("다른 인스턴스가 동시에 같은 버전을 적용한 경우 오류 없이 넘어간다", async () => {
    const db = new FakeD1();
    const ms: Migration[] = [{ version: 1, name: "one", sql: "CREATE TABLE a (id TEXT);" }];
    // 다른 인스턴스가 먼저 끝낸 상황을 흉내: 표는 없는데(=문장은 성공) 버전 기록이 이미 있어 INSERT가 충돌
    const real = db.batch.bind(db);
    let first = true;
    db.batch = async (stmts) => {
      if (!first && stmts.some((s) => s.sql.startsWith("INSERT INTO schema_migrations"))) {
        db.exec("INSERT INTO schema_migrations (version, name) VALUES (1, 'one')");
      }
      first = false;
      return real(stmts);
    };
    expect(await migrate(d1(db), ms)).toEqual([]);
    expect(db.rows("SELECT version FROM schema_migrations")).toEqual([{ version: 1 }]);
  });
});
