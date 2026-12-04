import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { readLocale, translate } from "../src/i18n.ts";
import { routes } from "../src/routes.ts";

describe("verification workspace", () => {
  it("selects Chinese and falls back to English", () => {
    expect(readLocale("zh-CN")).toBe("zh");
    expect(readLocale("fr")).toBe("en");
    expect(Object.keys(translate("en"))).toEqual(Object.keys(translate("zh")));
    expect(translate("zh").heading).toBe("验证工作区");
    expect(translate("en").details).toBe("Details");
  });

  it("visits the overview and details routes", async () => {
    const router = createRouter({ history: createMemoryHistory(), routes });
    await router.push("/");
    expect(router.currentRoute.value.name).toBe("home");
    await router.push("/details");
    expect(router.currentRoute.value.name).toBe("details");
  });
});
