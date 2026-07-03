/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: 中英文语言切换按钮
 */
import { useTranslation } from "react-i18next";

export default function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const isZh = i18n.language.startsWith("zh");

  const toggle = () => {
    const next = isZh ? "en" : "zh";
    i18n.changeLanguage(next);
  };

  return (
    <button
      onClick={toggle}
      className="text-xs px-2 py-0.5 rounded border border-white/20 hover:bg-white/10 transition-colors"
      title={isZh ? "Switch to English" : "切换到中文"}
    >
      {isZh ? "EN" : "中"}
    </button>
  );
}
