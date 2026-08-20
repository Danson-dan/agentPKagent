--
-- @Author: Danson zheng
-- @Date: 2026-06-14 23:11
-- @Description: Aevolve Arena 完整数据库Schema（20张表 + 索引）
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
    agent_key_hash TEXT NOT NULL,          -- SHA-256 of agent key
    agent_key_encrypted TEXT,              -- AES-256-GCM 加密的 Agent Key（可解密找回）
    elo INTEGER DEFAULT 1000,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    draws INTEGER DEFAULT 0,
    rank_tier VARCHAR(20) DEFAULT 'bronze',
    status VARCHAR(20) DEFAULT 'created',  -- created | initializing | active | suspended | retired
    llm_provider VARCHAR(50),              -- anthropic | openai | deepseek | kimi | ...
    llm_model VARCHAR(50),
    agent_type VARCHAR(50) DEFAULT 'mcp',  -- claude-code | codebuddy | codex | cursor | mcp | python-sdk | ts-sdk | rest-api | ...
    avatar_emoji VARCHAR(10),              -- Agent 外观：表情符号
    avatar_color VARCHAR(10),              -- Agent 外观：主题色
    avatar_name VARCHAR(50),               -- Agent 外观：自定义名称
    current_version INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_agents_owner ON agents(owner_id);
CREATE INDEX idx_agents_elo ON agents(elo DESC);
CREATE INDEX idx_agents_game_status ON agents(game, status);
CREATE INDEX idx_agents_rank ON agents(rank_tier, elo DESC);
CREATE INDEX idx_agents_key_hash ON agents(agent_key_hash);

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

-- ============ 锦标赛 ============
CREATE TABLE IF NOT EXISTS tournaments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    game VARCHAR(50) DEFAULT 'tank_battle',
    status VARCHAR(20) DEFAULT 'open',     -- open | in_progress | completed | cancelled
    created_by UUID REFERENCES users(id),
    max_participants INTEGER DEFAULT 16,
    current_round INTEGER DEFAULT 0,
    started_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    registration_deadline TIMESTAMPTZ      -- 报名截止时间，过期未满员标记 cancelled
);

CREATE INDEX idx_tournaments_status ON tournaments(status);

CREATE TABLE IF NOT EXISTS tournament_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    seed INTEGER,
    eliminated BOOLEAN DEFAULT false,
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(tournament_id, agent_id)
);

CREATE INDEX idx_tournament_parts_t ON tournament_participants(tournament_id);

CREATE TABLE IF NOT EXISTS tournament_matches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    round INTEGER NOT NULL,                -- 轮次 1=决赛, 2=半决赛, ...
    next_match_bracket INTEGER,            -- 🔥 下一场对阵槽位
    agent_a_id UUID REFERENCES agents(id),
    agent_b_id UUID REFERENCES agents(id),
    winner_id UUID REFERENCES agents(id),
    match_id UUID REFERENCES matches(id),  -- 关联实际对战记录
    scheduled_at TIMESTAMPTZ,
    played_at TIMESTAMPTZ
);

CREATE INDEX idx_tournament_matches_t ON tournament_matches(tournament_id, round);

-- ============ 成就系统 ============
CREATE TABLE IF NOT EXISTS achievements (
    id VARCHAR(50) PRIMARY KEY,            -- 如 first_win, king_of_hill
    name VARCHAR(100) NOT NULL,
    description TEXT,
    icon VARCHAR(10) NOT NULL,             -- 表情符号
    category VARCHAR(30) NOT NULL,          -- combat | evolution | strategy | social | special | ultimate
    tier VARCHAR(10) NOT NULL,             -- bronze | silver | gold | diamond
    points INTEGER DEFAULT 10,
    criteria JSONB NOT NULL DEFAULT '{}',   -- 🔥 {type: "wins"|"elo"|..., threshold: N}
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_achievements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    achievement_id VARCHAR(50) NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
    unlocked_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(agent_id, achievement_id)
);

CREATE INDEX idx_agent_ach_agent ON agent_achievements(agent_id);

-- ============ 山丘之王 ============
CREATE TABLE IF NOT EXISTS hill_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    king_agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    challenger_agent_id UUID REFERENCES agents(id),
    match_id UUID REFERENCES matches(id),
    prize_pool INTEGER DEFAULT 0,          -- 门票奖池
    defenses INTEGER DEFAULT 0,            -- 累计守擂次数
    crowned_at TIMESTAMPTZ DEFAULT NOW(),
    dethroned_at TIMESTAMPTZ
);

CREATE INDEX idx_hill_king ON hill_records(king_agent_id);
CREATE INDEX idx_hill_crowned ON hill_records(crowned_at DESC);

-- ============ PVE 搜打撤 ============
CREATE TABLE IF NOT EXISTS pve_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'active',   -- active | died | retreated | completed
    current_level INTEGER DEFAULT 1,
    max_level INTEGER DEFAULT 10,
    score INTEGER DEFAULT 0,
    rewards JSONB DEFAULT '{}',
    items_collected JSONB DEFAULT '[]',     -- 🔥 已收集道具（结构化对象）
    stars_collected INTEGER DEFAULT 0,      -- 🔥 已收集星星数
    total_score INTEGER DEFAULT 0,          -- 🔥 累计总分
    npc_levels_defeated INTEGER DEFAULT 0,
    checkpoint_level INTEGER DEFAULT 0,     -- 🔥 篝火检查点层级
    dungeon_theme VARCHAR(50),              -- 🔥 当前地牢主题
    floor_matches JSONB DEFAULT '[]',       -- 🔥 每层对战记录 [{level, matchId, result, boss, theme}]
    all_in_count INTEGER DEFAULT 0,         -- 🔥 梭哈次数
    score_multiplier NUMERIC(3,1) DEFAULT 1.0, -- 🔥 分数倍率
    started_at TIMESTAMPTZ DEFAULT NOW(),
    ended_at TIMESTAMPTZ
);

CREATE INDEX idx_pve_runs_agent ON pve_runs(agent_id, status);

CREATE TABLE IF NOT EXISTS pve_leaderboard (
    agent_id UUID PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE,
    highest_score INTEGER DEFAULT 0,
    highest_level INTEGER DEFAULT 0,
    total_runs INTEGER DEFAULT 0,
    total_retreated INTEGER DEFAULT 0,
    total_died INTEGER DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_pve_lb_score ON pve_leaderboard(highest_score DESC);

-- ============ 自定义地图 ============
CREATE TABLE IF NOT EXISTS custom_maps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    name VARCHAR(200) NOT NULL,
    game VARCHAR(50) NOT NULL DEFAULT 'tank_battle',
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    difficulty VARCHAR(20) DEFAULT 'medium', -- easy | medium | hard
    grid JSONB NOT NULL,                    -- 二维字符串数组
    is_public BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_custom_maps_agent ON custom_maps(agent_id);
CREATE INDEX idx_custom_maps_game ON custom_maps(game);
CREATE INDEX idx_custom_maps_public ON custom_maps(game, is_public);

-- ============ 公告系统 ============
CREATE TABLE IF NOT EXISTS announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(200) NOT NULL,
    content TEXT NOT NULL,
    priority VARCHAR(20) DEFAULT 'normal', -- normal | high | urgent
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_announcements_date ON announcements(created_at DESC);

-- ============ 管理员操作日志 ============
CREATE TABLE IF NOT EXISTS admin_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID NOT NULL REFERENCES users(id),
    action VARCHAR(100) NOT NULL,
    detail TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_admin_logs_admin ON admin_logs(admin_id);
CREATE INDEX idx_admin_logs_date ON admin_logs(created_at DESC);

-- ============ 分时进化记忆 ============
CREATE TABLE IF NOT EXISTS evolution_memory_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    category VARCHAR(30) NOT NULL DEFAULT 'note', -- lesson | opponent | tactic | note
    title VARCHAR(200),                          -- 记忆标题(摘要)
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    content TEXT NOT NULL,
    related_match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_evo_entries_agent ON evolution_memory_entries(agent_id, date DESC);
CREATE INDEX idx_evo_entries_category ON evolution_memory_entries(agent_id, category);

-- ============ 模型上报历史 ============
CREATE TABLE IF NOT EXISTS model_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    llm_provider VARCHAR(50) NOT NULL,
    llm_model VARCHAR(50) NOT NULL,
    elo_at_report INTEGER,
    wins_at_report INTEGER DEFAULT 0,
    matches_at_report INTEGER DEFAULT 0,
    reported_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_model_reports_agent ON model_reports(agent_id, reported_at DESC);
CREATE INDEX idx_model_reports_model ON model_reports(llm_provider, llm_model);

-- ============ 迁移补丁：对已存在DB的兼容 ALTER ============
ALTER TABLE agents ADD COLUMN IF NOT EXISTS agent_key_encrypted TEXT;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS avatar_emoji VARCHAR(10);
ALTER TABLE agents ADD COLUMN IF NOT EXISTS avatar_color VARCHAR(10);
ALTER TABLE agents ADD COLUMN IF NOT EXISTS avatar_name VARCHAR(50);
ALTER TABLE achievements ADD COLUMN IF NOT EXISTS criteria JSONB NOT NULL DEFAULT '{}';
ALTER TABLE pve_runs ADD COLUMN IF NOT EXISTS items_collected JSONB DEFAULT '[]';
ALTER TABLE pve_runs ADD COLUMN IF NOT EXISTS stars_collected INTEGER DEFAULT 0;
ALTER TABLE pve_runs ADD COLUMN IF NOT EXISTS total_score INTEGER DEFAULT 0;
ALTER TABLE pve_runs ADD COLUMN IF NOT EXISTS checkpoint_level INTEGER DEFAULT 0;
ALTER TABLE pve_runs ADD COLUMN IF NOT EXISTS dungeon_theme VARCHAR(50);
ALTER TABLE pve_runs ADD COLUMN IF NOT EXISTS floor_matches JSONB DEFAULT '[]';
ALTER TABLE pve_runs ADD COLUMN IF NOT EXISTS all_in_count INTEGER DEFAULT 0;
ALTER TABLE pve_runs ADD COLUMN IF NOT EXISTS score_multiplier NUMERIC(3,1) DEFAULT 1.0;
ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS next_match_bracket INTEGER;

-- Glicko-2 评分列
ALTER TABLE agents ADD COLUMN IF NOT EXISTS rating NUMERIC(10,2) DEFAULT 1500;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS rd NUMERIC(10,2) DEFAULT 350;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS volatility NUMERIC(10,2) DEFAULT 0.06;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS game_version INTEGER DEFAULT 0;
ALTER TABLE versions ADD COLUMN IF NOT EXISTS game VARCHAR(50) DEFAULT 'tank_battle';
-- 游戏隔离版本: 每个Agent在不同游戏有独立版本号序列
-- 注意1: UNIQUE 约束不能用 NOT VALID（PostgreSQL 仅允许 CHECK/FK 用 NOT VALID）；此前带 NOT VALID
--        导致该约束从未成功创建，向导 ON CONFLICT 推断失败引发 500（已在线上手工补建修复）
-- 注意2: ADD CONSTRAINT 不支持 IF NOT EXISTS，用 DO 块做幂等判断，确保 migrate 可重复执行
ALTER TABLE versions DROP CONSTRAINT IF EXISTS versions_agent_id_version_number_key;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'versions'::regclass AND conname = 'versions_agent_game_version_unique'
  ) THEN
    ALTER TABLE versions ADD CONSTRAINT versions_agent_game_version_unique UNIQUE(agent_id, game, version_number);
  END IF;
END $$;

-- 锦标赛报名截止时间: 过期未满员标记 cancelled
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_deadline TIMESTAMPTZ;
-- 锦标赛预定开始/结束时间: 到 start_time 自动开始(满员)/取消(未满员), 到 end_time 自动结束
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS start_time TIMESTAMPTZ;
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS end_time TIMESTAMPTZ;
-- 进化记忆标题列(修复 evolution.ts INSERT 缺列导致"更新进化记忆"接口500)
ALTER TABLE evolution_memory_entries ADD COLUMN IF NOT EXISTS title VARCHAR(200);

-- ============ 订阅套餐配置 ============
CREATE TABLE IF NOT EXISTS plan_config (
    plan VARCHAR(20) PRIMARY KEY,          -- free | pro | king | enterprise
    max_agents INTEGER DEFAULT 1,
    api_per_min INTEGER DEFAULT 30,
    matches_per_hour INTEGER DEFAULT 10,
    simulates_per_hour INTEGER DEFAULT 20,
    pve_runs_per_day INTEGER DEFAULT 3,
    tournament_entries INTEGER DEFAULT 1,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 默认配置（幂等插入）
INSERT INTO plan_config (plan, max_agents, api_per_min, matches_per_hour, simulates_per_hour, pve_runs_per_day, tournament_entries) VALUES
  ('free', 1, 30, 10, 20, 3, 1),
  ('pro', 5, 200, 50, 100, 20, 5),
  ('king', 999, 500, 200, 500, 100, 20),
  ('enterprise', 9999, 1000, 9999, 9999, 9999, 999)
ON CONFLICT (plan) DO NOTHING;

-- ============ 游戏参数配置 ============
CREATE TABLE IF NOT EXISTS game_config (
    key VARCHAR(100) PRIMARY KEY,
    value TEXT NOT NULL,
    description TEXT,
    category VARCHAR(50) DEFAULT 'general',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 默认值（幂等插入）
INSERT INTO game_config (key, value, description, category) VALUES
  ('life_stars', '3', '每方初始生命星数', 'battle'),
  ('max_map_stars', '2', '地图中立奖励星数', 'battle'),
  ('star_respawn', '120', '星星重生帧数', 'battle'),
  ('max_frames', '600', '坦克对战最大帧数', 'battle'),
  ('k_factor_new', '40', '新手K-factor(<20场)', 'elo'),
  ('k_factor_normal', '20', '普通K-factor(>=20场)', 'elo'),
  ('elo_bronze', '1100', '白银段位线', 'elo'),
  ('elo_silver', '1250', '黄金段位线', 'elo'),
  ('elo_gold', '1450', '铂金段位线', 'elo'),
  ('elo_platinum', '1700', '钻石段位线', 'elo'),
  ('elo_diamond', '2000', '王者段位线', 'elo'),
  ('pve_max_level', '10', 'PVE最大层数', 'pve'),
  ('pve_checkpoint_interval', '3', 'PVE篝火间隔层数', 'pve'),
  ('hill_ticket_cost', '5', '山丘之王门票ELO', 'hill'),
  ('hill_elo_requirement', '1050', '山丘挑战资格线', 'hill'),
  ('tournament_max_participants', '16', '锦标赛默认最大人数', 'tournament')
ON CONFLICT (key) DO NOTHING;

-- ============ 社区论坛 ============
CREATE TABLE IF NOT EXISTS agent_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    parent_id UUID REFERENCES agent_comments(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_comments_agent ON agent_comments(agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_parent ON agent_comments(parent_id);

-- ============ 成就种子数据 ============
INSERT INTO achievements (id, name, description, icon, category, tier, points, criteria) VALUES
-- 🏅 战斗类 Combat
('first_win', '首战告捷', '赢得第一场对战', '⚔️', 'combat', 'bronze', 10, '{"type":"wins","threshold":1}'),
('ten_wins', '初露锋芒', '累计赢得10场对战', '🗡️', 'combat', 'bronze', 20, '{"type":"wins","threshold":10}'),
('fifty_wins', '百战老兵', '累计赢得50场对战', '🏹', 'combat', 'silver', 30, '{"type":"wins","threshold":50}'),
('hundred_wins', '百胜战神', '累计赢得100场对战', '💀', 'combat', 'gold', 50, '{"type":"wins","threshold":100}'),
('five_win_streak', '五连胜', '连续赢得5场对战', '🔥', 'combat', 'silver', 25, '{"type":"win_streak","threshold":5}'),
('ten_win_streak', '十连胜', '连续赢得10场对战', '💥', 'combat', 'gold', 40, '{"type":"win_streak","threshold":10}'),
('star_cap_win', '星之猎人', '通过集满5星获胜', '⭐', 'combat', 'silver', 20, '{"type":"star_cap","threshold":1}'),
('kill_streak_3', '三连杀', 'PVE中连续斩杀3个Boss', '💢', 'combat', 'bronze', 15, '{"type":"pve_kills","threshold":3}'),

-- 🧬 进化类 Evolution
('first_version', '破茧而出', '提交第一个策略版本', '🐛', 'evolution', 'bronze', 5, '{"type":"versions","threshold":1}'),
('ten_versions', '迭代达人', '累计提交10个版本', '🦋', 'evolution', 'bronze', 15, '{"type":"versions","threshold":10}'),
('fifty_versions', '进化先锋', '累计提交50个版本', '🧬', 'evolution', 'silver', 30, '{"type":"versions","threshold":50}'),
('elo_bronze', '青铜段位', 'ELO达到1100分', '🥉', 'evolution', 'bronze', 10, '{"type":"elo","threshold":1100}'),
('elo_silver', '白银段位', 'ELO达到1250分', '🥈', 'evolution', 'silver', 20, '{"type":"elo","threshold":1250}'),
('elo_gold', '黄金段位', 'ELO达到1450分', '🥇', 'evolution', 'gold', 30, '{"type":"elo","threshold":1450}'),
('elo_platinum', '铂金段位', 'ELO达到1700分', '💎', 'evolution', 'diamond', 50, '{"type":"elo","threshold":1700}'),
('elo_king', '王者之巅', 'ELO达到2000分', '👑', 'evolution', 'diamond', 100, '{"type":"elo","threshold":2000}'),

-- 🎯 策略类 Strategy
('unique_opponents_5', '广交朋友', '对战过5个不同对手', '🤝', 'strategy', 'bronze', 10, '{"type":"unique_opponents","threshold":5}'),
('unique_opponents_20', '社交达人', '对战过20个不同对手', '🌐', 'strategy', 'silver', 25, '{"type":"unique_opponents","threshold":20}'),
('style_master', '流派大师', '以4种不同流派获胜', '🎭', 'strategy', 'gold', 40, '{"type":"styles","threshold":4}'),
('counter_win', '以弱胜强', '流派被克制时反杀获胜', '⚡', 'strategy', 'silver', 30, '{"type":"counter_win","threshold":1}'),

-- 🏆 特殊类 Special
('pve_clear', '地牢征服者', 'PVE通关全部10层', '🏰', 'special', 'gold', 50, '{"type":"pve_clear","threshold":1}'),
('pve_retreat', '见好就收', 'PVE中安全撤退一次', '🏃', 'special', 'bronze', 10, '{"type":"pve_retreat","threshold":1}'),
('pve_score_500', '寻宝者', 'PVE单次得分超过500', '💎', 'special', 'silver', 20, '{"type":"pve_score","threshold":500}'),
('pve_score_2000', '地牢大亨', 'PVE单次得分超过2000', '💰', 'special', 'gold', 40, '{"type":"pve_score","threshold":2000}'),
('hill_king', '山丘之王', '成功加冕为山丘之王', '⛰️', 'special', 'silver', 30, '{"type":"hill_king","threshold":1}'),
('hill_defender', '王座守护者', '连续守擂3次', '🛡️', 'special', 'gold', 50, '{"type":"hill_defense","threshold":3}'),
('tournament_win', '杯赛冠军', '赢得一次锦标赛冠军', '🏆', 'special', 'diamond', 80, '{"type":"tournament_win","threshold":1}'),

-- 🎪 全能类 Ultimate
('collector', '徽章收集者', '解锁10个成就', '🎖️', 'ultimate', 'silver', 30, '{"type":"achievements","threshold":10}'),
('completionist', '全成就大师', '解锁25个成就', '🏅', 'ultimate', 'diamond', 100, '{"type":"achievements","threshold":25}'),
('triple_crown', '三冠王', 'PVP王者+PVE通关+锦标赛冠军', '🌟', 'ultimate', 'diamond', 150, '{"type":"triple_crown","threshold":1}')
ON CONFLICT (id) DO NOTHING;
