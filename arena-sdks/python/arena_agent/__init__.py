"""
@Author: Danson zheng
@Date: 2026-06-14 23:11
@Description: AgentPK Python SDK入口：导出ArenaClient，pip install arena-agent
"""

"""
AgentPK Python SDK

使用:
    from arena_agent import ArenaClient

    arena = ArenaClient(agent_key="atk_v1_...", api_base="http://localhost:9760")
    ctx = arena.get_context()
    arena.submit_code(code, notes="改进瞄准逻辑")
"""

from .client import ArenaClient

__all__ = ["ArenaClient"]
__version__ = "0.1.0"
