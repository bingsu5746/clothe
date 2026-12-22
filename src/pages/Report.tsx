import { useMemo } from "react";
import { CATEGORY_LABEL, SEASON_LABEL, type OutfitLog } from "../../shared/types";
import { ChartIcon } from "../components/icons";
import { ItemImage } from "../components/items";
import { Empty, Notice, Page, Section, Skeleton, Stat } from "../components/ui";
import { won } from "../lib/api";
import { useIsWide } from "../lib/hooks";
import { useItems } from "../lib/items";
import { useQuery } from "../lib/query";
import { buildReport } from "../lib/report";
import { AppLink } from "../lib/router";
import { MORE_PATH } from "../nav";

function lastYearRange(): string {
  const to = new Date();
  const from = new Date(to.getTime() - 364 * 86_400_000);
  const f = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `from=${f(from)}&to=${f(to)}`;
}

function Bars({ rows }: { rows: { label: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[5.5rem_minmax(0,1fr)_2rem] items-center gap-3 text-subhead">
          <span className="truncate text-ink-2">{r.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
            <span className="block h-full rounded-full bg-ink" style={{ width: `${(r.count / max) * 100}%` }} />
          </span>
          <span className="text-right tabular text-muted">{r.count}</span>
        </li>
      ))}
    </ul>
  );
}

/** 옷장 리포트: 옷·착용 기록으로 화면에서 계산 (AI·서버 계산 없음) */
export default function Report() {
  const wide = useIsWide();
  const { items, loading, error } = useItems();
  const logs = useQuery<OutfitLog[]>(`/logs?${lastYearRange()}`);
  const r = useMemo(() => buildReport(items, logs.data ?? []), [items, logs.data]);

  return (
    <Page title="옷장 리포트" back={wide ? undefined : MORE_PATH} large subtitle="많이 입는 옷, 잠자는 옷, 쓴 돈을 한눈에.">
      {loading ? (
        <div className="space-y-4" role="status" aria-label="불러오는 중">
          <Skeleton className="h-20 rounded-lg" />
          <Skeleton className="h-40 rounded-lg" />
        </div>
      ) : error && !items.length ? (
        <Notice title="옷장을 불러오지 못했어요">{error}</Notice>
      ) : r.total === 0 ? (
        <Empty icon={<ChartIcon size={26} />} title="아직 옷이 없어요">
          옷을 등록하고 입은 날을 기록하면 리포트가 채워져요.
        </Empty>
      ) : (
        <div className="space-y-10">
          <div className="grid grid-cols-2 divide-line rounded-lg bg-surface py-3.5 shadow-[0_0_0_1px_var(--line)] md:grid-cols-4 md:divide-x">
            <Stat className="px-4 py-1.5" label="옷" value={`${r.total}벌`} />
            <Stat className="px-4 py-1.5" label={`산 돈 (${r.pricedCount}벌)`} value={r.pricedCount ? won(r.spent) : "–"} />
            <Stat className="px-4 py-1.5" label="평균 1회당" value={r.avgCpw != null ? won(r.avgCpw) : "–"} />
            <Stat className="px-4 py-1.5" label="이번 달 기록" value={`${r.wornThisMonth}번`} />
          </div>

          <div className="grid gap-10 md:grid-cols-2">
            <Section title="카테고리">
              <Bars rows={r.byCategory.map((x) => ({ label: CATEGORY_LABEL[x.category], count: x.count }))} />
            </Section>
            <Section title="많은 색" description="옷마다 첫 번째 색 기준">
              {r.byColor.length ? <Bars rows={r.byColor.map((x) => ({ label: x.color, count: x.count }))} /> : <p className="text-subhead text-muted">색 정보가 있는 옷이 없어요.</p>}
            </Section>
            <Section title="계절" description="한 옷이 여러 계절에 들어갈 수 있어요">
              <Bars rows={r.bySeason.map((x) => ({ label: SEASON_LABEL[x.season], count: x.count }))} />
            </Section>
            <Section title="가장 많이 입은 옷">
              {r.mostWorn.length ? (
                <ol className="space-y-2">
                  {r.mostWorn.map((i, n) => (
                    <li key={i.id}>
                      <AppLink to={`/closet/${i.id}`} className="flex items-center gap-3 rounded-md p-1 hover:bg-surface-2">
                        <span className="w-4 text-center text-footnote text-muted tabular">{n + 1}</span>
                        <ItemImage item={i} showName={false} className="w-11 shrink-0 rounded-sm" />
                        <span className="min-w-0 flex-1 truncate text-subhead">{i.name}</span>
                        <span className="text-footnote text-muted tabular">{i.wear_count}회</span>
                      </AppLink>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-subhead text-muted">아직 착용 기록이 없어요. 오늘 화면의 "오늘 입을래요"로 기록해 보세요.</p>
              )}
            </Section>
          </div>

          <Section title="정리 후보" description="오래 안 입은 옷이에요. 다시 입어 보거나, 정리를 고민해 보세요.">
            {r.declutter.length ? (
              <ul className="grid gap-3 sm:grid-cols-2">
                {r.declutter.map(({ item, reason }) => (
                  <li key={item.id}>
                    <AppLink to={`/closet/${item.id}`} className="flex items-center gap-3 rounded-lg bg-surface p-3 shadow-[0_0_0_1px_var(--line)] hover:bg-surface-2">
                      <ItemImage item={item} showName={false} className="w-12 shrink-0 rounded-sm" />
                      <span className="min-w-0">
                        <span className="block truncate text-subhead font-medium">{item.name}</span>
                        <span className="block text-footnote text-muted break-keep">{reason}</span>
                      </span>
                    </AppLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-subhead text-muted">오래 잠자는 옷이 없어요. 옷장을 알차게 쓰고 있어요.</p>
            )}
          </Section>
        </div>
      )}
    </Page>
  );
}
