import { isSamePhoto } from "../../shared/phash";
import type { Item } from "../../shared/types";
import { api, uploadImage } from "./api";
import { compressImage } from "./image";
import { ITEMS_PATH } from "./items";
import { computePhash } from "./phash";
import { mutateQuery } from "./query";
import { compressCache, type FailedUpload, uploadSequentially } from "./uploadQueue";

export interface BulkResult {
  saved: Item[];
  /** 이미 옷장에 있거나 같은 배치에서 겹친 사진 */
  skipped: number;
  /** 다시 시도해도 안 된 사진 (화면에서 "다시 시도"용) */
  failed: FailedUpload[];
}

/**
 * 옷 사진 여러 장을 한 번에 옷장에 등록한다 (한 장씩, 안 되면 자동으로 다시 시도: lib/uploadQueue.ts).
 * 사진만 저장하고, AI 정리는 옷장의 "AI로 정리" 버튼을 눌렀을 때 한다.
 * 겹치는 사진(이미 등록한 옷, 같은 배치에서 두 번 고른 사진)은 건너뛴다.
 */
export async function registerItemPhotos(files: File[], aiOn: boolean, onProgress: (done: number) => void): Promise<BulkResult> {
  const result: BulkResult = { saved: [], skipped: 0, failed: [] };
  const batchHashes: string[] = [];
  let plainIndex = 0;
  const cache = compressCache((f) => compressImage(f));

  const one = async (file: File) => {
    const blob = await cache.get(file);
    const phash = await computePhash(blob).catch(() => null);
    if (phash) {
      if (batchHashes.some((h) => isSamePhoto(h, phash))) {
        result.skipped++;
        return;
      }
      const { duplicate } = await api<{ duplicate: Item | null }>("/items/find-duplicate", { method: "POST", json: { phash } });
      if (duplicate) {
        result.skipped++;
        return;
      }
    }
    const image_key = await uploadImage(blob);
    // AI가 있으면 "AI 정리 전"으로 두고(버튼으로 정리), 없으면 이름만 임시로 붙여서 저장 → 사용자가 직접 입력
    const body = aiOn ? { image_key, phash, ai_pending: true } : { image_key, phash, name: `새 옷 ${++plainIndex}`, category: "top" };
    const item = await api<Item>("/items", { method: "POST", json: body });
    // 저장이 끝난 뒤에만 지문을 기억한다 (중간에 실패해 다시 시도할 때 "겹침"으로 잘못 건너뛰지 않게)
    if (phash) batchHashes.push(phash);
    result.saved.push(item);
    mutateQuery<Item[]>(ITEMS_PATH, (cur) => (cur ? [item, ...cur] : cur));
  };

  result.failed = cache.forRetry(await uploadSequentially(files, one, onProgress));
  return result;
}
