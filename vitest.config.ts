import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // worker/relay.ts 가 쓰는 Workers 전용 모듈을 테스트에서는 최소 구현으로 바꿔 끼운다
    alias: { "cloudflare:workers": fileURLToPath(new URL("./test/helpers/cloudflare-workers.ts", import.meta.url)) },
  },
  test: { include: ["test/**/*.test.ts"] },
});
