import { useState } from "react";
import type { Weather } from "../../../shared/types";
import { FORECAST_MAX_DAYS } from "../../../shared/weather";
import { CloseIcon, PinIcon, SearchIcon } from "../../components/icons";
import { Button, Chip, ChipRow, Field, IconButton, Input, Notice } from "../../components/ui";
import type { SavedLocation } from "../../lib/location";
import { searchPlace, type GeoResult } from "../../lib/weather";

export interface Plan {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  place: SavedLocation;
}

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

/** 브라우저 기준(사용자 기기 시간대) 오늘 + n일 → YYYY-MM-DD */
export function dayFromToday(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "12월 27일(토) 저녁 7시" */
export function planLabel(p: Plan): string {
  const [y, m, d] = p.date.split("-").map(Number);
  const wd = WEEKDAY[new Date(y, m - 1, d).getDay()];
  const [hh, mm] = p.time.split(":").map(Number);
  const part = hh < 6 ? "새벽" : hh < 12 ? "오전" : hh < 18 ? "오후" : "저녁";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${m}월 ${d}일(${wd}) ${part} ${h12}시${mm ? ` ${mm}분` : ""}`;
}

/** 추천 키워드에 덧붙이는 약속 설명 */
export function planKeyword(p: Plan): string {
  return `약속: ${planLabel(p)}, ${p.place.name}`;
}

/**
 * 약속 시간 정하기: 날짜(오늘~16일 뒤)·시각·장소 → 그 시각 날씨로 코디를 추천받는다.
 */
export function PlanPanel({
  plan,
  onChange,
  defaultPlace,
  weather,
  weatherErr,
}: {
  plan: Plan | null;
  onChange: (p: Plan | null) => void;
  defaultPlace: SavedLocation;
  weather: Weather | null;
  weatherErr: string | null;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<GeoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [placeOpen, setPlaceOpen] = useState(false);

  if (!plan) {
    return (
      <Button
        size="sm"
        variant="ghost"
        className="h-auto min-h-11 py-2 text-left whitespace-normal"
        icon={<PinIcon size={16} />}
        onClick={() => onChange({ date: dayFromToday(0), time: "19:00", place: defaultPlace })}
      >
        약속 시간 정하기
      </Button>
    );
  }

  const set = (patch: Partial<Plan>) => onChange({ ...plan, ...patch });
  const quick: [string, string][] = [
    [dayFromToday(0), "오늘"],
    [dayFromToday(1), "내일"],
    [dayFromToday(2), "모레"],
  ];

  const search = async () => {
    if (!q.trim()) return;
    setSearching(true);
    setSearchErr(null);
    try {
      const r = await searchPlace(q.trim());
      setResults(r);
      if (!r.length) setSearchErr("찾는 장소가 없어요. 동네나 역 이름으로 검색해 보세요.");
    } catch (e) {
      setSearchErr((e as Error).message);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="rounded-lg bg-surface p-4 shadow-[0_0_0_1px_var(--line)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-headline">약속</h3>
        <IconButton label="약속 지우기" onClick={() => onChange(null)}>
          <CloseIcon size={18} />
        </IconButton>
      </div>
      <ChipRow label="약속 날짜" className="mb-3">
        {quick.map(([d, label]) => (
          <Chip key={d} active={plan.date === d} onClick={() => set({ date: d })}>
            {label}
          </Chip>
        ))}
      </ChipRow>
      <div className="grid grid-cols-2 gap-3">
        <Field label="날짜">
          <Input type="date" value={plan.date} min={dayFromToday(0)} max={dayFromToday(FORECAST_MAX_DAYS - 1)} onChange={(e) => e.target.value && set({ date: e.target.value })} />
        </Field>
        <Field label="시간">
          <Input type="time" value={plan.time} step={1800} onChange={(e) => e.target.value && set({ time: e.target.value })} />
        </Field>
      </div>

      <div className="mt-3">
        {!placeOpen ? (
          <button type="button" className="flex min-h-11 w-full items-center gap-2 rounded-md text-left text-subhead" onClick={() => setPlaceOpen(true)}>
            <PinIcon size={16} className="text-muted" />
            <span className="min-w-0 flex-1 truncate">{plan.place.name}</span>
            <span className="text-footnote text-muted">장소 바꾸기</span>
          </button>
        ) : (
          <div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void search();
              }}
            >
              <Input className="min-w-0 flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="동네·역 이름 (예: 성수동)" aria-label="약속 장소 검색" enterKeyHint="search" />
              <Button type="submit" loading={searching} icon={<SearchIcon size={16} />}>
                찾기
              </Button>
            </form>
            {searchErr && <p className="mt-2 text-footnote text-muted">{searchErr}</p>}
            {results.length > 0 && (
              <ul className="mt-2 divide-y divide-line rounded-md border border-line">
                {results.map((r) => (
                  <li key={`${r.latitude},${r.longitude}`}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-subhead hover:bg-surface-2"
                      onClick={() => {
                        set({ place: { lat: r.latitude, lon: r.longitude, name: r.name } });
                        setPlaceOpen(false);
                        setResults([]);
                        setQ("");
                      }}
                    >
                      <span className="font-medium">{r.name}</span>
                      <span className="truncate text-footnote text-muted">{[r.admin1, r.country].filter(Boolean).join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 border-t border-line pt-3 text-subhead" role="status" aria-live="polite">
        {weatherErr ? (
          <Notice>{weatherErr} 날씨 없이 추천할게요.</Notice>
        ) : weather ? (
          <span>
            {planLabel(plan)} · {weather.temp_now != null ? `${Math.round(weather.temp_now)}°` : `${Math.round(weather.temp_min)}~${Math.round(weather.temp_max)}°`} · {weather.description}
            {weather.precip_probability != null && ` · 비 올 확률 ${weather.precip_probability}%`}
          </span>
        ) : (
          <span className="text-muted">약속 시간 날씨를 불러오는 중…</span>
        )}
      </div>
    </div>
  );
}
