import type { Item } from "../../shared/types";
import { imageUrl } from "./api";

const W = 1080;
const H = 1350;

async function loadBitmap(key: string): Promise<ImageBitmap | null> {
  const url = imageUrl(key);
  if (!url) return null;
  try {
    const res = await fetch(url, { credentials: "same-origin" });
    if (!res.ok) return null;
    return await createImageBitmap(await res.blob());
  } catch {
    return null;
  }
}

/** 사진을 칸 안에 비율을 지켜 가운데 맞춰 그린다 */
function drawContain(ctx: CanvasRenderingContext2D, img: ImageBitmap, x: number, y: number, w: number, h: number) {
  const s = Math.min(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function todayText(): string {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * 코디를 사진 한 장(PNG, 1080×1350)으로 그린다: 제목 + 옷 사진 격자 + 옷 이름.
 * 옷 사진을 못 불러오면 그 칸에 이름만 쓴다.
 */
export async function renderOutfitImage(title: string, items: Item[]): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이미지를 만들지 못했어요");
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";

  ctx.fillStyle = "#faf9f7";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#141413";
  ctx.font = `600 30px ${font}`;
  ctx.fillText(todayText(), 72, 104);
  ctx.font = `700 60px ${font}`;
  ctx.fillText(title.length > 18 ? `${title.slice(0, 17)}…` : title, 72, 180);

  const shown = items.slice(0, 6);
  const cols = shown.length <= 2 ? shown.length || 1 : shown.length <= 4 ? 2 : 3;
  const rows = Math.ceil(shown.length / cols) || 1;
  const top = 230;
  const gap = 24;
  const cellW = (W - 72 * 2 - gap * (cols - 1)) / cols;
  const cellH = Math.min((H - top - 80 - gap * (rows - 1)) / rows, cellW * 1.4);
  const imgs = await Promise.all(shown.map((i) => (i.image_key ? loadBitmap(i.image_key) : Promise.resolve(null))));

  shown.forEach((item, n) => {
    const x = 72 + (n % cols) * (cellW + gap);
    const y = top + Math.floor(n / cols) * (cellH + gap);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(x, y, cellW, cellH, 20);
    ctx.fill();
    const img = imgs[n];
    const nameH = 56;
    if (img) {
      drawContain(ctx, img, x + 16, y + 16, cellW - 32, cellH - 32 - nameH);
      img.close();
    } else {
      // 사진이 없는 옷: 옅은 칸 + 카테고리 대신 이름 첫 글자
      ctx.fillStyle = "#efeee9";
      ctx.beginPath();
      ctx.roundRect(x + 16, y + 16, cellW - 32, cellH - 32 - nameH, 14);
      ctx.fill();
      ctx.fillStyle = "#b5b3ad";
      ctx.font = `600 ${Math.round(Math.min(cellW, cellH) / 4)}px ${font}`;
      const ch = item.name.trim().charAt(0) || "?";
      const m = ctx.measureText(ch);
      ctx.fillText(ch, x + cellW / 2 - m.width / 2, y + 16 + (cellH - 32 - nameH) / 2 + Math.min(cellW, cellH) / 12);
    }
    ctx.fillStyle = "#5c5b57";
    ctx.font = `500 28px ${font}`;
    const name = item.name.length > 14 ? `${item.name.slice(0, 13)}…` : item.name;
    ctx.fillText(name, x + 20, y + cellH - 24);
  });

  ctx.fillStyle = "#8a8984";
  ctx.font = `500 24px ${font}`;
  ctx.fillText("내 옷장", 72, H - 48);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지를 만들지 못했어요"))), "image/png"));
}

/** 공유 시트가 되면 공유(카카오톡 등), 안 되면 내려받기. 돌려주는 값: "shared" | "downloaded" | "cancelled" */
export async function shareOutfit(title: string, items: Item[]): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = await renderOutfitImage(title, items);
  // 파일 이름은 영문·숫자만 (브라우저에 따라 한글 이름이 "download"로 바뀌는 경우가 있어서)
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const file = new File([blob], `outfit-${stamp}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelled";
      // 공유가 막혔으면 내려받기로
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
