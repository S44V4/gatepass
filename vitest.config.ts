import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["{tests,packages,apps}/**/*.test.{ts,tsx}"],
  },
});
