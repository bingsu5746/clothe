import type { ReactNode } from "react";
import { CheckIcon } from "./icons";

/** 고르기 모드에서 타일 왼쪽 위에 얹는 동그란 체크 표시 */
export function SelectMark({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute top-2 left-2 z-10 grid size-7 place-items-center rounded-full shadow-1 transition-colors duration-(--dur-fast) ${
        checked ? "bg-ink text-bg" : "bg-surface/85 text-transparent shadow-[0_0_0_1.5px_var(--line-strong)]"
      }`}
    >
      <CheckIcon size={16} />
    </span>
  );
}

/**
 * 여러 개 골랐을 때 화면 아래(탭 바 위)에 뜨는 막대: "N개 선택" + 모두 선택 + 동작 버튼들.
 */
export function SelectionBar({ count, total, onAll, children }: { count: number; total: number; onAll: () => void; children: ReactNode }) {
  const all = count === total && total > 0;
  return (
    <div className="fixed inset-x-0 bottom-[calc(var(--bottom-inset)+12px)] z-40 px-4 md:bottom-6 md:pl-[calc(var(--nav-w)+var(--safe-left)+16px)]">
      <div role="toolbar" aria-label="고른 항목" className="mx-auto flex max-w-xl items-center gap-2 rounded-full bg-surface py-2 pr-2 pl-4 shadow-2">
        <span className="min-w-0 flex-1 truncate text-subhead font-semibold tabular" aria-live="polite">
          {count}개 선택
        </span>
        <button type="button" onClick={onAll} className="pressable h-11 shrink-0 rounded-full px-3 text-subhead font-medium text-ink-2 hover:bg-surface-2">
          {all ? "선택 해제" : "모두 선택"}
        </button>
        {children}
      </div>
    </div>
  );
}
