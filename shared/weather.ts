import type { Weather } from "./types";

// WMO weather interpretation codes (Open-Meteo 문서 기준)
const WMO: Record<number, string> = {
  0: "맑음",
  1: "대체로 맑음",
  2: "구름 조금",
  3: "흐림",
  45: "안개",
  48: "안개",
  51: "약한 이슬비",
  53: "이슬비",
  55: "강한 이슬비",
  56: "어는 이슬비",
  57: "어는 이슬비",
  61: "약한 비",
  63: "비",
  65: "강한 비",
  66: "어는 비",
  67: "어는 비",
  71: "약한 눈",
  73: "눈",
  75: "많은 눈",
  77: "싸락눈",
  80: "소나기",
  81: "소나기",
  82: "강한 소나기",
  85: "눈 소나기",
  86: "강한 눈 소나기",
  95: "뇌우",
  96: "우박 동반 뇌우",
  99: "우박 동반 뇌우",
};

export function describeWeatherCode(code: number | null | undefined): string {
  if (code == null) return "알 수 없음";
  return WMO[code] ?? "알 수 없음";
}

export interface OpenMeteoForecast {
  current?: { temperature_2m?: number };
  daily?: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max?: (number | null)[];
    weather_code?: (number | null)[];
  };
}

export function parseForecast(data: OpenMeteoForecast, locationName: string | null): Weather {
  const d = data.daily;
  if (!d || !d.time?.length) throw new Error("날씨 데이터가 비어 있어요");
  const temp_max = d.temperature_2m_max[0];
  const temp_min = d.temperature_2m_min[0];
  const code = d.weather_code?.[0] ?? null;
  return {
    date: d.time[0],
    location_name: locationName,
    temp_min,
    temp_max,
    temp_now: data.current?.temperature_2m ?? null,
    diurnal_range: Math.round((temp_max - temp_min) * 10) / 10,
    precip_probability: d.precipitation_probability_max?.[0] ?? null,
    weather_code: code,
    description: describeWeatherCode(code),
  };
}

export function forecastUrl(lat: number, lon: number): string {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code");
  url.searchParams.set("current", "temperature_2m");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", "1");
  return url.toString();
}

/** 클라이언트가 보낸 날씨 값 검증 */
export function isWeather(v: unknown): v is Weather {
  const w = v as Weather;
  return !!w && typeof w === "object" && Number.isFinite(w.temp_min) && Number.isFinite(w.temp_max) && typeof w.description === "string";
}

/** Open-Meteo 무료 예보가 내다볼 수 있는 최대 일수 (오늘 포함 16일, 범위를 넘으면 400) */
export const FORECAST_MAX_DAYS = 16;

/** 특정 날짜 하루치 예보 주소 (시간별 + 일별) */
export function forecastAtUrl(lat: number, lon: number, date: string): string {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("hourly", "temperature_2m,precipitation_probability,weather_code");
  url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("start_date", date);
  url.searchParams.set("end_date", date);
  return url.toString();
}

export interface OpenMeteoHourly {
  hourly?: {
    time: string[];
    temperature_2m: (number | null)[];
    precipitation_probability?: (number | null)[];
    weather_code?: (number | null)[];
  };
  daily?: OpenMeteoForecast["daily"];
}

/**
 * 약속 시각 기준 날씨: 그 시각의 기온·강수확률·날씨(temp_now 자리에 넣는다)와 그날의 최저·최고.
 * hour: 0~23. 그 시각 값이 비어 있으면 그날 값으로 채운다.
 */
export function parseForecastAt(data: OpenMeteoHourly, date: string, hour: number, locationName: string | null): Weather {
  const d = data.daily;
  if (!d || !d.time?.length) throw new Error("날씨 데이터가 비어 있어요");
  const temp_max = d.temperature_2m_max[0];
  const temp_min = d.temperature_2m_min[0];
  const h = data.hourly;
  const idx = h ? h.time.findIndex((t) => t === `${date}T${String(hour).padStart(2, "0")}:00`) : -1;
  const at = <T>(arr: (T | null)[] | undefined): T | null => (idx >= 0 && arr ? (arr[idx] ?? null) : null);
  const code = at(h?.weather_code) ?? d.weather_code?.[0] ?? null;
  return {
    date,
    location_name: locationName,
    temp_min,
    temp_max,
    temp_now: at(h?.temperature_2m),
    diurnal_range: Math.round((temp_max - temp_min) * 10) / 10,
    precip_probability: at(h?.precipitation_probability) ?? d.precipitation_probability_max?.[0] ?? null,
    weather_code: code,
    description: describeWeatherCode(code),
  };
}
