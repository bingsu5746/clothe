import { useState } from "react";
import { CATEGORY_LABEL, type ShoppingAdvice as Advice, type ShoppingPick, type WishlistItemV2 } from "../../../shared/types";
import { ExternalIcon, HeartIcon, RefreshIcon, SparkIcon } from "../../components/icons";
import { ItemImage } from "../../components/items";
import { Badge, Button, Notice, Skeleton, toast } from "../../components/ui";
import { api } from "../../lib/api";
import { useItems } from "../../lib/items";
import { mutateQuery } from "../../lib/query";
import { useAiConfigured } from "../../lib/status";
import { FEATURES } from "../../features";

const PRIORITY_LABEL: Record<ShoppingPick["priority"], string> = { 1: "먼저 사면 좋아요", 2: "추천", 3: "여유 있을 때" };

/**
 * AI 쇼핑 추천: 지금 옷장(+ 퍼스널 컬러·체형)에 더하면 코디가 가장 많이 늘어나는 옷.
 * 결과는 서버에 저장돼서(옷장·프로필이 바뀌기 전까지) 다시 열어도 AI를 또 부르지 않는다.
 */
export function ShoppingAdvice({ wishes }: { wishes: WishlistItemV2[] }) {
  const ai = useAiConfigured();
  const { byId } = useItems();
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());

  const load = async (refresh = false) => {
    setBusy(true);
    setErr(null);
    try {
      setAdvice(await api<Advice>("/stylist/shopping-advice", { method: "POST", json: { refresh } }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const inWishlist = (name: string) => added.has(name) || wishes.some((w) => w.status === "wanted" && w.name === name);

  const addToWishlist = async (p: ShoppingPick) => {
    try {
      const w = await api<WishlistItemV2>("/wishlist", { method: "POST", json: { name: p.name, category: p.category, colors: p.colors, description: p.reason } });
      mutateQuery<WishlistItemV2[]>("/wishlist", (cur) => (cur ? [w, ...cur] : cur));
      setAdded((s) => new Set(s).add(p.name));
      toast("위시리스트에 담았어요");
      // 구매 링크는 뒤에서 채운다 (네이버 키가 있으면 상품, 없으면 쇼핑몰 검색 링크)
      void api<{ recommended_links: WishlistItemV2["recommended_links"] }>(`/wishlist/${w.id}/links`, { method: "POST", json: { query: p.search_query } })
        .then((r) => mutateQuery<WishlistItemV2[]>("/wishlist", (cur) => cur?.map((x) => (x.id === w.id ? { ...x, recommended_links: r.recommended_links } : x))))
        .catch(() => undefined);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (ai === false) return null;

  return (
    <section aria-labelledby="shopping-advice-title" className="mb-8 rounded-lg border border-line bg-surface p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="shopping-advice-title" className="text-title-3">다음에 살 옷 추천</h2>
          <p className="mt-1 text-subhead text-muted break-keep">지금 옷장에 더하면 코디가 가장 많이 늘어나는 옷을 AI가 골라 줘요.</p>
        </div>
        {advice && (
          <Button size="sm" variant="ghost" icon={<RefreshIcon size={16} />} onClick={() => void load(true)} disabled={busy}>
            다시
          </Button>
        )}
      </div>

      {!advice && !busy && (
        <Button className="mt-4" variant="primary" icon={<SparkIcon size={18} />} onClick={() => void load(false)}>
          추천받기
        </Button>
      )}
      {busy && (
        <div className="mt-4 space-y-3" role="status" aria-label="AI가 옷장을 보고 있어요">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-20 rounded-md" />
          <Skeleton className="h-20 rounded-md" />
        </div>
      )}
      {err && (
        <Notice className="mt-4" title="추천을 받지 못했어요">
          {err}
        </Notice>
      )}

      {advice && !busy && (
        <div className="mt-4">
          {advice.summary && <p className="mb-4 text-body break-keep">{advice.summary}</p>}
          {!advice.profile_used && FEATURES.profile && <p className="mb-4 text-footnote text-muted">프로필에서 퍼스널 컬러·체형을 진단하면 색과 핏까지 맞춰 추천해요.</p>}
          <ul className="space-y-3">
            {advice.picks.map((p) => (
              <li key={p.name} className="rounded-md border border-line p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{CATEGORY_LABEL[p.category]}</Badge>
                  {p.priority === 1 && <Badge tone="solid">{PRIORITY_LABEL[1]}</Badge>}
                  {p.new_outfits > 0 && <span className="text-footnote text-muted tabular">새 코디 약 {p.new_outfits}개</span>}
                </div>
                <h3 className="mt-2 text-headline break-keep">{p.name}</h3>
                {p.colors.length > 0 && <p className="text-footnote text-muted">{p.colors.join(" · ")}</p>}
                <p className="mt-1.5 text-subhead text-ink-2 break-keep">{p.reason}</p>
                {p.pairs_with_item_ids.length > 0 && (
                  <div className="mt-3">
                    <div className="mb-1.5 text-footnote text-muted">같이 입기 좋은 내 옷</div>
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {p.pairs_with_item_ids.map((id) => {
                        const it = byId.get(id);
                        return it ? <ItemImage key={id} item={it} className="w-14 shrink-0" /> : null;
                      })}
                    </div>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {inWishlist(p.name) ? (
                    <Button size="sm" disabled icon={<HeartIcon size={15} />}>
                      위시리스트에 있어요
                    </Button>
                  ) : (
                    <Button size="sm" variant="primary" icon={<HeartIcon size={15} />} onClick={() => void addToWishlist(p)}>
                      위시리스트에 담기
                    </Button>
                  )}
                  {p.links.slice(0, 3).map((l) => (
                    <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-full bg-surface-2 px-3 text-footnote font-medium text-ink-2 hover:bg-surface-3">
                      {l.mall ?? "검색"} <ExternalIcon size={13} />
                    </a>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
