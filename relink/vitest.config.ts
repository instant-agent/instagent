import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-pool-workers";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.toml" },
      miniflare: {
        bindings: { ADMIN_KEY: "test-admin", TOKEN_SECRET: "test-token-secret", PAIRWISE_SECRET: "test-pairwise-secret", LLM_MODE: "mock" },
      },
    }),
  ],
});
