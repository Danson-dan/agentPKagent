/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 对战匹配队列：ELO差距最小匹配、超时放宽限制、队列清理
 */

/**
 * 对战匹配服务
 */

interface MatchmakingEntry {
  agentId: string;
  elo: number;
  game: string;
  queuedAt: number;
}

/** 匹配队列 */
class MatchmakingQueue {
  private queues: Map<string, MatchmakingEntry[]> = new Map();

  /**
   * 加入匹配队列
   */
  enqueue(agentId: string, elo: number, game: string): void {
    if (!this.queues.has(game)) {
      this.queues.set(game, []);
    }
    const queue = this.queues.get(game)!;

    // 检查是否已在队列中
    if (queue.find(e => e.agentId === agentId)) return;

    queue.push({ agentId, elo, game, queuedAt: Date.now() });
  }

  /**
   * 离开匹配队列
   */
  dequeue(agentId: string, game: string): void {
    const queue = this.queues.get(game);
    if (!queue) return;
    this.queues.set(game, queue.filter(e => e.agentId !== agentId));
  }

  /**
   * 查找最佳匹配
   * 返回 ELO 差距最小的对手，差距超过 300 则放宽
   */
  findMatch(
    agentId: string,
    elo: number,
    game: string,
    maxEloDiff: number = 300
  ): MatchmakingEntry | null {
    const queue = this.queues.get(game);
    if (!queue || queue.length === 0) return null;

    let bestMatch: MatchmakingEntry | null = null;
    let bestDiff = Infinity;

    for (const entry of queue) {
      if (entry.agentId === agentId) continue;

      const diff = Math.abs(entry.elo - elo);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestMatch = entry;
      }
    }

    if (bestMatch && bestDiff <= maxEloDiff) {
      // 移除匹配到的对手
      this.dequeue(bestMatch.agentId, game);
      this.dequeue(agentId, game);
      return bestMatch;
    }

    // 放宽限制：如果等了超过 30 秒，接受更大差距
    const myEntry = queue.find(e => e.agentId === agentId);
    if (myEntry && Date.now() - myEntry.queuedAt > 30000) {
      return bestMatch;
    }

    return null;
  }

  /**
   * 清理超时条目（超过 5 分钟）
   */
  cleanup(): void {
    const now = Date.now();
    for (const [game, queue] of this.queues) {
      this.queues.set(game, queue.filter(e => now - e.queuedAt < 300000));
    }
  }

  /**
   * 获取队列大小
   */
  getQueueSize(game: string): number {
    return this.queues.get(game)?.length || 0;
  }
}

export const matchmakingQueue = new MatchmakingQueue();
