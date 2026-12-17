import { afterEach, describe, expect, it, vi } from "vitest";
import { geminiFetcher, parseGeminiJsonResponse } from "../worker/lib/gemini";
import { HttpError } from "../worker/lib/util";

afterEach(() => vi.unstubAllGlobals());

describe("Gemini 미국 서부 중계", () => {
  it("RELAY 바인딩이 있으면 wnam 힌트로 만든 중계를 거쳐 보낸다", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const getOpts: unknown[] = [];
    const stub = {
      fetch: vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        return new Response("{}", { status: 200 });
      }),
    };
    const relay = {
      idFromName: (name: string) => `id:${name}`,
      get: (id: string, opts: unknown) => {
        getOpts.push({ id, opts });
        return stub;
      },
    } as unknown as DurableObjectNamespace;
    const globalFetch = vi.fn();
    vi.stubGlobal("fetch", globalFetch);

    const f = geminiFetcher({ RELAY: relay });
    await f("https://generativelanguage.googleapis.com/v1beta/models/x:generateContent", { method: "POST", body: "{}" });

    expect(getOpts).toEqual([{ id: "id:gemini-us-west", opts: { locationHint: "wnam" } }]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/models/x:generateContent");
    expect(calls[0].init?.method).toBe("POST");
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it("RELAY가 없으면(테스트·로컬) 전역 fetch를 그대로 쓴다", () => {
    expect(geminiFetcher({})).toBe(fetch);
  });

  it("'User location is not supported' 오류를 한국어로 알려 준다", () => {
    const body = { error: { code: 400, message: "User location is not supported for the API use.", status: "FAILED_PRECONDITION" } };
    let caught: unknown;
    try {
      parseGeminiJsonResponse(400, body);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(HttpError);
    expect((caught as HttpError).message).toContain("서버 위치");
  });
});

describe("Relay Durable Object", () => {
  it("Gemini 주소만 중계하고 나머지는 403", async () => {
    const { Relay } = await import("../worker/relay");
    const forwarded: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (req: Request) => {
      forwarded.push(req.url);
      return new Response("ok");
    }));
    const relay = new Relay({} as never, {} as never);
    const ok = await relay.fetch(new Request("https://generativelanguage.googleapis.com/v1beta/models/x:generateContent", { method: "POST", body: "{}" }));
    expect(ok.status).toBe(200);
    for (const bad of ["https://example.com/", "http://generativelanguage.googleapis.com/", "https://generativelanguage.googleapis.com.evil.test/"]) {
      expect((await relay.fetch(new Request(bad))).status).toBe(403);
    }
    expect(forwarded).toEqual(["https://generativelanguage.googleapis.com/v1beta/models/x:generateContent"]);
  });
});
