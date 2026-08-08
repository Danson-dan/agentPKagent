/**
 * @Author: Danson zheng
 * @Date: 2026-08-07
 * @Description: 坦克对战 Worker 线程入口 - 在独立线程跑 runTankBattleDirect，
 *               bot 死循环阻塞 worker 而非主进程，主线程超时 worker.terminate() 强制终止。
 *               供 game-loop.runTankBattle 调度，me 对象在 worker 内部正常工作不跨线程。
 */
import { parentPort, workerData } from "worker_threads";
import { runTankBattleDirect } from "./game-loop";
import type { MatchConfig, MatchReplay } from "./types";

(async () => {
  try {
    const replay = await runTankBattleDirect(workerData as MatchConfig);
    (parentPort as any)?.postMessage({ type: "done", replay } as { type: "done"; replay: MatchReplay });
  } catch (e: any) {
    (parentPort as any)?.postMessage({ type: "error", error: String(e?.message || e) });
  }
})();
