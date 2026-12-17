/**
 * 사진 "지문"(인지 해시) — 겹치는 스크랩 사진을 찾을 때 쓴다.
 *
 * 형식: "d1:<가로세로비 ×1000 정수>:<64자리 16진수 = 256비트 dHash>:<48자리 16진수 = 4×4 칸 평균 색>"
 * - dHash: 사진을 17×16 흑백으로 줄인 뒤, 한 줄에서 옆 칸보다 밝으면 1. 같은 사진을 다시 저장해서
 *   압축률·크기·밝기가 조금 달라져도 거의 같은 값이 나온다. 잘라낸(크롭) 사진이나 다른 사진은 크게 다르다.
 * - 색 배치: 사진을 4×4 칸으로 나눈 각 칸의 평균 R·G·B (각 0~15). 밝기 무늬만으로는 구분이 약한
 *   민무늬 배경 사진(색만 다른 사진)을 가르기 위해 함께 본다.
 *
 * 다른 사진을 잘못 지우면 안 되므로 기준은 보수적으로 잡는다. 세 조건을 모두 만족해야 같은 사진:
 *  - 가로세로비 차이 3% 이하
 *  - 256비트 중 다른 비트 12개 이하 (약 5%)
 *  - 4×4 칸 색: 칸·채널마다 차이 2 이하 (0~15 단계)
 */
export const PHASH_VERSION = "d1";
export const PHASH_MAX_DISTANCE = 12;
export const PHASH_MAX_ASPECT_DIFF = 0.03;
/** 4×4 칸 평균 색(0~15 단계)의 칸·채널별 최대 차이 */
export const PHASH_MAX_COLOR_DIFF = 2;
const GRID = 4;
export const DHASH_W = 17;
export const DHASH_H = 16;

const PHASH_RE = /^d1:(\d{1,6}):([0-9a-f]{64}):([0-9a-f]{48})$/;

export interface ParsedPhash {
  aspect: number;
  bits: string;
  colors: string;
}

export function parsePhash(v: unknown): ParsedPhash | null {
  if (typeof v !== "string") return null;
  const m = v.match(PHASH_RE);
  if (!m) return null;
  const aspect = Number(m[1]) / 1000;
  if (!(aspect > 0)) return null;
  return { aspect, bits: m[2], colors: m[3] };
}

export function isPhash(v: unknown): v is string {
  return parsePhash(v) !== null;
}

/**
 * DHASH_W×DHASH_H 크기로 줄인 RGBA 픽셀(행 우선, 칸마다 4바이트)과 원본 크기로 지문 문자열을 만든다.
 * 색 배치는 왼쪽 16×16 영역을 4×4 칸으로 나눠 계산한다.
 */
export function phashFromRgba(rgba: ArrayLike<number>, width: number, height: number): string {
  if (rgba.length !== DHASH_W * DHASH_H * 4) throw new Error("픽셀 배열 크기가 맞지 않아요");
  const gray: number[] = [];
  for (let i = 0; i < DHASH_W * DHASH_H; i++) gray.push(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  const cell = DHASH_H / GRID; // 16/4 = 4픽셀
  let colors = "";
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        for (let y = gy * cell; y < (gy + 1) * cell; y++) for (let x = gx * cell; x < (gx + 1) * cell; x++) sum += rgba[(y * DHASH_W + x) * 4 + ch];
        colors += Math.min(15, Math.floor(sum / (cell * cell) / 16)).toString(16);
      }
    }
  }
  return `${dhashFromGray(gray, width, height)}:${colors}`;
}

/** 흑백 밝기 배열(DHASH_W×DHASH_H, 행 우선)로 "d1:<비율>:<dHash>" 부분을 만든다 */
function dhashFromGray(gray: ArrayLike<number>, width: number, height: number): string {
  if (gray.length !== DHASH_W * DHASH_H) throw new Error("밝기 배열 크기가 맞지 않아요");
  let hex = "";
  let nibble = 0;
  let n = 0;
  for (let y = 0; y < DHASH_H; y++) {
    for (let x = 0; x < DHASH_W - 1; x++) {
      const bit = gray[y * DHASH_W + x] > gray[y * DHASH_W + x + 1] ? 1 : 0;
      nibble = (nibble << 1) | bit;
      if (++n % 4 === 0) {
        hex += nibble.toString(16);
        nibble = 0;
      }
    }
  }
  const aspect = Math.max(1, Math.round((width / height) * 1000));
  return `${PHASH_VERSION}:${aspect}:${hex}`;
}

const POP4 = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

export function hammingHex(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += POP4[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
  return d;
}

/** 두 지문이 같은 사진으로 보이는지 */
export function isSamePhoto(a: string | null | undefined, b: string | null | undefined): boolean {
  const pa = parsePhash(a);
  const pb = parsePhash(b);
  if (!pa || !pb) return false;
  if (Math.abs(pa.aspect - pb.aspect) / Math.max(pa.aspect, pb.aspect) > PHASH_MAX_ASPECT_DIFF) return false;
  for (let i = 0; i < pa.colors.length; i++) {
    if (Math.abs(parseInt(pa.colors[i], 16) - parseInt(pb.colors[i], 16)) > PHASH_MAX_COLOR_DIFF) return false;
  }
  return hammingHex(pa.bits, pb.bits) <= PHASH_MAX_DISTANCE;
}
