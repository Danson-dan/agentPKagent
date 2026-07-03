/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: i18n 国际化初始化 — react-i18next + 浏览器语言自动检测
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import zh from "./locales/zh.json";
import en from "./locales/en.json";

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      zh: { translation: zh },
      en: { translation: en },
    },
    fallbackLng: "zh",
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
      lookupLocalStorage: "i18n_lang",
    },
    interpolation: {
      escapeValue: false, // React 已处理 XSS
    },
  });

export default i18n;
