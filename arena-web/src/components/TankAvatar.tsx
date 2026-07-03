/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: 像素坦克头像 — Canvas 渲染，匹配对战引擎的像素画风
 */
import { useRef, useEffect } from "react";

export interface TankAppearance {
  bodyColor: string;    // 车身主色
  bodyAlt: string;      // 车身渐变副色
  treadColor: string;   // 履带色
  barrelColor: string;  // 炮管色
  hasShield: boolean;   // 护盾光环
  size?: number;
}

const PRESETS: TankAppearance[] = [
  { bodyColor: "#2563eb", bodyAlt: "#1d4ed8", treadColor: "#1a1a2e", barrelColor: "#e0e0e0", hasShield: false },
  { bodyColor: "#dc2626", bodyAlt: "#b91c1c", treadColor: "#1a1a1a", barrelColor: "#d4d4d4", hasShield: false },
  { bodyColor: "#16a34a", bodyAlt: "#15803d", treadColor: "#1a1a1a", barrelColor: "#e5e5e5", hasShield: false },
  { bodyColor: "#ca8a04", bodyAlt: "#a16207", treadColor: "#1c1917", barrelColor: "#d6d3d1", hasShield: false },
  { bodyColor: "#9333ea", bodyAlt: "#7e22ce", treadColor: "#1a1a2e", barrelColor: "#e0e0e0", hasShield: false },
  { bodyColor: "#0891b2", bodyAlt: "#0e7490", treadColor: "#18181b", barrelColor: "#d4d4d4", hasShield: false },
  { bodyColor: "#e11d48", bodyAlt: "#be123c", treadColor: "#1c1917", barrelColor: "#e7e5e4", hasShield: false },
  { bodyColor: "#ea580c", bodyAlt: "#c2410c", treadColor: "#1c1917", barrelColor: "#d6d3d1", hasShield: false },
  // 带护盾的特殊坦克
  { bodyColor: "#2563eb", bodyAlt: "#1e40af", treadColor: "#111827", barrelColor: "#f0f0f0", hasShield: true },
  { bodyColor: "#dc2626", bodyAlt: "#991b1b", treadColor: "#111827", barrelColor: "#f0f0f0", hasShield: true },
  { bodyColor: "#f59e0b", bodyAlt: "#d97706", treadColor: "#1c1917", barrelColor: "#e5e5e5", hasShield: true },
  { bodyColor: "#8b5cf6", bodyAlt: "#6d28d9", treadColor: "#111827", barrelColor: "#e0e0e0", hasShield: true },
];

/** 获取所有预设外观 */
export function getTankPresets(): TankAppearance[] {
  return PRESETS;
}

/** 获取默认外观 */
export function getDefaultTank(): TankAppearance {
  return PRESETS[0];
}

/** 根据索引获取外观 */
export function getTankPreset(index: number): TankAppearance {
  return PRESETS[index % PRESETS.length];
}

/**
 * 像素坦克 Canvas 渲染组件
 */
export function TankAvatar({ appearance, size = 48 }: { appearance: TankAppearance; size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const s = size;
    canvas.width = s;
    canvas.height = s;
    ctx.imageSmoothingEnabled = false;

    const cx = s / 2, cy = s / 2;
    const r = s / 3.2; // 车身半径

    // 背景透明
    ctx.clearRect(0, 0, s, s);

    // 阴影
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(cx - r + 2, cy - r + 2, r * 2, r * 2);

    // 车身渐变
    const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    grad.addColorStop(0, appearance.bodyColor);
    grad.addColorStop(0.5, appearance.bodyAlt);
    grad.addColorStop(1, appearance.bodyColor);
    ctx.fillStyle = grad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    // 履带（上下两条暗色带）
    ctx.fillStyle = appearance.treadColor;
    const treadH = Math.max(2, r / 5);
    ctx.fillRect(cx - r, cy - r, r * 2, treadH);
    ctx.fillRect(cx - r, cy + r - treadH, r * 2, treadH);

    // 履带锯齿纹理
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    for (let i = 0; i < r * 2; i += 3) {
      ctx.fillRect(cx - r + i, cy - r, 2, treadH);
      ctx.fillRect(cx - r + i, cy + r - treadH, 2, treadH);
    }

    // 炮管（向右）
    ctx.fillStyle = appearance.barrelColor;
    const barrelW = Math.max(2, r / 3);
    const barrelL = r * 0.9;
    ctx.fillRect(cx + r - 2, cy - barrelW / 2, barrelL, barrelW);
    // 炮管高光
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.fillRect(cx + r - 2, cy - barrelW / 2, barrelL, barrelW / 2);

    // 炮塔（小方块在车身上方）
    ctx.fillStyle = appearance.bodyAlt;
    const turretW = r * 0.8, turretH = r * 0.5;
    ctx.fillRect(cx - turretW / 2, cy - r - turretH + 3, turretW, turretH);
    // 炮塔高光
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(cx - turretW / 2, cy - r - turretH + 3, turretW, turretH / 2);

    // 护盾光环
    if (appearance.hasShield) {
      ctx.strokeStyle = "#60a5fa";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      // 内环
      ctx.strokeStyle = "rgba(96,165,250,0.4)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 高光点
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }, [appearance, size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className="rounded-lg"
      style={{ imageRendering: "pixelated" }}
    />
  );
}
