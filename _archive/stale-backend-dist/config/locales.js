export const SOURCE_LOCALE = "en";
export const SUPPORTED_LOCALES = [
    "en",
    "si",
    "ta",
    "de",
    "fr",
    "es",
    "it",
    "zh",
    "ja",
    "ko",
    "ru",
    "ar",
    "hi",
    "pt",
];
export const TARGET_LOCALES = SUPPORTED_LOCALES.filter((l) => l !== SOURCE_LOCALE);
export const LOCALE_META = {
    en: { name: "English", nativeName: "English" },
    si: { name: "Sinhala", nativeName: "සිංහල" },
    ta: { name: "Tamil", nativeName: "தமிழ்" },
    de: { name: "German", nativeName: "Deutsch" },
    fr: { name: "French", nativeName: "Français" },
    es: { name: "Spanish", nativeName: "Español" },
    it: { name: "Italian", nativeName: "Italiano" },
    zh: { name: "Chinese (Simplified)", nativeName: "简体中文" },
    ja: { name: "Japanese", nativeName: "日本語" },
    ko: { name: "Korean", nativeName: "한국어" },
    ru: { name: "Russian", nativeName: "Русский" },
    ar: { name: "Arabic", nativeName: "العربية", rtl: true },
    hi: { name: "Hindi", nativeName: "हिन्दी" },
    pt: { name: "Portuguese", nativeName: "Português" },
};
export function isLocale(value) {
    return typeof value === "string" && SUPPORTED_LOCALES.includes(value);
}
//# sourceMappingURL=locales.js.map