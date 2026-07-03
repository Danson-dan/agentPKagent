/**
 * @Author: Danson zheng
 * @Date: 2026-06-25
 * @Description: 通用分页组件 — 页面大小选择+前后翻页+页码显示
 */

import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface Props {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

const PAGE_SIZES = [20, 50, 100];

export default function Pagination({ total, page, pageSize, onPageChange, onPageSizeChange }: Props) {
  const { t } = useTranslation();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= 0) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  // 生成页码按钮
  const pages: number[] = [];
  const maxShow = 5;
  let pStart = Math.max(1, page - Math.floor(maxShow / 2));
  let pEnd = Math.min(totalPages, pStart + maxShow - 1);
  if (pEnd - pStart + 1 < maxShow) pStart = Math.max(1, pEnd - maxShow + 1);
  for (let i = pStart; i <= pEnd; i++) pages.push(i);

  return (
    <div className="flex items-center justify-between mt-4 pt-3 border-t border-white/5 text-xs">
      {/* 左侧：记录数 */}
      <span className="text-gray-500">
        {start}-{end} / {t("app.total", { count: total })}
      </span>

      {/* 中间：页码 */}
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="p-1 rounded hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        {pStart > 1 && (
          <>
            <button onClick={() => onPageChange(1)} className="px-2 py-0.5 rounded hover:bg-white/10 text-gray-400">1</button>
            {pStart > 2 && <span className="text-gray-600 px-0.5">...</span>}
          </>
        )}
        {pages.map(i => (
          <button
            key={i}
            onClick={() => onPageChange(i)}
            className={`px-2 py-0.5 rounded ${i === page ? "bg-indigo-600 text-white font-bold" : "hover:bg-white/10 text-gray-400"}`}
          >
            {i}
          </button>
        ))}
        {pEnd < totalPages && (
          <>
            {pEnd < totalPages - 1 && <span className="text-gray-600 px-0.5">...</span>}
            <button onClick={() => onPageChange(totalPages)} className="px-2 py-0.5 rounded hover:bg-white/10 text-gray-400">{totalPages}</button>
          </>
        )}
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="p-1 rounded hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 右侧：每页条数 */}
      <div className="flex items-center gap-1">
        <span className="text-gray-600">{t("pagination.perPage")}</span>
        <select
          value={pageSize}
          onChange={e => { onPageSizeChange(Number(e.target.value)); }}
          className="bg-white/5 border border-white/10 rounded px-1.5 py-0.5 text-gray-300 text-xs"
        >
          {PAGE_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <span className="text-gray-600">{t("pagination.items")}</span>
      </div>
    </div>
  );
}
