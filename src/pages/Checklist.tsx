import { useMemo, useState, type FormEvent } from "react";
import type { Checklist as ChecklistT } from "../../shared/types";
import { CheckIcon, ChecklistIcon, PencilIcon, PlusIcon, RefreshIcon, TrashIcon } from "../components/icons";
import { Button, Chip, ChipRow, Empty, IconButton, Input, Notice, Page, Skeleton, confirmDialog, promptDialog, toast } from "../components/ui";
import { api } from "../lib/api";
import { mutateQuery, useQuery } from "../lib/query";
import { useStoredFlag } from "../lib/hooks";

const PATH = "/checklists";
const SELECTED_KEY = "clothe:checklist";

/**
 * 체크리스트: 데이트 전처럼 나가기 전에 확인할 것들.
 * 체크는 눌러서 바로 바뀌고(서버 저장), "다시 시작"으로 다음 번을 위해 전부 해제한다.
 */
export default function Checklist() {
  const { data, loading, error, reload } = useQuery<ChecklistT[]>(PATH);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SELECTED_KEY);
    } catch {
      return null;
    }
  });
  const [editing, setEditing] = useStoredFlag("clothe:checklist-editing", false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const lists = data ?? [];
  const list = lists.find((l) => l.id === selectedId) ?? lists[0] ?? null;
  const done = list ? list.items.filter((i) => i.checked).length : 0;
  const total = list?.items.length ?? 0;
  const pct = total ? Math.round((done / total) * 100) : 0;

  const select = (id: string) => {
    setSelectedId(id);
    try {
      localStorage.setItem(SELECTED_KEY, id);
    } catch {
      /* 저장 못 해도 괜찮다 */
    }
  };

  const replaceList = (next: ChecklistT) => mutateQuery<ChecklistT[]>(PATH, (cur) => cur?.map((l) => (l.id === next.id ? next : l)));

  const toggle = async (itemId: string, checked: boolean) => {
    if (!list) return;
    // 바로 바뀌게 (실패하면 되돌림)
    const before = list;
    replaceList({ ...list, items: list.items.map((i) => (i.id === itemId ? { ...i, checked } : i)) });
    try {
      replaceList(await api<ChecklistT>(`${PATH}/items/${itemId}`, { method: "PATCH", json: { checked } }));
    } catch (e) {
      replaceList(before);
      toast.error((e as Error).message);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!list || !text) return;
    setBusy(true);
    try {
      replaceList(await api<ChecklistT>(`${PATH}/${list.id}/items`, { method: "POST", json: { text } }));
      setDraft("");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removeItem = async (itemId: string) => {
    if (!list) return;
    try {
      replaceList(await api<ChecklistT>(`${PATH}/items/${itemId}`, { method: "DELETE" }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const renameItem = async (itemId: string, current: string) => {
    const text = await promptDialog({ title: "항목 고치기", defaultValue: current, confirmLabel: "저장" });
    if (!text || text === current) return;
    try {
      replaceList(await api<ChecklistT>(`${PATH}/items/${itemId}`, { method: "PATCH", json: { text } }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const reset = async () => {
    if (!list || !done) return;
    if (!(await confirmDialog({ title: "체크를 모두 풀까요?", message: "다음 번에 처음부터 다시 확인할 수 있게 전부 해제해요.", confirmLabel: "다시 시작" }))) return;
    try {
      replaceList(await api<ChecklistT>(`${PATH}/${list.id}/reset`, { method: "POST" }));
      toast("체크를 모두 풀었어요");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const createList = async () => {
    const title = await promptDialog({ title: "새 체크리스트", label: "이름", placeholder: "예: 출근 전, 운동 가기 전", confirmLabel: "만들기" });
    if (!title) return;
    try {
      const created = await api<ChecklistT>(PATH, { method: "POST", json: { title } });
      mutateQuery<ChecklistT[]>(PATH, (cur) => [...(cur ?? []), created]);
      select(created.id);
      setEditing(true);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const renameList = async () => {
    if (!list) return;
    const title = await promptDialog({ title: "체크리스트 이름", defaultValue: list.title, confirmLabel: "저장" });
    if (!title || title === list.title) return;
    try {
      replaceList(await api<ChecklistT>(`${PATH}/${list.id}`, { method: "PATCH", json: { title } }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const deleteList = async () => {
    if (!list) return;
    if (!(await confirmDialog({ title: `"${list.title}" 체크리스트를 지울까요?`, message: "항목도 모두 사라져요.", confirmLabel: "삭제", destructive: true }))) return;
    try {
      await api(`${PATH}/${list.id}`, { method: "DELETE" });
      mutateQuery<ChecklistT[]>(PATH, (cur) => cur?.filter((l) => l.id !== list.id));
      setSelectedId(null);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const status = useMemo(() => {
    if (!total) return "항목을 추가해 보세요";
    if (done === total) return "준비 끝! 잘 다녀와요";
    return `${total - done}개 남았어요`;
  }, [done, total]);

  return (
    <Page
      title="체크리스트"
      eyebrow={list ? `${list.title} · ${done}/${total}` : undefined}
      subtitle="나가기 전에 하나씩 눌러서 확인해요."
      right={
        list ? (
          <IconButton label={editing ? "편집 끝내기" : "편집"} onClick={() => setEditing(!editing)} variant={editing ? "primary" : "filled"}>
            {editing ? <CheckIcon size={20} /> : <PencilIcon size={19} />}
          </IconButton>
        ) : undefined
      }
    >
      {loading ? (
        <div className="space-y-3" role="status" aria-label="불러오는 중">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-14 rounded-lg" />
          ))}
        </div>
      ) : error && !data ? (
        <Notice
          title="체크리스트를 불러오지 못했어요"
          action={
            <Button size="sm" onClick={reload}>
              다시 시도
            </Button>
          }
        >
          {error}
        </Notice>
      ) : !list ? (
        <Empty
          icon={<ChecklistIcon size={26} />}
          title="체크리스트가 없어요"
          action={
            <Button variant="primary" icon={<PlusIcon size={18} />} onClick={createList}>
              새 체크리스트
            </Button>
          }
        >
          데이트 전, 출근 전처럼 나가기 전에 확인할 것들을 적어 두세요.
        </Empty>
      ) : (
        <>
          <ChipRow label="체크리스트 고르기" className="mb-5">
            {lists.map((l) => {
              const d = l.items.filter((i) => i.checked).length;
              return (
                <Chip key={l.id} active={l.id === list.id} onClick={() => select(l.id)}>
                  {l.title}
                  <span className="opacity-60 tabular">
                    {d}/{l.items.length}
                  </span>
                </Chip>
              );
            })}
            <Chip onClick={createList}>
              <PlusIcon size={15} /> 새로 만들기
            </Chip>
          </ChipRow>

          {/* 진행 상황 */}
          <div className="mb-5">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <p className={`text-headline ${done === total && total ? "" : "text-ink-2"}`} role="status" aria-live="polite">
                {status}
              </p>
              <span className="text-footnote text-muted tabular">{pct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <div className="h-full rounded-full bg-ink transition-[width] duration-(--dur-base)" style={{ width: `${pct}%` }} />
            </div>
          </div>

          {list.items.length === 0 ? (
            <p className="mb-4 text-subhead text-muted">아래에 확인할 것을 적어 넣으세요.</p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
              {list.items.map((item) => (
                <li key={item.id} className="flex items-center">
                  <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 px-4 py-3">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={item.checked}
                      onChange={(e) => void toggle(item.id, e.target.checked)}
                    />
                    <span
                      aria-hidden="true"
                      className={`grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors duration-(--dur-fast) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--focus) ${
                        item.checked ? "border-ink bg-ink text-bg" : "border-line-strong"
                      }`}
                    >
                      {item.checked && <CheckIcon size={15} strokeWidth={2.6} />}
                    </span>
                    <span className={`min-w-0 text-body break-keep ${item.checked ? "text-muted line-through" : ""}`}>{item.text}</span>
                  </label>
                  {editing && (
                    <div className="flex shrink-0 gap-1 pr-2">
                      <IconButton label={`"${item.text}" 고치기`} onClick={() => void renameItem(item.id, item.text)}>
                        <PencilIcon size={16} />
                      </IconButton>
                      <IconButton label={`"${item.text}" 지우기`} onClick={() => void removeItem(item.id)}>
                        <TrashIcon size={16} />
                      </IconButton>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={add} className="mt-4 flex gap-2">
            <Input
              className="min-w-0 flex-1"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="항목 추가 (예: 꽃 사기)"
              aria-label="새 항목"
              maxLength={120}
              enterKeyHint="done"
            />
            <Button type="submit" variant="primary" disabled={!draft.trim() || busy} icon={<PlusIcon size={18} />}>
              추가
            </Button>
          </form>

          <div className="mt-6 flex flex-wrap gap-2">
            <Button icon={<RefreshIcon size={17} />} onClick={reset} disabled={!done}>
              다시 시작 (체크 모두 풀기)
            </Button>
            {editing && (
              <>
                <Button icon={<PencilIcon size={17} />} onClick={renameList}>
                  이름 바꾸기
                </Button>
                <Button variant="danger" icon={<TrashIcon size={17} />} onClick={deleteList}>
                  이 체크리스트 지우기
                </Button>
              </>
            )}
          </div>
        </>
      )}
    </Page>
  );
}
