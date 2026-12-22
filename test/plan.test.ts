import { describe, expect, it } from "vitest";
import { forecastAtUrl, parseForecastAt } from "../shared/weather";
import { planKeyword, planLabel } from "../src/pages/today/PlanPanel";

const day = "2026-12-26";
const hours = Array.from({ length: 24 }, (_, h) => `${day}T${String(h).padStart(2, "0")}:00`);
const data = {
  hourly: {
    time: hours,
    temperature_2m: hours.map((_, h) => h - 10),
    precipitation_probability: hours.map((_, h) => (h === 19 ? 70 : 10)),
    weather_code: hours.map((_, h) => (h === 19 ? 61 : 3)),
  },
  daily: { time: [day], temperature_2m_max: [8.4], temperature_2m_min: [-6.2], precipitation_probability_max: [70], weather_code: [61] },
};

describe("약속 시각 날씨", () => {
  it("그 시각의 기온·강수확률·날씨와 그날 최저·최고", () => {
    const w = parseForecastAt(data, day, 19, "성수동");
    expect(w).toMatchObject({ date: day, location_name: "성수동", temp_now: 9, temp_min: -6.2, temp_max: 8.4, precip_probability: 70, weather_code: 61, description: "약한 비" });
    expect(w.diurnal_range).toBe(14.6);
  });

  it("그 시각 값이 없으면 그날 값으로", () => {
    const w = parseForecastAt({ daily: data.daily }, day, 19, null);
    expect(w.temp_now).toBeNull();
    expect(w.precip_probability).toBe(70);
    expect(w.weather_code).toBe(61);
  });

  it("하루치만 요청하는 주소", () => {
    const u = new URL(forecastAtUrl(37.5, 127.05, day));
    expect(u.searchParams.get("start_date")).toBe(day);
    expect(u.searchParams.get("end_date")).toBe(day);
    expect(u.searchParams.get("hourly")).toContain("temperature_2m");
  });
});

describe("약속 설명", () => {
  it("요일과 오전/오후/저녁", () => {
    const place = { lat: 0, lon: 0, name: "성수동" };
    expect(planLabel({ date: day, time: "19:00", place })).toBe("12월 26일(토) 저녁 7시");
    expect(planLabel({ date: day, time: "12:30", place })).toBe("12월 26일(토) 오후 12시 30분");
    expect(planLabel({ date: day, time: "09:00", place })).toBe("12월 26일(토) 오전 9시");
    expect(planKeyword({ date: day, time: "19:00", place })).toBe("약속: 12월 26일(토) 저녁 7시, 성수동");
  });
});
