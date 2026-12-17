import { DHASH_H, DHASH_W, phashFromRgba } from "../../shared/phash";

async function decode(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(blob);
    } catch {
      /* 아래 <img> 방식으로 */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 사진 지문(shared/phash.ts) 계산. 저장되는 사진과 같은 상태(압축된 Blob)로 계산해야 비교가 맞다.
 * 계단 현상을 줄이려고 한 번 중간 크기로 줄인 뒤 17×16으로 줄인다.
 */
export async function computePhash(blob: Blob): Promise<string> {
  const src = await decode(blob);
  const w = "naturalWidth" in src ? src.naturalWidth : src.width;
  const h = "naturalHeight" in src ? src.naturalHeight : src.height;
  if (!w || !h) throw new Error("사진 크기를 읽지 못했어요");

  const mid = document.createElement("canvas");
  mid.width = DHASH_W * 8;
  mid.height = DHASH_H * 8;
  const mctx = mid.getContext("2d");
  if (!mctx) throw new Error("캔버스를 만들지 못했어요");
  mctx.imageSmoothingQuality = "high";
  mctx.drawImage(src, 0, 0, mid.width, mid.height);
  if ("close" in src) src.close();

  const small = document.createElement("canvas");
  small.width = DHASH_W;
  small.height = DHASH_H;
  const sctx = small.getContext("2d", { willReadFrequently: true });
  if (!sctx) throw new Error("캔버스를 만들지 못했어요");
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(mid, 0, 0, DHASH_W, DHASH_H);
  // 투명한 부분(PNG 등)은 흰 바탕 위에 놓인 것처럼 계산되도록 먼저 흰색으로 칠한다
  const { data } = sctx.getImageData(0, 0, DHASH_W, DHASH_H);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * a + 255 * (1 - a));
  }
  return phashFromRgba(data, w, h);
}
