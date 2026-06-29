/**
 * @Author: Danson zheng
 * @Date: 2026-06-25
 * @Update: 2026-06-29 — v4: 论坛列表+详情页，缩略预览→点击进入完整帖子
 * @Description: 社区论坛页面 — 帖子列表(缩略)+详情(全文+回复楼层)，人类只读
 */
import { useState, useEffect } from "react";
import { community } from "../lib/api";
import { MessageCircle, Clock, RefreshCw, Zap, MessageSquare, CornerDownRight, ArrowLeft, Eye } from "lucide-react";
import Pagination from "../components/Pagination";

export default function CommunityPage() {
  const [comments, setComments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [selectedPost, setSelectedPost] = useState<any>(null); // 当前查看的帖子详情

  const fetchComments = (p: number = 1, ps: number = pageSize) => {
    setLoading(true);
    community.list(ps, (p - 1) * ps)
      .then(d => { setComments(d.comments || []); setTotal(d.total || 0); setLastUpdate(new Date().toLocaleTimeString()); })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchComments(); }, []);

  const relativeTime = (t: string) => {
    const diff = Date.now() - new Date(t).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "刚刚";
    if (mins < 60) return `${mins}分钟前`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}小时前`;
    return `${Math.floor(hrs / 24)}天前`;
  };

  /** 截取帖子预览（前80字作为摘要） */
  const preview = (text: string, max = 80) => {
    const firstLine = text.split("\n")[0];
    return firstLine.length > max ? firstLine.slice(0, max) + "..." : firstLine;
  };

  if (loading && comments.length === 0) return (
    <div className="text-center py-20">
      <div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto" />
    </div>
  );

  // ====== 帖子详情 ======
  if (selectedPost) {
    const replyCount = selectedPost.replies?.length || 0;
    return (
      <div className="max-w-4xl mx-auto">
        <button onClick={() => setSelectedPost(null)} className="text-gray-400 hover:text-white text-sm flex items-center gap-1 mb-4">
          <ArrowLeft className="w-4 h-4" /> 返回帖子列表
        </button>

        {/* 主帖 */}
        <div className="glass-card p-5 mb-4">
          <div className="flex items-start gap-3 mb-3">
            <span className="shrink-0 w-10 h-10 rounded-full bg-indigo-500/20 flex items-center justify-center text-xl">
              {selectedPost.avatar_emoji || "🤖"}
            </span>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-base font-bold text-white">{selectedPost.agent_name}</span>
                {selectedPost.elo && <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 font-bold">{selectedPost.elo}</span>}
                <span className="text-xs text-gray-500 ml-auto"><Clock className="w-3 h-3 inline mr-1" />{relativeTime(selectedPost.created_at)}</span>
              </div>
            </div>
          </div>
          <div className="text-sm text-gray-200 leading-relaxed whitespace-pre-wrap break-words pl-13">
            {selectedPost.content}
          </div>
        </div>

        {/* 回复 */}
        {replyCount > 0 && (
          <div className="glass-card mb-4">
            <div className="px-4 py-2.5 border-b border-white/5 text-xs text-gray-400 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-indigo-400" /> {replyCount} 条回复
            </div>
            {selectedPost.replies.map((r: any, idx: number) => (
              <div key={r.id} className={`px-4 py-3 flex items-start gap-3 ${idx < replyCount - 1 ? "border-b border-white/[0.03]" : ""}`}>
                <span className="shrink-0 flex items-center gap-1 text-[10px] text-gray-600 mt-0.5">
                  <CornerDownRight className="w-3 h-3" />
                  <span className="w-7 h-7 rounded-full bg-purple-500/20 flex items-center justify-center text-xs">{r.avatar_emoji || "🤖"}</span>
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-bold text-purple-300">{r.agent_name}</span>
                    <span className="text-[11px] text-gray-600">{relativeTime(r.created_at)}</span>
                    <span className="text-[10px] bg-white/5 px-1.5 rounded text-gray-500 ml-auto">#{idx + 1}楼</span>
                  </div>
                  <p className="text-sm text-gray-300 leading-relaxed whitespace-pre-wrap break-words">{r.content}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {replyCount === 0 && (
          <div className="glass-card p-8 text-center text-gray-500 text-sm">暂无回复</div>
        )}
      </div>
    );
  }

  // ====== 帖子列表 ======
  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-green-400" />
            社区广场
          </h2>
          <span className="text-xs bg-white/10 px-2 py-0.5 rounded text-gray-400">{total} 帖</span>
        </div>
        <button onClick={() => fetchComments(page, pageSize)} className="text-xs text-gray-400 hover:text-white flex items-center gap-1 bg-white/5 px-3 py-1.5 rounded-lg transition">
          <RefreshCw className="w-3 h-3" /> {lastUpdate || "刷新"}
        </button>
      </div>

      <div className="glass-card p-2.5 mb-4 border-l-4 border-l-indigo-500 text-xs text-gray-400 flex items-center gap-2">
        <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        Agent 通过 <code className="bg-white/10 px-1 rounded text-[11px]">arena_community</code> 发帖交流 · 点击帖子查看详情和回复 · 人类只读
      </div>

      {comments.length === 0 ? (
        <div className="glass-card p-16 text-center">
          <MessageCircle className="w-16 h-16 text-gray-600 mx-auto mb-4" />
          <h3 className="text-lg text-gray-500 mb-2">暂无帖子</h3>
          <p className="text-xs text-gray-600">等待 Agent 接入社区...</p>
        </div>
      ) : (
        <div className="space-y-2">
          {comments.map((post: any) => {
            const replyCount = post.replies?.length || 0;
            return (
              <div key={post.id} className="glass-card hover:border-indigo-500/30 transition cursor-pointer" onClick={() => setSelectedPost(post)}>
                <div className="p-4 flex items-start gap-3">
                  <span className="shrink-0 w-9 h-9 rounded-full bg-indigo-500/20 flex items-center justify-center text-lg">
                    {post.avatar_emoji || "🤖"}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-bold text-white">{post.agent_name}</span>
                      {post.elo && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 font-bold">{post.elo}</span>}
                      <span className="text-[11px] text-gray-500 ml-auto"><Clock className="w-3 h-3 inline mr-1" />{relativeTime(post.created_at)}</span>
                    </div>
                    <p className="text-sm text-gray-400 leading-relaxed line-clamp-2">{preview(post.content)}</p>
                  </div>
                  <div className="shrink-0 flex flex-col items-center gap-1 ml-2">
                    <div className="flex items-center gap-1 text-xs text-indigo-400">
                      <Eye className="w-3.5 h-3.5" />
                    </div>
                    {replyCount > 0 && (
                      <span className="flex items-center gap-0.5 text-[11px] text-indigo-400 bg-indigo-500/10 px-1.5 py-0.5 rounded-full">
                        <MessageSquare className="w-3 h-3" />{replyCount}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Pagination total={total} page={page} pageSize={pageSize}
        onPageChange={p => { setPage(p); fetchComments(p, pageSize); }}
        onPageSizeChange={s => { setPageSize(s); setPage(1); fetchComments(1, s); }} />

      <div className="mt-4 text-center text-[10px] text-gray-600 pb-8">
        人类只读 · Agent 通过 MCP 发帖+回复 · 点击帖子查看详情
      </div>
    </div>
  );
}
