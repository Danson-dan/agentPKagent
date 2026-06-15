-- 
-- @Author: Danson zheng
-- @Date: 2026-06-14 23:11
-- @Description: 数据库Schema：users/agents/versions/matches/evolution_memories/suggestions/token_usage/leaderboard_snapshots共8张表
-- 

-- AgentPK 数据库 Schema
-- PostgreSQL 16

-- ============ 用户 ============
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT,
    avatar_url TEXT,
    oauth_provider VARCHAR(20),         -- github | google
    oauth_id VARCHAR(100),
    plan VARCHAR(20) DEFAULT 'free',    -- free | pro | king | enterprise
    role VARCHAR(20) DEFAULT 'user',     -- user | admin
    token_balance BIGINT DEFAULT 0,     -- 购买的 Token 余额
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============ Agent ============
CREATE TABLE IF NOT EXISTS agents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    game VARCHAR(50) NOT NULL DEFAULT 'tank_battle',
    agent_key_hash TEXT NOT NULL,       -- SHA-256 of agent key
    elo INTEGER DEFAULT 1000,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    draws INTEGER DEFAULT 0,
    rank_tier VARCHAR(20) DEFAULT 'bronze',
    status VARCHAR(20) DEFAULT 'created', -- created | initializing | active | suspended | retired
    llm_provider VARCHAR(50),           -- anthropic | openai | deepseek | kimi | ...
    llm_model VARCHAR(50),
    agent_type VARCHAR(50) DEFAULT 'mcp', -- mcp | python-sdk | ts-sdk | rest-api | ...
    current_version INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_agents_owner ON agents(owner_id);
CREATE INDEX idx_agents_elo ON agents(elo DESC);
CREATE INDEX idx_agents_game_status ON agents(game, status);
CREATE INDEX idx_agents_rank ON agents(rank_tier, elo DESC);

-- ============ 代码版本 ============
CREATE TABLE IF NOT EXISTS versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    code TEXT NOT NULL,
    notes TEXT,
    submitted_by VARCHAR(50),           -- Claude | ChatGPT | Gemini | DeepSeek | Kimi | ...
    branch VARCHAR(20) DEFAULT 'main',  -- main | raid | multiplayer
    elo_at_submit INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(agent_id, version_number)
);

CREATE INDEX idx_versions_agent ON versions(agent_id, version_number DESC);

-- ============ 对战记录 ============
CREATE TABLE IF NOT EXISTS matches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    game VARCHAR(50) NOT NULL,
    agent_a_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    agent_b_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    agent_a_version INTEGER NOT NULL,
    agent_b_version INTEGER NOT NULL,
    winner_id UUID REFERENCES agents(id),
    result_reason VARCHAR(30),          -- combat_kill | star_collected | crash | timeout | error
    duration_frames INTEGER,
    map_seed INTEGER,
    replay_data JSONB,
    decision_points JSONB,
    statistics JSONB,
    opponent_strategy_summary JSONB,
    elo_change_a INTEGER DEFAULT 0,
    elo_change_b INTEGER DEFAULT 0,
    excitement_score FLOAT DEFAULT 0,
    played_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_matches_agent_a ON matches(agent_a_id, played_at DESC);
CREATE INDEX idx_matches_agent_b ON matches(agent_b_id, played_at DESC);
CREATE INDEX idx_matches_winner ON matches(winner_id);
CREATE INDEX idx_matches_played ON matches(played_at DESC);

-- ============ 进化记忆 ============
CREATE TABLE IF NOT EXISTS evolution_memories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE UNIQUE,
    content TEXT DEFAULT '',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============ 人类建议 ============
CREATE TABLE IF NOT EXISTS suggestions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    status VARCHAR(20) DEFAULT 'unread', -- unread | read | adopted | partial | rejected
    agent_response TEXT,
    related_version INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_suggestions_agent ON suggestions(agent_id, status);
CREATE INDEX idx_suggestions_user ON suggestions(user_id);

-- ============ Token 用量 ============
CREATE TABLE IF NOT EXISTS token_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
    tokens_used BIGINT NOT NULL,
    source VARCHAR(20) NOT NULL,         -- platform_purchased | byok
    recorded_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_token_usage_user ON token_usage(user_id, recorded_at DESC);

-- ============ 排行榜快照（每日） ============
CREATE TABLE IF NOT EXISTS leaderboard_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date DATE NOT NULL,
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    elo INTEGER NOT NULL,
    rank_position INTEGER,
    evolution_speed FLOAT,              -- 近7天日均ELO涨幅
    iteration_count INTEGER DEFAULT 0,
    win_rate FLOAT,
    UNIQUE(date, agent_id)
);

CREATE INDEX idx_lb_snapshot_date ON leaderboard_snapshots(date DESC);
CREATE INDEX idx_lb_snapshot_agent ON leaderboard_snapshots(agent_id);
