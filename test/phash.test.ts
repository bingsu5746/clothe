import { describe, expect, it } from "vitest";
import { DHASH_H, DHASH_W, hammingHex, isPhash, isSamePhoto, parsePhash, phashFromRgba, PHASH_MAX_DISTANCE } from "../shared/phash";
import { pickKeeper } from "../worker/lib/dedupe";

/** 칸마다 [r,g,b]를 돌려주는 함수로 17×16 RGBA 배열을 만든다 */
function rgba(fn: (x: number, y: number) => [number, number, number]): number[] {
  const out: number[] = [];
  for (let y = 0; y < DHASH_H; y++) for (let x = 0; x < DHASH_W; x++) out.push(...fn(x, y), 255);
  return out;
}

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
/** 결정적 "사진" (seed마다 다른 무늬) */
const pattern = (seed: number) => (x: number, y: number) => Math.sin(x * 0.9 + seed) * 60 + Math.cos(y * 0.7 + seed * 2) * 60 + 128;
const photo = (seed: number) => rgba((x, y) => {
  const v = pattern(seed)(x, y);
  return [clamp(v), clamp(v * 0.9), clamp(v * 0.8)];
});
const phashFromGray = phashFromRgba;

function flipBits(hash: string, n: number): string {
  const p = parsePhash(hash)!;
  const chars = p.bits.split("");
  for (let i = 0; i < n; i++) chars[i] = (parseInt(chars[i], 16) ^ 1).toString(16);
  return `d1:${Math.round(p.aspect * 1000)}:${chars.join("")}:${p.colors}`;
}

describe("사진 지문 (dHash)", () => {
  it("형식: d1:<비율>:<64자리 16진수>", () => {
    const h = phashFromGray(photo(1), 1080, 1350);
    expect(h).toMatch(/^d1:800:[0-9a-f]{64}:[0-9a-f]{48}$/);
    expect(isPhash(h)).toBe(true);
    expect(isPhash("d1:800:xyz")).toBe(false);
    expect(isPhash(null)).toBe(false);
  });

  it("같은 사진을 다시 압축해 밝기가 조금 달라져도 같은 사진으로 본다", () => {
    const a = phashFromGray(photo(1), 1080, 1350);
    const noisy = photo(1).map((v, i) => v + ((i * 7) % 3) - 1); // ±1 잡음
    const b = phashFromGray(noisy, 1079, 1350); // 크기도 1px 차이
    expect(isSamePhoto(a, b)).toBe(true);
  });

  it("다른 사진은 겹치지 않는다", () => {
    const a = phashFromGray(photo(1), 1080, 1350);
    const b = phashFromGray(photo(4), 1080, 1350);
    expect(hammingHex(parsePhash(a)!.bits, parsePhash(b)!.bits)).toBeGreaterThan(PHASH_MAX_DISTANCE);
    expect(isSamePhoto(a, b)).toBe(false);
  });

  it("다른 비트가 기준 이하면 같은 사진, 넘으면 다른 사진", () => {
    const a = phashFromGray(photo(2), 1000, 1000);
    expect(isSamePhoto(a, flipBits(a, PHASH_MAX_DISTANCE))).toBe(true);
    expect(isSamePhoto(a, flipBits(a, PHASH_MAX_DISTANCE + 1))).toBe(false);
  });

  it("밝기 무늬가 같아도 색이 다르면(민무늬 배경에 색만 다른 사진) 다른 사진", () => {
    const red = rgba(() => [200, 40, 40]);
    const blue = rgba(() => [40, 40, 200]);
    const a = phashFromRgba(red, 1000, 1000);
    const b = phashFromRgba(blue, 1000, 1000);
    expect(parsePhash(a)!.bits).toBe(parsePhash(b)!.bits); // 둘 다 민무늬라 밝기 비트는 같다
    expect(isSamePhoto(a, b)).toBe(false);
    expect(isSamePhoto(a, phashFromRgba(rgba(() => [205, 44, 38]), 1000, 1000))).toBe(true); // 압축으로 살짝 변한 같은 색
  });

  it("무늬가 같아도 가로세로비가 3% 넘게 다르면(잘라낸 사진 등) 다른 사진", () => {
    const a = phashFromGray(photo(3), 1080, 1350);
    expect(isSamePhoto(a, phashFromGray(photo(3), 1080, 1080))).toBe(false);
    expect(isSamePhoto(a, phashFromGray(photo(3), 1100, 1350))).toBe(true); // 약 1.8% 차이
  });

  it("지문이 없거나 깨졌으면 겹친다고 보지 않는다", () => {
    const a = phashFromGray(photo(1), 1, 1);
    expect(isSamePhoto(a, null)).toBe(false);
    expect(isSamePhoto("broken", a)).toBe(false);
  });
});

describe("겹치는 스크랩 중 남길 것", () => {
  it("AI 분석이 된 것 → 먼저 저장한 것", () => {
    const g = [
      { id: "b", analyzed: 0, created_at: "2026-12-01 10:00:00" },
      { id: "c", analyzed: 1, created_at: "2026-12-05 10:00:00" },
      { id: "a", analyzed: 0, created_at: "2026-11-01 10:00:00" },
    ];
    expect(pickKeeper(g).id).toBe("c");
    expect(pickKeeper(g.filter((x) => x.id !== "c")).id).toBe("a");
  });
});
