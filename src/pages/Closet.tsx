import { useDeferredValue, useMemo, useState } from "react";
import { Outlet, useLocation } from "react-router";
import type { Category, Item } from "../../shared/types";
import { ChevronDownIcon, HangerIcon, ImageIcon, PlusIcon } from "../components/icons";
import { CategoryFilter, ItemCard, PhotoInput, countByCategory } from "../components/items";
import { Button, ButtonLink, Chip, ChipRow, Empty, Notice, Page, SearchInput, SkeletonGrid, Spinner, buttonClass, toast } from "../components/ui";
import { registerItemPhotos } from "../lib/bulkItems";
import { useAiConfigured } from "../lib/status";
import { useIsWide } from "../lib/hooks";
import { cpw, useItems } from "../lib/items";
import { AppLink } from "../lib/router";
import { iconButtonClass } from "../components/Button";

type Sort = "new" | "most" | "least" | "cpw";
const SORTS: [Sort, string][] = [
  ["new", "최근 등록순"],
  ["most", "많이 입은 순"],
  ["least", "안 입은 순 (장롱템)"],
  ["cpw", "회당 가격 높은 순"],
];

const GRID = "grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-[repeat(auto-fill,minmax(156px,1fr))] md:gap-x-4 md:gap-y-8";

function sortItems(list: Item[], sort: Sort): Item[] {
  if (sort === "most") return [...list].sort((a, b) => b.wear_count - a.wear_count);
  if (sort === "least") return [...list].sort((a, b) => a.wear_count - b.wear_count || (a.last_worn_date ?? "").localeCompare(b.last_worn_date ?? ""));
  if (sort === "cpw") return [...list].sort((a, b) => (cpw(b) ?? -1) - (cpw(a) ?? -1));
  return list;
}

/**
 * 옷장. 분할 보기의 본보기 화면:
 * - 모바일: 목록 ↔ 상세가 화면 전체로 바뀐다.
 * - 태블릿·데스크톱: 왼쪽 목록은 그대로 두고 오른쪽 패널에 상세(자식 경로)가 열린다.
 */
export default function Closet() {
  const { items, loading, error, reload } = useItems();
  const { pathname } = useLocation();
  const wide = useIsWide();
  const [cat, setCatRaw] = useState<Category | "all">("all");
  const [sub, setSub] = useState<string | null>(null);
  const [laundryOnly, setLaundryOnly] = useState(false);
  const setCat = (c: Category | "all") => {
    setCatRaw(c);
    setSub(null);
  };
  const [sort, setSort] = useState<Sort>("new");
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query).trim().toLowerCase();

  const detailOpen = pathname.replace(/\/+$/, "") !== "/closet";
  const selectedId = detailOpen ? pathname.split("/")[2] : null;

  const counts = useMemo(() => countByCategory(items), [items]);
  // 고른 카테고리 안에서 실제로 가진 세부 종류 (예: 액세서리 → 벨트 2, 시계 1)
  const subCounts = useMemo(() => {
    if (cat === "all") return [];
    const m = new Map<string, number>();
    for (const i of items) if (i.category === cat && i.sub_category) m.set(i.sub_category, (m.get(i.sub_category) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [items, cat]);
  const shown = useMemo(() => {
    const list = items.filter(
      (i) =>
        (cat === "all" || i.category === cat) &&
        (!sub || i.sub_category === sub) &&
        (!laundryOnly || i.laundry) &&
        (!q || [i.name, i.brand, i.sub_category, ...i.colors, ...i.style_tags].some((t) => t?.toLowerCase().includes(q))),
    );
    return sortItems(list, sort);
  }, [items, cat, sub, laundryOnly, sort, q]);
  const laundryCount = useMemo(() => items.filter((i) => i.laundry).length, [items]);

  const filtering = cat !== "all" || q !== "" || sub !== null || laundryOnly;

  // 사진 여러 장 한 번에 등록
  const aiOn = useAiConfigured() === true;
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const [bulkErr, setBulkErr] = useState<string | null>(null);
  const addMany = async (files: File[]) => {
    setBulkErr(null);
    setBulk({ done: 0, total: files.length });
    const r = await registerItemPhotos(files, aiOn, (done) => setBulk({ done, total: files.length }));
    setBulk(null);
    if (r.failures.length) {
      const reasons = [...new Set(r.failures)].join(" / ");
      setBulkErr(r.saved.length ? `${files.length}장 중 ${r.failures.length}장을 등록하지 못했어요. ${reasons}` : reasons);
    }
    const parts: string[] = [];
    if (r.saved.length) parts.push(`옷 ${r.saved.length}벌을 등록했어요`);
    if (r.skipped) parts.push(`이미 있는 사진 ${r.skipped}장은 건너뛰었어요`);
    if (parts.length) toast(`${parts.join(". ")}.${r.saved.length ? (aiOn ? " AI가 이름·카테고리·색을 뒤에서 하나씩 채워요." : " 눌러서 이름과 카테고리를 입력해 주세요.") : ""}`);
  };
  const bulkLabel = bulk ? `올리는 중 ${bulk.done}/${bulk.total}` : null;
  const bulkButton = (variant: "header" | "empty") => (
    <PhotoInput
      onPickMany={addMany}
      disabled={!!bulk}
      className={variant === "header" ? buttonClass({ variant: "secondary", size: "sm" }) : buttonClass({ variant: "secondary" })}
    >
      {bulk ? <Spinner size={16} /> : <ImageIcon size={18} />} {bulkLabel ?? (variant === "header" ? "여러 장 등록" : "사진 여러 장 한 번에 등록")}
    </PhotoInput>
  );

  return (
    <div className="md:flex">
      <div className={`min-w-0 flex-1 ${detailOpen ? "hidden md:block" : ""}`}>
        <Page
          title="옷장"
          eyebrow={items.length > 0 ? `${items.length}벌` : undefined}
          width="wide"
          right={
            <div className="flex items-center gap-2">
              {bulkButton("header")}
              <AppLink to="/closet/new" preventScrollReset={wide} aria-label="옷 등록" title="옷 등록" className={iconButtonClass("primary")}>
                <PlusIcon size={20} />
              </AppLink>
            </div>
          }
        >
          {bulkErr && (
            <Notice className="mb-4" title="일부 사진을 등록하지 못했어요">
              {bulkErr}
            </Notice>
          )}
          {loading ? (
            <SkeletonGrid className={`${GRID} mt-2`} count={10} />
          ) : error && items.length === 0 ? (
            <Notice
              title="옷장을 불러오지 못했어요"
              action={
                <Button size="sm" onClick={reload}>
                  다시 시도
                </Button>
              }
            >
              {error}
            </Notice>
          ) : items.length === 0 ? (
            <Empty
              icon={<HangerIcon size={26} />}
              title="옷장이 비어 있어요"
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <ButtonLink to="/closet/new" variant="primary" icon={<PlusIcon size={18} />}>
                    첫 옷 등록하기
                  </ButtonLink>
                  {bulkButton("empty")}
                </div>
              }
            >
              사진을 올리거나 쇼핑몰 링크를 붙여 넣으면 정보를 채워 드려요. 찍어 둔 옷 사진이 많으면 여러 장을 한 번에 골라도 돼요.
            </Empty>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <SearchInput className="min-w-0 flex-1 md:max-w-xs" placeholder="이름, 브랜드, 색으로 찾기" aria-label="옷 찾기" value={query} onChange={(e) => setQuery(e.target.value)} />
                <label className="relative ml-auto flex h-11 shrink-0 items-center gap-1 rounded-full bg-surface-2 pr-3 pl-4 text-subhead font-medium text-ink-2 hover:bg-surface-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--focus)">
                  <span>{SORTS.find(([k]) => k === sort)?.[1].replace(/ \(.*\)/, "")}</span>
                  <ChevronDownIcon size={15} />
                  <select aria-label="정렬" className="absolute inset-0 cursor-pointer opacity-0" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                    {SORTS.map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="mt-3 mb-5">
                <CategoryFilter value={cat} onChange={setCat} counts={counts} />
                {(laundryCount > 0 || laundryOnly) && (
                  <ChipRow label="세탁">
                    <Chip active={laundryOnly} onClick={() => setLaundryOnly(!laundryOnly)}>
                      세탁 중 <span className="opacity-60 tabular">{laundryCount}</span>
                    </Chip>
                  </ChipRow>
                )}
                {subCounts.length > 1 && (
                  <ChipRow label="세부 종류">
                    <Chip active={sub === null} onClick={() => setSub(null)}>
                      모두
                    </Chip>
                    {subCounts.map(([name, n]) => (
                      <Chip key={name} active={sub === name} onClick={() => setSub(sub === name ? null : name)}>
                        {name}
                        <span className="opacity-60 tabular">{n}</span>
                      </Chip>
                    ))}
                  </ChipRow>
                )}
              </div>
              {shown.length === 0 ? (
                <Empty
                  title="조건에 맞는 옷이 없어요"
                  action={
                    filtering && (
                      <Button
                        onClick={() => {
                          setCat("all");
                          setQuery("");
                          setLaundryOnly(false);
                        }}
                      >
                        필터 지우기
                      </Button>
                    )
                  }
                >
                  검색어나 카테고리를 바꿔 보세요.
                </Empty>
              ) : (
                <div className={GRID}>
                  {shown.map((i) => (
                    <ItemCard key={i.id} item={i} to={`/closet/${i.id}`} selected={i.id === selectedId} preventScrollReset={wide} />
                  ))}
                </div>
              )}
            </>
          )}
        </Page>
      </div>
      {detailOpen && (
        <aside
          aria-label="옷 정보"
          className="thin-scrollbar min-w-0 md:sticky md:top-0 md:h-dvh md:w-[clamp(340px,40vw,460px)] md:shrink-0 md:overflow-y-auto md:overscroll-contain md:bg-bg md:shadow-[-0.5px_0_0_0_var(--line-strong)] md:[--gutter:24px]"
        >
          <Outlet />
        </aside>
      )}
    </div>
  );
}
