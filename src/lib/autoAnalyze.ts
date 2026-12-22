import { useSyncExternalStore } from "react";
import type { Inspiration } from "../../shared/types";
import { toast } from "../components/Toast";
import { api, ApiError } from "./api";
import { mutateQuery } from "./query";

/**
 * 스크랩 분석.
 * 사용자가 스크랩 화면의 "AI 분석" 버튼(또는 선택한 사진의 "AI 분석")을 누르면 하나씩(최근 것부터) Gemini로 분석한다.
 * 올릴 때마다 저절로 돌지 않는다 (무료 사용량을 원할 때만 쓰게).
 * - 한 번에 하나씩, 사이에 잠깐 쉬어서 Gemini 무료 티어의 분당 요청 한도를 넘지 않게 한다.
 * - 무료 사용량 한도(429)·키 없음(503)이면 멈추고 알려 준다. 버튼을 다시 누르면 이어서.
 * - 그 밖의 오류(안전 필터 등)는 그 사진만 이번 실행에서 건너뛰고 다음 사진으로 넘어간다.
 * - 상세 화면에서 직접 누른 분석도 같은 곳을 거쳐서, 같은 사진을 두 번 분석하지 않는다.
 */
export const INSPO_LIST_PATH = "/inspirations";
const GAP_MS = 4000;

type State = { queued: ReadonlySet<string>; running: string | null; paused: string | null };
let state: State = { queued: new Set(), running: null, paused: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const inFlight = new Map<string, Promise<Inspiration>>();
/** 이번 실행에서 이미 시도한 사진 (실패해도 계속 다시 부르지 않게) */
const attempted = new Set<string>();
let order: string[] = [];
let looping = false;
let errorShown = false;

function applyResult(next: Inspiration) {
  mutateQuery<Inspiration[]>(INSPO_LIST_PATH, (cur) => cur?.map((i) => (i.id === next.id ? next : i)));
}

/** 분석 한 번 (같은 사진을 동시에 두 번 부르지 않는다). 결과는 스크랩 목록 캐시에 바로 반영. */
export function analyzeInspiration(id: string, force = false): Promise<Inspiration> {
  const running = inFlight.get(id);
  if (running && !force) return running;
  attempted.add(id);
  const p = api<Inspiration>(`/inspirations/${id}/analyze${force ? "?force=true" : ""}`, { method: "POST" })
    .then((r) => {
      applyResult(r);
      return r;
    })
    .finally(() => {
      inFlight.delete(id);
      if (state.running === id) set({ running: null });
    });
  inFlight.set(id, p);
  set({ running: id });
  return p;
}

async function loop() {
  if (looping) return;
  looping = true;
  try {
    while (order.length && !state.paused) {
      const id = order.shift()!;
      set({ queued: new Set(order) });
      try {
        await analyzeInspiration(id);
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 0;
        if (status === 429 || status === 503) {
          const left = order.length + 1;
          attempted.delete(id); // 한도가 풀리면 다음 실행에서 다시
          order.forEach((x) => attempted.delete(x));
          order = [];
          set({ queued: new Set(), paused: (e as Error).message });
          toast.error(status === 429 ? `Gemini 무료 사용량을 다 써서 멈췄어요. 남은 ${left}장은 잠시 뒤 다시 눌러 주세요.` : (e as Error).message);
          return;
        }
        if (!errorShown) {
          errorShown = true;
          toast.error(`스크랩 자동 분석 중 오류: ${(e as Error).message}`);
        }
      }
      if (order.length) await new Promise((r) => setTimeout(r, GAP_MS));
    }
  } finally {
    looping = false;
  }
}

/** 큐에 넣기 (최근 것부터). 이미 분석 중이거나 이번 실행에서 시도한 사진은 빼고. */
function enqueue(list: Inspiration[]): number {
  if (state.paused) return 0;
  const fresh = list.filter((i) => !i.analysis && !attempted.has(i.id) && !inFlight.has(i.id) && !order.includes(i.id));
  if (!fresh.length) return 0;
  fresh.sort((a, b) => b.created_at.localeCompare(a.created_at));
  order.push(...fresh.map((i) => i.id));
  set({ queued: new Set(order) });
  void loop();
  return fresh.length;
}

/** 버튼으로 시작: 고른 스크랩 중 아직 분석 안 한 것을 하나씩 분석한다. 넣은 수를 돌려준다. */
export function analyzeInspirations(list: Inspiration[]): number {
  errorShown = false;
  if (state.paused) set({ paused: null });
  const targets = list.filter((i) => !i.analysis);
  targets.forEach((i) => attempted.delete(i.id)); // 사용자가 다시 누르면 전에 실패한 사진도 다시
  return enqueue(targets);
}

/** 지금 분석 중이거나 기다리는 사진 수 (버튼 표시용) */
export function useAnalyzeLeft(): number {
  const s = useSyncExternalStore(subscribe, () => state);
  return s.queued.size + (s.running ? 1 : 0);
}

export type AnalyzeStatus = "running" | "queued" | null;

/** 사진 하나의 자동 분석 상태 (목록·상세 화면 표시용) */
export function useAnalyzeStatus(id: string | undefined): AnalyzeStatus {
  const s = useSyncExternalStore(subscribe, () => state);
  if (!id) return null;
  if (s.running === id) return "running";
  if (s.queued.has(id)) return "queued";
  return null;
}
