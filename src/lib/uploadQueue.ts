import { ApiError } from "./api";

/**
 * 사진 여러 장을 한 장씩 차례로 처리한다.
 * - 한 번에 하나만: iPhone 사진(12MP 이상)을 여러 장 동시에 풀면 Safari 메모리 한도에 걸려
 *   일부 사진을 읽지 못하는 일이 생길 수 있어서.
 * - 잠깐 끊긴 네트워크·서버 오류(5xx)·사진 읽기 실패는 조금 쉬었다가 두 번 더 시도한다.
 *   사진 자체가 안 되는 경우(형식·크기 400/413/415)는 다시 해도 같으니 바로 실패로 둔다.
 * - 끝까지 안 된 사진은 파일 그대로 돌려줘서 화면에서 "다시 시도"할 수 있게 한다.
 */
export interface FailedUpload {
  file: File;
  reason: string;
}

const RETRY_DELAYS_MS = [1200, 3500];

function retriable(e: unknown): boolean {
  if (e instanceof ApiError) return e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;
  return true; // 네트워크 끊김, 사진 디코딩 실패 등
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function uploadSequentially(
  files: File[],
  one: (file: File) => Promise<void>,
  onProgress: (done: number) => void,
  delays: readonly number[] = RETRY_DELAYS_MS,
): Promise<FailedUpload[]> {
  const failed: FailedUpload[] = [];
  let done = 0;
  for (const file of files) {
    for (let attempt = 0; ; attempt++) {
      try {
        await one(file);
        break;
      } catch (e) {
        if (attempt < delays.length && retriable(e)) {
          await sleep(delays[attempt]);
          continue;
        }
        failed.push({ file, reason: (e as Error).message || "알 수 없는 오류" });
        break;
      }
    }
    onProgress(++done);
  }
  return failed;
}

/**
 * 압축한 사진을 기억해 둔다. 다시 시도할 때 원본 파일을 또 읽지 않고(브라우저가 원본을 다시 못 여는 경우가 있고,
 * 큰 사진을 또 푸는 것도 무겁다) 이미 줄여 둔 사진으로 올린다.
 */
export function compressCache(compress: (file: File) => Promise<Blob>) {
  const done = new Map<File, Blob>();
  return {
    async get(file: File): Promise<Blob> {
      const hit = done.get(file);
      if (hit) return hit;
      const blob = await compress(file);
      done.set(file, blob);
      return blob;
    },
    /** 실패 목록의 파일을 (있으면) 압축본으로 바꾼다 */
    forRetry(failed: FailedUpload[]): FailedUpload[] {
      return failed.map((f) => {
        const blob = done.get(f.file);
        return blob ? { ...f, file: new File([blob], f.file.name || "photo", { type: blob.type }) } : f;
      });
    },
  };
}
