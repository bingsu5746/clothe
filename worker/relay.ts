/**
 * Gemini 요청 중계 (Durable Object, 미국 서부에 고정) — life · food 앱과 같은 방식.
 *
 * Gemini API는 요청이 나가는 서버의 위치가 지원 지역이 아니면
 * "User location is not supported for the API use." 로 거절한다.
 * Worker는 사용자와 가까운 Cloudflare 데이터센터에서 실행되는데, 한국에서 접속하면 지원하지 않는
 * 지역의 데이터센터를 탈 수 있다. 그래서 Gemini 요청만 미국 서부(locationHint "wnam")에 만든
 * 이 Durable Object를 거쳐 보낸다.
 *
 * 바인딩(RELAY)으로만 부를 수 있고(외부 URL 없음), Gemini 주소 말고는 보내지 않는다.
 */
import { DurableObject } from "cloudflare:workers";

export const RELAY_HOST = "generativelanguage.googleapis.com";

export class Relay extends DurableObject {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.protocol !== "https:" || url.hostname !== RELAY_HOST) return new Response("not allowed", { status: 403 });
    return fetch(new Request(url.toString(), req));
  }
}
