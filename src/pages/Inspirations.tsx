import { useEffect, useRef, useState } from "react";
import { isSamePhoto } from "../../shared/phash";
import type { Inspiration, InspirationCreateResult, PhashBackfillResult } from "../../shared/types";
import { BookmarkIcon, PlusIcon, SparkIcon, TrashIcon } from "../components/icons";
import { PhotoInput } from "../components/items";
import { Button, Empty, Img, Notice, Page, Skeleton, Spinner, buttonClass, confirmDialog, iconButtonClass, toast } from "../components/ui";
import { FailedUploads } from "../components/FailedUploads";
import { SelectMark, SelectionBar } from "../components/Selection";
import { useAiConfigured } from "../lib/status";
import { compressCache, type FailedUpload, uploadSequentially } from "../lib/uploadQueue";
import { api, imageUrl, uploadImage } from "../lib/api";
import { compressImage } from "../lib/image";
import { computePhash } from "../lib/phash";
import { analyzeInspirations, useAnalyzeLeft, useAnalyzeStatus } from "../lib/autoAnalyze";
import { mutateQuery, useQuery } from "../lib/query";
import { AppLink, useNav } from "../lib/router";

export const INSPO_PATH = "/inspirations";
/** 스크랩 타일 비율: 인스타 세로 사진(4:5)에 맞춘 균일한 격자 */
const TILE_RATIO = "4 / 5";
const GRID = "grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:gap-x-4 lg:grid-cols-4 xl:grid-cols-5";

type SaveResult = { kind: "saved"; insp: Inspiration } | { kind: "duplicate"; insp: Inspiration | null };

/**
 * 한 장 저장. 겹치는 사진이면 올리지 않는다.
 * batchHashes: 이번에 같이 고른 사진들의 지문 (같은 사진을 두 번 고른 경우 거르기)
 */
async function saveOne(file: File, batchHashes: string[], compress: (f: File) => Promise<Blob> = (f) => compressImage(f)): Promise<SaveResult> {
  const blob = await compress(file);
  const phash = await computePhash(blob).catch(() => null); // 지문 계산이 안 되는 사진도 저장은 한다
  if (phash) {
    if (batchHashes.some((h) => isSamePhoto(h, phash))) return { kind: "duplicate", insp: null };
    const { duplicate } = await api<{ duplicate: Inspiration | null }>("/inspirations/find-duplicate", { method: "POST", json: { phash } });
    if (duplicate) return { kind: "duplicate", insp: duplicate };
  }
  const key = await uploadImage(blob);
  const res = await api<InspirationCreateResult>("/inspirations", { method: "POST", json: { image_key: key, phash } });
  // 저장이 끝난 뒤에만 지문을 기억한다 (중간에 실패해 다시 시도할 때 "겹침"으로 잘못 건너뛰지 않게)
  if (phash) batchHashes.push(phash);
  return res.duplicate ? { kind: "duplicate", insp: res } : { kind: "saved", insp: res };
}

async function fetchStoredPhash(insp: Inspiration): Promise<string> {
  const url = imageUrl(insp.image_key);
  if (!url) throw new Error("사진 주소가 없어요");
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`사진을 불러오지 못했어요 (${res.status})`);
  return computePhash(await res.blob());
}

/**
 * 지문이 없는 예전 스크랩(단축어로 넣은 사진 포함)의 지문을 뒤에서 하나씩 채운다.
 * 서버가 겹치는 사진을 찾으면 하나만 남기고 지우므로, 지워진 것을 목록에서 빼고 몇 장 정리했는지 알려 준다.
 */
function useDuplicateCleanup(data: Inspiration[] | null | undefined) {
  const started = useRef(new Set<string>());
  const queue = useRef<Inspiration[]>([]);
  const running = useRef(false);
  const alive = useRef(true);

  // 화면을 떠날 때만 멈춘다 (목록이 바뀔 때마다 멈추면 한 장씩만 처리하고 끝나 버린다)
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    const todo = data.filter((i) => i.kind === "photo" && !i.phash && !started.current.has(i.id));
    if (!todo.length) return;
    todo.forEach((i) => started.current.add(i.id));
    // 먼저 저장한 사진부터 처리 → 겹치면 분석 안 된 경우 먼저 저장한 쪽이 남는다
    queue.current.push(...todo.reverse());
    if (running.current) return;
    running.current = true;
    (async () => {
      let removedCount = 0;
      const removedIds = new Set<string>();
      while (queue.current.length && alive.current) {
        const insp = queue.current.shift()!;
        if (removedIds.has(insp.id)) continue; // 앞에서 이미 겹쳐서 지워진 사진
        try {
          const phash = await fetchStoredPhash(insp);
          const r = await api<PhashBackfillResult>(`/inspirations/${insp.id}/phash`, { method: "PUT", json: { phash } });
          if (r.removed_ids.length) {
            removedCount += r.removed_ids.length;
            r.removed_ids.forEach((id) => removedIds.add(id));
            mutateQuery<Inspiration[]>(INSPO_PATH, (cur) => cur?.filter((x) => !removedIds.has(x.id)));
          }
          if (!removedIds.has(insp.id)) {
            mutateQuery<Inspiration[]>(INSPO_PATH, (cur) => cur?.map((x) => (x.id === insp.id ? { ...x, phash } : x)));
          }
        } catch {
          // 이번엔 건너뛰고 다음에 목록을 열 때 다시 시도
          started.current.delete(insp.id);
        }
      }
      running.current = false;
      if (removedCount) toast(`겹치는 사진 ${removedCount}장을 정리했어요`);
    })();
  }, [data]);
}

export default function Inspirations() {
  const { data, loading, error, reload } = useQuery<Inspiration[]>(INSPO_PATH);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const nav = useNav();
  const busy = progress !== null;
  useDuplicateCleanup(busy ? null : data);

  /** 고른 사진을 한 장씩 저장한다 (안 되면 자동으로 다시 시도). 한 장이면 바로 그 사진을 열고, 여러 장이면 목록에 그대로 둔다. */
  const [failed, setFailed] = useState<{ list: FailedUpload[]; total: number } | null>(null);
  const add = async (files: File[]) => {
    setErr(null);
    setFailed(null);
    setProgress({ done: 0, total: files.length });
    const saved: Inspiration[] = [];
    const batchHashes: string[] = [];
    let skipped = 0;
    let firstDuplicate: Inspiration | null = null;
    const cache = compressCache((f) => compressImage(f));
    const fails = cache.forRetry(await uploadSequentially(
      files,
      async (file) => {
        const r = await saveOne(file, batchHashes, cache.get);
        if (r.kind === "duplicate") {
          skipped++;
          firstDuplicate ??= r.insp;
        } else {
          saved.push(r.insp);
          // 목록 맨 앞에 바로 끼워 넣어서 올라가는 대로 보이게
          mutateQuery<Inspiration[]>(INSPO_PATH, (cur) => (cur ? [r.insp, ...cur] : cur));
        }
      },
      (done) => setProgress({ done, total: files.length }),
    ));
    setProgress(null);

    if (files.length === 1 && saved.length === 1) {
      nav(`/inspo/${saved[0].id}`);
      return;
    }
    if (files.length === 1 && skipped === 1) {
      toast("이미 스크랩한 사진이에요");
      // 콜백 안에서 채운 값이라 타입 좁히기가 따라오지 못해서 다시 적어 준다
      const dup = firstDuplicate as Inspiration | null;
      if (dup) nav(`/inspo/${dup.id}`);
      return;
    }
    if (fails.length) setFailed({ list: fails, total: files.length });
    const parts: string[] = [];
    if (saved.length) parts.push(`사진 ${saved.length}장을 저장했어요`);
    if (skipped) parts.push(`겹치는 사진 ${skipped}장은 건너뛰었어요`);
    if (parts.length && (saved.length > 1 || skipped)) toast(`${parts.join(". ")}.${saved.length && aiOn ? " \"AI 분석\"을 누르면 분석해요." : ""}`);
  };

  // AI 분석 (버튼을 눌렀을 때만)
  const aiOn = useAiConfigured() === true;
  const unanalyzed = (data ?? []).filter((i) => i.kind === "photo" && !i.analysis);
  const analyzeLeft = useAnalyzeLeft();
  const startAnalyze = (list: Inspiration[]) => {
    const n = analyzeInspirations(list);
    if (n) toast(`사진 ${n}장을 하나씩 분석할게요. 화면을 닫지 말고 잠시 기다려 주세요.`);
  };

  // 여러 장 고르기 → AI 분석 / 삭제
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };
  const pickedList = (data ?? []).filter((i) => picked.has(i.id));
  const pickedUnanalyzed = pickedList.filter((i) => !i.analysis);
  const deletePicked = async () => {
    const n = pickedList.length;
    if (!n || !(await confirmDialog({ title: `스크랩 ${n}장을 삭제할까요?`, message: "되돌릴 수 없어요. 위시리스트에 담아 둔 옷은 그대로 남아요.", confirmLabel: "삭제", destructive: true }))) return;
    setDeleting(true);
    try {
      const { deleted } = await api<{ deleted: number }>("/inspirations/delete", { method: "POST", json: { ids: [...picked] } });
      mutateQuery<Inspiration[]>(INSPO_PATH, (cur) => cur?.filter((i) => !picked.has(i.id)));
      toast(`스크랩 ${deleted}장을 삭제했어요`);
      stopSelecting();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const uploadLabel = progress ? `${progress.done}/${progress.total}` : null;

  return (
    <Page
      title="스크랩"
      eyebrow={data?.length ? `${data.length}장` : undefined}
      subtitle="마음에 든 코디 사진을 모아 두고, AI 분석을 누르면 옷을 하나씩 나눠 내 옷장과 비교해 줘요. 사진은 여러 장을 한 번에 올릴 수 있어요."
      right={
        selecting ? (
          <Button size="sm" variant="secondary" onClick={stopSelecting}>
            완료
          </Button>
        ) : (
        <div className="flex items-center gap-2">
          {!!data?.length && !busy && (
            <Button size="sm" variant="ghost" onClick={() => setSelecting(true)}>
              선택
            </Button>
          )}
          {uploadLabel && (
            <span className="text-footnote tabular-nums text-muted" role="status" aria-live="polite">
              올리는 중 {uploadLabel}
            </span>
          )}
          <PhotoInput onPickMany={add} disabled={busy} label="사진 추가 (여러 장 선택 가능)" className={iconButtonClass("primary")}>
            {busy ? <Spinner size={16} /> : <PlusIcon size={20} />}
          </PhotoInput>
        </div>
        )
      }
    >
      {failed && <FailedUploads failed={failed.list} total={failed.total} busy={busy} onRetry={(files) => void add(files)} onDismiss={() => setFailed(null)} />}
      {aiOn && unanalyzed.length > 0 && !selecting && (
        <div className="mb-5 flex items-center gap-3 rounded-lg bg-surface px-4 py-3 shadow-[0_0_0_1px_var(--line)]">
          <SparkIcon size={20} className="shrink-0 text-ink-2" />
          <div className="min-w-0 flex-1">
            <div className="text-subhead font-medium">분석 안 한 사진 {unanalyzed.length}장</div>
            <div className="text-footnote text-muted">{analyzeLeft ? `분석하는 중이에요 (남은 ${analyzeLeft}장). 이 화면을 열어 두세요.` : "누르면 하나씩 분석해요. 원하는 사진만 하려면 \"선택\"으로 골라 주세요."}</div>
          </div>
          <Button size="sm" variant="primary" loading={analyzeLeft > 0} disabled={analyzeLeft > 0} onClick={() => startAnalyze(unanalyzed)}>
            AI 분석
          </Button>
        </div>
      )}
      {err && (
        <Notice className="mb-4" title="사진을 저장하지 못했어요">
          {err}
        </Notice>
      )}
      {loading ? (
        <div className={GRID} role="status" aria-label="불러오는 중">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="rounded-md" style={{ aspectRatio: TILE_RATIO }} />
          ))}
        </div>
      ) : error && !data ? (
        <Notice
          title="스크랩을 불러오지 못했어요"
          action={
            <Button size="sm" onClick={reload}>
              다시 시도
            </Button>
          }
        >
          {error}
        </Notice>
      ) : !data?.length ? (
        <Empty
          icon={<BookmarkIcon size={26} />}
          title="스크랩한 코디가 없어요"
          action={
            <PhotoInput onPickMany={add} disabled={busy} className={buttonClass({ variant: "primary" })}>
              {busy ? <Spinner size={16} /> : <PlusIcon size={18} />} {uploadLabel ? `올리는 중 ${uploadLabel}` : "사진 추가"}
            </PhotoInput>
          }
        >
          인스타그램이나 핀터레스트에서 저장한 사진을 올려 보세요. 여러 장을 한 번에 골라도 돼요. iPhone 공유 시트(단축어)로도 보낼 수 있어요.
        </Empty>
      ) : (
        <div className={GRID}>
          {data.map((i) =>
            selecting ? (
              <button key={i.id} type="button" aria-pressed={picked.has(i.id)} onClick={() => toggle(i.id)} className="pressable-soft group block w-full min-w-0 rounded-md text-left">
                <div className="relative">
                  <SelectMark checked={picked.has(i.id)} />
                  <Img src={imageUrl(i.image_key)} alt="" ratio={TILE_RATIO} className={`rounded-md transition-shadow duration-(--dur-base) ${picked.has(i.id) ? "shadow-[0_0_0_2px_var(--ink)]" : ""}`} />
                </div>
                <TileCaption insp={i} />
              </button>
            ) : (
              <AppLink key={i.id} to={`/inspo/${i.id}`} className="pressable-soft group block min-w-0 rounded-md">
                <Img src={imageUrl(i.image_key)} ratio={TILE_RATIO} className="rounded-md transition-shadow duration-(--dur-base) group-hover:shadow-[0_0_0_1px_var(--line-strong)]" />
                <TileCaption insp={i} />
              </AppLink>
            ),
          )}
        </div>
      )}
      {selecting && (
        <>
          <div aria-hidden className="h-20" />
          <SelectionBar count={picked.size} total={data?.length ?? 0} onAll={() => setPicked(picked.size === (data?.length ?? 0) ? new Set() : new Set((data ?? []).map((i) => i.id)))}>
            {aiOn && pickedUnanalyzed.length > 0 && (
              <Button size="sm" icon={<SparkIcon size={16} />} disabled={analyzeLeft > 0} onClick={() => { startAnalyze(pickedUnanalyzed); stopSelecting(); }}>
                AI 분석
              </Button>
            )}
            <Button size="sm" variant="danger" icon={<TrashIcon size={16} />} loading={deleting} disabled={!picked.size} onClick={() => void deletePicked()}>
              삭제
            </Button>
          </SelectionBar>
        </>
      )}
    </Page>
  );
}

/** 스크랩 타일 아래 글: 분석 요약 / 분석 중 / 대기 중 / 아직 안 함 */
function TileCaption({ insp }: { insp: Inspiration }) {
  const status = useAnalyzeStatus(insp.id);
  const text = insp.analysis?.summary
    ? insp.analysis.summary
    : insp.kind === "collage"
      ? "콜라주 그림"
      : status === "running"
        ? "AI가 분석하는 중…"
        : status === "queued"
          ? "분석 대기 중"
          : "분석 전";
  return <p className="mt-2 line-clamp-2 px-0.5 text-footnote text-muted">{text}</p>;
}
