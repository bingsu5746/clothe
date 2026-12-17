import { useState } from "react";
import type { Inspiration } from "../../shared/types";
import { BookmarkIcon, PlusIcon } from "../components/icons";
import { PhotoInput } from "../components/items";
import { Button, Empty, Img, Notice, Page, Skeleton, Spinner, buttonClass, iconButtonClass, toast } from "../components/ui";
import { api, imageUrl, uploadImage } from "../lib/api";
import { compressImage } from "../lib/image";
import { mutateQuery, useQuery } from "../lib/query";
import { AppLink, useNav } from "../lib/router";

export const INSPO_PATH = "/inspirations";
/** 스크랩 타일 비율: 인스타 세로 사진(4:5)에 맞춘 균일한 격자 */
const TILE_RATIO = "4 / 5";
const GRID = "grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:gap-x-4 lg:grid-cols-4 xl:grid-cols-5";
/** 여러 장을 올릴 때 동시에 처리하는 개수 (폰 메모리·업로드 속도 균형) */
const PARALLEL = 3;

async function saveOne(file: File): Promise<Inspiration> {
  const key = await uploadImage(await compressImage(file));
  return api<Inspiration>("/inspirations", { method: "POST", json: { image_key: key } });
}

export default function Inspirations() {
  const { data, loading, error, reload } = useQuery<Inspiration[]>(INSPO_PATH);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const nav = useNav();
  const busy = progress !== null;

  /** 고른 사진을 모두 저장한다. 한 장이면 바로 그 사진을 열고, 여러 장이면 목록에 그대로 둔다. */
  const add = async (files: File[]) => {
    setErr(null);
    setProgress({ done: 0, total: files.length });
    const saved: Inspiration[] = [];
    const failures: string[] = [];
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const file = files[next++];
        try {
          const insp = await saveOne(file);
          saved.push(insp);
          // 목록 맨 앞에 바로 끼워 넣어서 올라가는 대로 보이게
          mutateQuery<Inspiration[]>(INSPO_PATH, (cur) => (cur ? [insp, ...cur] : cur));
        } catch (e) {
          failures.push((e as Error).message || "알 수 없는 오류");
        }
        setProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, files.length) }, worker));
    setProgress(null);

    if (files.length === 1 && saved.length === 1) {
      nav(`/inspo/${saved[0].id}`);
      return;
    }
    if (failures.length) {
      const reasons = [...new Set(failures)].join(" / ");
      setErr(saved.length ? `${files.length}장 중 ${failures.length}장을 저장하지 못했어요. ${reasons}` : reasons);
    }
    if (saved.length > 1) toast(`사진 ${saved.length}장을 저장했어요. 사진을 열면 AI가 분석해요.`);
  };

  const uploadLabel = progress ? `${progress.done}/${progress.total}` : null;

  return (
    <Page
      title="스크랩"
      eyebrow={data?.length ? `${data.length}장` : undefined}
      subtitle="마음에 든 코디 사진을 모아 두면, AI가 옷을 하나씩 나눠 내 옷장과 비교해 줘요. 사진은 여러 장을 한 번에 올릴 수 있어요."
      right={
        <div className="flex items-center gap-2">
          {uploadLabel && (
            <span className="text-footnote tabular-nums text-muted" role="status" aria-live="polite">
              올리는 중 {uploadLabel}
            </span>
          )}
          <PhotoInput onPickMany={add} disabled={busy} label="사진 추가 (여러 장 선택 가능)" className={iconButtonClass("primary")}>
            {busy ? <Spinner size={16} /> : <PlusIcon size={20} />}
          </PhotoInput>
        </div>
      }
    >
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
          {data.map((i) => (
            <AppLink key={i.id} to={`/inspo/${i.id}`} className="pressable-soft group block min-w-0 rounded-md">
              <Img src={imageUrl(i.image_key)} ratio={TILE_RATIO} className="rounded-md transition-shadow duration-(--dur-base) group-hover:shadow-[0_0_0_1px_var(--line-strong)]" />
              <p className="mt-2 line-clamp-2 px-0.5 text-footnote text-muted">{i.analysis?.summary ?? "아직 분석하지 않았어요"}</p>
            </AppLink>
          ))}
        </div>
      )}
    </Page>
  );
}
