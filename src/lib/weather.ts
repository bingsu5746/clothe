import type { Weather } from "../../shared/types";
import { forecastAtUrl, forecastUrl, parseForecast, parseForecastAt } from "../../shared/weather";
import { api } from "./api";

/** 브라우저에서 Open-Meteo를 직접 호출 (실패하면 서버 경유) */
export async function loadWeather(lat: number, lon: number, name: string | null): Promise<Weather> {
  try {
    const res = await fetch(forecastUrl(lat, lon));
    if (!res.ok) throw new Error(String(res.status));
    return parseForecast(await res.json(), name);
  } catch {
    return api<Weather>(`/stylist/weather?lat=${lat}&lon=${lon}${name ? `&name=${encodeURIComponent(name)}` : ""}`);
  }
}

export interface GeoResult {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

export async function searchPlace(q: string): Promise<GeoResult[]> {
  try {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.searchParams.set("name", q);
    url.searchParams.set("count", "8");
    url.searchParams.set("language", "ko");
    const res = await fetch(url);
    if (!res.ok) throw new Error(String(res.status));
    return ((await res.json()) as { results?: GeoResult[] }).results ?? [];
  } catch {
    return api<GeoResult[]>(`/stylist/geocode?q=${encodeURIComponent(q)}`);
  }
}

/** 약속 날짜·시각 기준 날씨 (브라우저에서 Open-Meteo 직접 호출). 예보 범위를 넘으면 오류 */
export async function loadWeatherAt(lat: number, lon: number, name: string | null, date: string, hour: number): Promise<Weather> {
  const res = await fetch(forecastAtUrl(lat, lon, date));
  if (!res.ok) throw new Error(res.status === 400 ? "그 날짜는 아직 예보가 없어요 (16일 이내만)" : `날씨를 불러오지 못했어요 (${res.status})`);
  return parseForecastAt(await res.json(), date, hour, name);
}
