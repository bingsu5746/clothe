import { useSyncExternalStore } from "react";
import type { AutotagResult, Item } from "../../shared/types";
import { toast } from "../components/Toast";
import { api, ApiError } from "./api";
import { ITEMS_PATH } from "./items";
import { mutateQuery } from "./query";

/**
 * 옷장 사진 여러 장을 한 번에 등록하면 사진만 저장되고(ai_status = "pending"),
 * 사용자가 옷장의 "AI로 정리" 버튼(또는 선택한 옷의 "AI 정리")을 누르면 여기서 하나씩 AI로 이름·카테고리·색 등을 채운다.
 * 올릴 때마다 저절로 돌지 않는다 (무료 사용량을 원할 때만 쓰게).
 * 규칙은 스크랩 자동 분석(lib/autoAnalyze.ts)과 같다:
 *  - 한 번에 하나씩, 사이에 잠깐 쉬어서 Gemini 무료 티어의 분당 한도를 넘지 않게
 *  - 무료 사용량 한도(429)·키 없음(503)이면 멈추고 알림 → 나중에 버튼을 다시 누르면 이어서
 *  - 그 밖의 오류는 그 옷만 이번 실행에서 건너뛴다
 */
const GAP_MS = 4000;

type State = { queued: ReadonlySet<string>; running: string | null };
let state: State = { queued: new Set(), running: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const attempted = new Set<string>();
/** 이미 정리된 옷을 다시 정리하는 경우 (사용자가 골라서 누름) */
const forced = new Set<string>();
let order: string[] = [];
let looping = false;
let paused = false;
let errorShown = false;
let taggedThisRun = 0;

function applyItem(next: Item) {
  mutateQuery<Item[]>(ITEMS_PATH, (cur) => cur?.map((i) => (i.id === next.id ? next : i)));
}

async function loop() {
  if (looping) return;
  looping = true;
  try {
    while (order.length && !paused) {
      const id = order.shift()!;
      attempted.add(id);
      set({ queued: new Set(order), running: id });
      try {
        const force = forced.delete(id);
        const r = await api<AutotagResult>(`/items/${id}/autotag${force ? "?force=true" : ""}`, { method: "POST" });
        applyItem(r.item);
        if (r.tagged) taggedThisRun++;
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 0;
        if (status === 404) {
          mutateQuery<Item[]>(ITEMS_PATH, (cur) => cur?.filter((i) => i.id !== id));
        } else if (status === 429 || status === 503) {
          const left = order.length + 1;
          attempted.delete(id);
          order.forEach((x) => attempted.delete(x));
          order = [];
          paused = true;
          set({ queued: new Set(), running: null });
          toast.error(status === 429 ? `Gemini 무료 사용량을 다 써서 멈췄어요. 남은 옷 ${left}벌은 잠시 뒤 다시 눌러 주세요.` : (e as Error).message);
          return;
        } else {
          if (status === 422) {
            // 서버가 "직접 입력 필요"로 바꿨다 → 목록을 새로 받으면 반영되지만 바로 보이게
            mutateQuery<Item[]>(ITEMS_PATH, (cur) => cur?.map((i) => (i.id === id ? { ...i, ai_status: "failed" } : i)));
          }
          if (!errorShown) {
            errorShown = true;
            toast.error(`옷 정보 자동 입력 중 오류: ${(e as Error).message}`);
          }
        }
      }
      set({ running: null });
      if (order.length) await new Promise((r) => setTimeout(r, GAP_MS));
    }
    if (!order.length && taggedThisRun > 1) toast(`옷 ${taggedThisRun}벌의 정보를 AI가 채웠어요. 틀린 곳은 눌러서 고쳐 주세요.`);
    if (!order.length) taggedThisRun = 0;
  } finally {
    looping = false;
    set({ running: null });
  }
}

function enqueue(items: Item[]): number {
  if (paused) return 0;
  const fresh = items.filter((i) => (i.ai_status === "pending" || forced.has(i.id)) && !attempted.has(i.id) && !order.includes(i.id) && state.running !== i.id);
  if (!fresh.length) return 0;
  // 먼저 올린 사진부터 (목록 위쪽부터 채워지게 하려면 최근 것부터가 자연스럽지만, 올린 순서대로가 덜 헷갈린다)
  fresh.sort((a, b) => a.created_at.localeCompare(b.created_at));
  order.push(...fresh.map((i) => i.id));
  set({ queued: new Set(order) });
  void loop();
  return fresh.length;
}

/**
 * 버튼으로 시작: 고른 옷을 하나씩 정리한다. 넣은 옷 수를 돌려준다.
 * redo: 이미 정리된 옷도 AI로 다시 정리 (잘못 분류된 옷 고치기)
 */
export function tagItems(items: Item[], redo = false): number {
  paused = false;
  errorShown = false;
  const targets = items.filter((i) => (redo || i.ai_status === "pending") && i.image_key);
  if (redo) targets.forEach((i) => i.ai_status !== "pending" && forced.add(i.id));
  targets.forEach((i) => attempted.delete(i.id)); // 사용자가 다시 누르면 전에 실패한 옷도 다시
  return enqueue(targets);
}

/** 지금 정리 중이거나 기다리는 옷 수 (버튼 표시용) */
export function useAutoTagLeft(): number {
  const s = useSyncExternalStore(subscribe, () => state);
  return s.queued.size + (s.running ? 1 : 0);
}

/** 옷 하나의 자동 입력 상태: running(채우는 중) / queued(대기) / null */
export function useAutoTagStatus(id: string | undefined): "running" | "queued" | null {
  const s = useSyncExternalStore(subscribe, () => state);
  if (!id) return null;
  if (s.running === id) return "running";
  if (s.queued.has(id)) return "queued";
  return null;
}
