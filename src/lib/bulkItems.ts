import { isSamePhoto } from "../../shared/phash";
import type { Item } from "../../shared/types";
import { api, uploadImage } from "./api";
import { compressImage } from "./image";
import { ITEMS_PATH } from "./items";
import { computePhash } from "./phash";
import { mutateQuery } from "./query";

/** 여러 장을 올릴 때 동시에 처리하는 개수 (폰 메모리·업로드 속도 균형) */
const PARALLEL = 3;

export interface BulkResult {
  saved: Item[];
  /** 이미 옷장에 있거나 같은 배치에서 겹친 사진 */
  skipped: number;
  failures: string[];
}

/**
 * 옷 사진 여러 장을 한 번에 옷장에 등록한다.
 * 사진만 먼저 저장하고, AI 키가 있으면 이름·카테고리·색은 뒤에서(lib/autoTag.ts) 하나씩 채운다.
 * 겹치는 사진(이미 등록한 옷, 같은 배치에서 두 번 고른 사진)은 건너뛴다.
 */
export async function registerItemPhotos(files: File[], aiOn: boolean, onProgress: (done: number) => void): Promise<BulkResult> {
  const result: BulkResult = { saved: [], skipped: 0, failures: [] };
  const batchHashes: string[] = [];
  let next = 0;
  let done = 0;
  let plainIndex = 0;

  const one = async (file: File) => {
    const blob = await compressImage(file);
    const phash = await computePhash(blob).catch(() => null);
    if (phash) {
      if (batchHashes.some((h) => isSamePhoto(h, phash))) {
        result.skipped++;
        return;
      }
      batchHashes.push(phash);
      const { duplicate } = await api<{ duplicate: Item | null }>("/items/find-duplicate", { method: "POST", json: { phash } });
      if (duplicate) {
        result.skipped++;
        return;
      }
    }
    const image_key = await uploadImage(blob);
    // AI가 없으면 이름만 임시로 붙여서 저장 → 사용자가 눌러서 직접 입력
    const body = aiOn ? { image_key, phash, ai_pending: true } : { image_key, phash, name: `새 옷 ${++plainIndex}`, category: "top" };
    const item = await api<Item>("/items", { method: "POST", json: body });
    result.saved.push(item);
    mutateQuery<Item[]>(ITEMS_PATH, (cur) => (cur ? [item, ...cur] : cur));
  };

  const worker = async () => {
    while (next < files.length) {
      const file = files[next++];
      try {
        await one(file);
      } catch (e) {
        result.failures.push((e as Error).message || "알 수 없는 오류");
      }
      onProgress(++done);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, files.length) }, worker));
  return result;
}
