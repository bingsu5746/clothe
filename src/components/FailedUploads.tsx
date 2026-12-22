import { useEffect, useRef } from "react";
import type { FailedUpload } from "../lib/uploadQueue";
import { Button } from "./Button";
import { RefreshIcon } from "./icons";

/**
 * 여러 장 올리기에서 끝까지 안 된 사진: 어떤 사진인지 작게 보여 주고 그 사진들만 다시 올린다.
 */
export function FailedUploads({ failed, total, onRetry, onDismiss, busy }: { failed: FailedUpload[]; total: number; onRetry: (files: File[]) => void; onDismiss: () => void; busy: boolean }) {
  const reasons = [...new Set(failed.map((f) => f.reason))];
  return (
    <section role="alert" aria-label="올리지 못한 사진" className="mb-5 rounded-lg bg-surface p-4 shadow-[0_0_0_1px_var(--line)]">
      <h2 className="text-callout font-semibold">
        {total > failed.length ? `${total}장 중 ${failed.length}장을 올리지 못했어요` : `사진 ${failed.length}장을 올리지 못했어요`}
      </h2>
      <p className="mt-1 text-footnote text-muted">{reasons.join(" / ")}</p>
      <ul className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label="올리지 못한 사진 목록">
        {failed.map((f, i) => (
          <li key={i} className="shrink-0">
            <Thumb file={f.file} alt={f.file.name || `사진 ${i + 1}`} />
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" size="sm" icon={<RefreshIcon size={16} />} loading={busy} onClick={() => onRetry(failed.map((f) => f.file))}>
          실패한 {failed.length}장 다시 시도
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss} disabled={busy}>
          닫기
        </Button>
      </div>
    </section>
  );
}

/** 미리보기 주소는 만든 effect 안에서 같이 정리한다 (렌더 중에 만들면 정리가 먼저 돌아 빈 그림이 될 수 있다) */
function Thumb({ file, alt }: { file: File; alt: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img ref={ref} alt={alt} className="size-16 rounded-md bg-surface-2 object-cover" />;
}
