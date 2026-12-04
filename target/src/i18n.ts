import { computed, inject, type InjectionKey, type Ref } from "vue";

const messages = {
  en: {
    home: "Overview",
    details: "Details",
    heading: "Verification workspace",
    status: "Ready for a synthetic run.",
    detail: "This page exercises a separate route and both translations.",
    language: "Language",
  },
  zh: {
    home: "概览",
    details: "详情",
    heading: "验证工作区",
    status: "已就绪，可以运行合成场景。",
    detail: "此页面用于检查独立路由和两种语言。",
    language: "语言",
  },
} as const;

export type Locale = keyof typeof messages;
export const localeKey: InjectionKey<Ref<Locale>> = Symbol("locale");

export function readLocale(value: string): Locale {
  return /^zh(?:-|$)/i.test(value) ? "zh" : "en";
}

export function translate(locale: Locale) {
  return messages[locale];
}

export function useMessages() {
  const locale = inject(localeKey);
  return computed(() => translate(locale?.value ?? "en"));
}
