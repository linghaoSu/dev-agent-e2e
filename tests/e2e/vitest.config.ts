import { defineConfig } from "vitest/config";
const testTimeoutMs = 180000;
export default defineConfig({
    test: {
        include: ["tests/e2e/**/*.e2e.ts"],
        testTimeout: testTimeoutMs,
        hookTimeout: testTimeoutMs,
        teardownTimeout: testTimeoutMs,
        fileParallelism: false,
        poolOptions: {
            threads: {
                singleThread: true,
            },
            forks: {
                singleFork: true,
            },
        },
    },
});
