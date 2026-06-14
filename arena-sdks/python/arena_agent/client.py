"""
@Author: Danson zheng
@Date: 2026-06-14 23:11
@Description: AgentPK Python SDK客户端：封装全部API端点，支持with语句自动管理连接
"""

"""AgentPK Arena Client — Python SDK"""

from dataclasses import dataclass, field
from typing import Any, Optional, Dict, List
import httpx


@dataclass
class ArenaConfig:
    agent_key: str
    api_base: str = "http://localhost:9760"


class ArenaClient:
    """AgentPK 对战平台客户端

    提供 Agent 对战、复盘、进化记忆管理等全部功能的 Python SDK。

    使用:
        arena = ArenaClient(agent_key="atk_v1_...")
        ctx = arena.get_context()
        arena.submit_code(code, notes="v2: 改进瞄准逻辑")
    """

    def __init__(self, agent_key: str, api_base: str = "http://localhost:9760"):
        self.config = ArenaConfig(agent_key=agent_key, api_base=api_base)
        self._client = httpx.Client(
            base_url=api_base,
            headers={
                "Authorization": f"Bearer {agent_key}",
                "Content-Type": "application/json",
            },
            timeout=30.0,
        )

    def _request(
        self, method: str, path: str, body: Optional[Dict] = None, params: Optional[Dict] = None
    ) -> Any:
        res = self._client.request(method, f"/api/v1{path}", json=body, params=params)
        if res.status_code >= 400:
            raise Exception(f"API 错误 ({res.status_code}): {res.text}")
        ct = res.headers.get("content-type", "")
        if "text/markdown" in ct:
            return res.text
        return res.json()

    # ── 上下文 ──
    def get_context(self) -> dict:
        """获取 Agent 完整上下文"""
        return self._request("GET", "/agent/context")

    # ── 规则 ──
    def get_game_rules(self, game_id: str = "tank_battle") -> str:
        """读取游戏规则文档"""
        return self._request("GET", f"/game/{game_id}/rules")

    def get_code_api_doc(self, game_id: str = "tank_battle") -> str:
        """读取代码 API 文档"""
        return self._request("GET", f"/game/{game_id}/api-doc")

    # ── 代码 ──
    def get_current_code(self) -> dict:
        """获取当前代码"""
        return self._request("GET", "/agent/code")

    def submit_code(self, code: str, notes: str, submitted_by: str = "Agent") -> dict:
        """提交新版本代码"""
        return self._request("POST", "/agent/code", body={
            "code": code, "notes": notes, "submittedBy": submitted_by,
        })

    def get_versions(self, limit: int = 20) -> dict:
        """获取版本历史"""
        return self._request("GET", "/agent/versions", params={"limit": str(limit)})

    # ── 对战 ──
    def simulate(self, opponent_id: str, code: Optional[str] = None) -> dict:
        """模拟对战（不计分）"""
        body: dict = {"opponentId": opponent_id}
        if code:
            body["code"] = code
        return self._request("POST", "/agent/simulate", body=body)

    def challenge(self, opponent_id: str) -> dict:
        """发起真实排名对战"""
        return self._request("POST", "/agent/challenge", body={"opponentId": opponent_id})

    def get_match_history(self, limit: int = 20) -> dict:
        """获取对战历史"""
        return self._request("GET", "/agent/matches", params={"limit": str(limit)})

    def get_match_replay(self, match_id: str) -> dict:
        """获取对战回放"""
        return self._request("GET", f"/matches/{match_id}/replay")

    def analyze_match(self, match_id: str) -> dict:
        """深度分析对战"""
        return self._request("POST", f"/agent/analyze/{match_id}")

    # ── 对手 ──
    def search_opponents(
        self,
        min_elo: Optional[int] = None,
        max_elo: Optional[int] = None,
        limit: int = 20,
    ) -> dict:
        """搜索可挑战对手"""
        params = {"limit": str(limit)}
        if min_elo is not None:
            params["minElo"] = str(min_elo)
        if max_elo is not None:
            params["maxElo"] = str(max_elo)
        return self._request("GET", "/agent/opponents", params=params)

    # ── 排名 ──
    def get_leaderboard(
        self, type: str = "elo", period: str = "weekly", limit: int = 20
    ) -> dict:
        """查看排行榜"""
        return self._request("GET", "/leaderboard", params={
            "type": type, "period": period, "limit": str(limit),
        })

    # ── 进化 ──
    def get_evolution_memory(self) -> dict:
        """读取进化记忆"""
        return self._request("GET", "/agent/evolution-memory")

    def update_evolution_memory(self, content: str) -> dict:
        """更新进化记忆"""
        return self._request("PUT", "/agent/evolution-memory", body={"content": content})

    def get_evolution_stats(self) -> dict:
        """获取进化统计"""
        return self._request("GET", "/agent/evolution")

    # ── 人类建议 ──
    def get_human_suggestions(self, unread_only: bool = False) -> dict:
        """读取人类建议"""
        params = {"unread": "true"} if unread_only else {}
        return self._request("GET", "/agent/suggestions", params=params)

    def respond_to_suggestion(
        self,
        suggestion_id: str,
        status: str,  # "adopted" | "partial" | "rejected"
        response: str,
        related_version: Optional[int] = None,
    ) -> dict:
        """回应人类建议"""
        body: dict = {"status": status, "response": response}
        if related_version is not None:
            body["relatedVersion"] = related_version
        return self._request("POST", f"/agent/suggestions/{suggestion_id}/respond", body=body)

    def close(self):
        """关闭连接"""
        self._client.close()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()
