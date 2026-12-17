import type { Env } from "../env";
import { isSamePhoto } from "../../shared/phash";
import { deleteUnreferencedImages } from "./images";

interface Candidate {
  id: string;
  phash: string;
  analyzed: number;
  created_at: string;
  image_key: string;
}

/** 이 지문과 겹치는 스크랩(사진 종류만) 중 하나를 찾는다. 없으면 null */
export async function findDuplicateInspiration(db: D1Database, phash: string, excludeId?: string): Promise<string | null> {
  const { results } = await db
    .prepare("SELECT id, phash FROM inspirations WHERE phash IS NOT NULL AND kind = 'photo' AND id != ? ORDER BY created_at ASC")
    .bind(excludeId ?? "")
    .all<{ id: string; phash: string }>();
  return results.find((r) => isSamePhoto(r.phash, phash))?.id ?? null;
}

/**
 * 남길 스크랩 고르기: AI 분석이 된 것 → 먼저 저장한 것 순서.
 * (분석 결과와 거기서 담은 위시리스트를 잃지 않으려고)
 */
export function pickKeeper<T extends { id: string; analyzed: number; created_at: string }>(group: T[]): T {
  return [...group].sort((a, b) => b.analyzed - a.analyzed || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))[0];
}

/**
 * id 스크랩과 겹치는 스크랩들을 하나만 남기고 지운다.
 * 지우는 스크랩을 가리키던 위시리스트(reference_id)는 남기는 스크랩으로 옮기고, 아무도 안 쓰는 사진은 R2에서도 지운다.
 */
export async function mergeDuplicatesOf(env: Env, id: string): Promise<{ kept_id: string; removed_ids: string[] }> {
  const { results } = await env.DB.prepare(
    "SELECT id, phash, (analysis IS NOT NULL) AS analyzed, created_at, image_key FROM inspirations WHERE phash IS NOT NULL AND kind = 'photo'",
  ).all<Candidate>();
  const me = results.find((r) => r.id === id);
  if (!me) return { kept_id: id, removed_ids: [] };
  const group = results.filter((r) => r.id === id || isSamePhoto(r.phash, me.phash));
  if (group.length < 2) return { kept_id: id, removed_ids: [] };

  const keeper = pickKeeper(group);
  const removed = group.filter((r) => r.id !== keeper.id);
  const ids = removed.map((r) => r.id);
  const marks = ids.map(() => "?").join(",");
  await env.DB.batch([
    env.DB.prepare(`UPDATE wishlist SET reference_id = ? WHERE reference_id IN (${marks})`).bind(keeper.id, ...ids),
    env.DB.prepare(`DELETE FROM inspirations WHERE id IN (${marks})`).bind(...ids),
  ]);
  await deleteUnreferencedImages(env, removed.map((r) => r.image_key));
  return { kept_id: keeper.id, removed_ids: ids };
}
