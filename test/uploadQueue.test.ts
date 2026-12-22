import { describe, expect, it } from "vitest";
import { ApiError } from "../src/lib/api";
import { uploadSequentially } from "../src/lib/uploadQueue";

const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });

describe("여러 장 올리기 (한 장씩, 자동 다시 시도)", () => {
  it("한 장씩 차례로 처리하고, 잠깐 실패한 사진은 다시 시도해서 성공시킨다", async () => {
    const tries = new Map<string, number>();
    let running = 0;
    let maxRunning = 0;
    const progress: number[] = [];
    const failed = await uploadSequentially(
      [file("a"), file("b"), file("c")],
      async (f) => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((r) => setTimeout(r, 1));
        running--;
        const n = (tries.get(f.name) ?? 0) + 1;
        tries.set(f.name, n);
        if (f.name === "b" && n === 1) throw new ApiError(0, "서버에 연결하지 못했어요");
        if (f.name === "c" && n < 3) throw new Error("이미지를 읽지 못했어요");
      },
      (d) => progress.push(d),
      [0, 0],
    );
    expect(failed).toEqual([]);
    expect(maxRunning).toBe(1);
    expect(tries.get("b")).toBe(2);
    expect(tries.get("c")).toBe(3);
    expect(progress).toEqual([1, 2, 3]);
  });

  it("다시 해도 안 되는 사진과 형식 오류는 파일과 이유를 돌려준다 (형식 오류는 다시 시도하지 않음)", async () => {
    const tries = new Map<string, number>();
    const a = file("a");
    const b = file("b");
    const failed = await uploadSequentially(
      [a, b, file("ok")],
      async (f) => {
        tries.set(f.name, (tries.get(f.name) ?? 0) + 1);
        if (f.name === "a") throw new ApiError(503, "잠시 후 다시");
        if (f.name === "b") throw new ApiError(415, "지원하지 않는 이미지 형식이에요");
      },
      () => {},
      [0, 0],
    );
    expect(failed.map((f) => f.file)).toEqual([a, b]);
    expect(failed[1].reason).toBe("지원하지 않는 이미지 형식이에요");
    expect(tries.get("a")).toBe(3);
    expect(tries.get("b")).toBe(1);
  });
});

describe("다시 시도는 압축해 둔 사진으로", () => {
  it("같은 파일은 한 번만 압축하고, 실패 목록은 압축본 파일로 바꾼다", async () => {
    let compressed = 0;
    const { compressCache } = await import("../src/lib/uploadQueue");
    const cache = compressCache(async () => {
      compressed++;
      return new Blob(["small"], { type: "image/webp" });
    });
    const orig = file("big.jpg");
    await cache.get(orig);
    await cache.get(orig);
    expect(compressed).toBe(1);
    const untouched = file("never.jpg");
    const [a, b] = cache.forRetry([
      { file: orig, reason: "x" },
      { file: untouched, reason: "y" },
    ]);
    expect(a.file).not.toBe(orig);
    expect(a.file.type).toBe("image/webp");
    expect(a.file.name).toBe("big.jpg");
    expect(await a.file.text()).toBe("small");
    expect(b.file).toBe(untouched); // 압축 전에 실패한 사진은 원본 그대로
  });
});
