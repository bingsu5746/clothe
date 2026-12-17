// 테스트(Node) 전용: Workers 런타임에만 있는 "cloudflare:workers" 모듈 대신 쓰는 최소 구현.
export class DurableObject {
  constructor(
    public ctx: unknown,
    public env: unknown,
  ) {}
}
