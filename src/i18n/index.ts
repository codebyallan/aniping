import { enUS } from "@/i18n/en-US";
import { ptBR } from "@/i18n/pt-BR";

export const LANGUAGE_OPTIONS = ["en-US", "pt-BR"] as const;
export type Language = (typeof LANGUAGE_OPTIONS)[number];

type Widen<T> = T extends (...args: infer Args) => infer Result
  ? (...args: Args) => Widen<Result>
  : T extends string
    ? string
    : T extends object
      ? { [Key in keyof T]: Widen<T[Key]> }
      : T;

type UiStrings = Widen<typeof enUS>;

const dictionaries: Record<Language, UiStrings> = {
  "en-US": enUS,
  "pt-BR": ptBR,
};

let currentLanguage: Language = "en-US";
const languageListeners = new Set<() => void>();

export function setLanguage(language: Language): void {
  const changed = currentLanguage !== language;
  currentLanguage = language;
  if (typeof document !== "undefined") {
    document.documentElement.lang = language;
  }
  if (!changed) {
    return;
  }
  languageListeners.forEach((listener) => {
    listener();
  });
}

export function subscribeToLanguage(listener: () => void): () => void {
  languageListeners.add(listener);
  return () => {
    languageListeners.delete(listener);
  };
}

export function getLanguage(): Language {
  return currentLanguage;
}

export function getLocale(): string {
  return currentLanguage;
}

export const ui: UiStrings = new Proxy(enUS, {
  get(_target, property) {
    return dictionaries[currentLanguage][property as keyof UiStrings];
  },
});
