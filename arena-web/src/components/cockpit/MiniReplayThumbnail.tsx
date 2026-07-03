/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: 迷你回放缩略图 — Canvas 160×120，hover 自动播放
 */
import { useRef, useEffect, useState } from "react";
import { drawTankBattle } from "../replay";

interface Props {
  replayData: any;
  game?: string;
}

export default function MiniReplayThumbnail({ replayData, game }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hovering, setHovering] = useState(false);
  const frameRef = useRef(0);
  const animRef = useRef<number>(0);

  const maxFrames = replayData?.durationFrames || replayData?.duration_frames || 600;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !replayData) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (hovering) {
      let lastTime = 0;
      const animate = (time: number) => {
        if (time - lastTime > 250) { // ~4fps
          frameRef.current = (frameRef.current + 1) % maxFrames;
          ctx.clearRect(0, 0, 160, 120);
          ctx.save();
          ctx.scale(0.5, 0.5); // 缩放到迷你尺寸
          if (game === "gomoku") {
            // 五子棋暂用静态占位
            ctx.fillStyle = "#333";
            ctx.fillRect(0, 0, 320, 240);
            ctx.fillStyle = "#666";
            ctx.font = "12px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("Gomoku Replay", 160, 120);
          } else {
            drawTankBattle(ctx, replayData, frameRef.current);
          }
          ctx.restore();
          lastTime = time;
        }
        animRef.current = requestAnimationFrame(animate);
      };
      animRef.current = requestAnimationFrame(animate);
    } else {
      // 静态封面：渲染第0帧
      ctx.clearRect(0, 0, 160, 120);
      ctx.save();
      ctx.scale(0.5, 0.5);
      if (game === "gomoku") {
        ctx.fillStyle = "#333";
        ctx.fillRect(0, 0, 320, 240);
        ctx.fillStyle = "#666";
        ctx.font = "12px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Gomoku Replay", 160, 120);
      } else {
        drawTankBattle(ctx, replayData, 0);
      }
      ctx.restore();
      frameRef.current = 0;
    }

    return () => cancelAnimationFrame(animRef.current);
  }, [hovering, replayData, game, maxFrames]);

  if (!replayData) {
    return (
      <div className="w-[160px] h-[120px] rounded-lg bg-white/5 flex items-center justify-center text-gray-600 text-xs">
        No replay
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      width={160}
      height={120}
      className="rounded-lg border border-white/10 cursor-pointer transition hover:border-indigo-500/50"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    />
  );
}
