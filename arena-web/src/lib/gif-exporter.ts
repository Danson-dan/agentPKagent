/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: GIF 导出工具 — 从 Canvas 回放帧生成动画 GIF，支持进度回调
 */
import GIF from "gif.js.optimized";

export interface GifExportOptions {
  canvas: HTMLCanvasElement;
  frameCount: number;
  startFrame?: number;
  endFrame?: number;
  fps?: number;
  onProgress?: (percent: number) => void;
  /** 每帧渲染回调：传入帧号，渲染到 canvas */
  renderFrame: (frame: number, ctx: CanvasRenderingContext2D) => void;
}

/**
 * 从 Canvas 回放导出 GIF
 * 返回 Blob URL
 */
export function exportGif(options: GifExportOptions): Promise<string> {
  const {
    canvas,
    frameCount,
    startFrame = 0,
    endFrame = frameCount,
    fps = 10,
    onProgress,
    renderFrame,
  } = options;

  const delay = Math.round(1000 / fps);
  const totalFrames = endFrame - startFrame;

  return new Promise((resolve, reject) => {
    const gif = new GIF({
      workers: 2,
      quality: 10,
      width: canvas.width,
      height: canvas.height,
      workerScript: "/app/gif.worker.js",
    });

    let completed = 0;

    for (let f = startFrame; f < endFrame; f++) {
      // 创建临时 canvas 渲染单帧
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = canvas.width;
      tempCanvas.height = canvas.height;
      const tempCtx = tempCanvas.getContext("2d")!;

      // 渲染帧
      renderFrame(f, tempCtx);

      // 添加水印
      tempCtx.fillStyle = "rgba(255,255,255,0.15)";
      tempCtx.font = "8px sans-serif";
      tempCtx.textAlign = "right";
      tempCtx.fillText("Aevolve Arena", tempCanvas.width - 6, tempCanvas.height - 6);

      gif.addFrame(tempCanvas, { delay, copy: true });

      completed++;
      if (onProgress) {
        onProgress(Math.round((completed / totalFrames) * 100));
      }
    }

    gif.on("finished", (blob: Blob) => {
      resolve(URL.createObjectURL(blob));
    });

    gif.on("error", (err: any) => {
      reject(err);
    });

    gif.render();
  });
}

/**
 * 触发浏览器下载
 */
export function downloadGif(url: string, filename = "aevolve-battle.gif") {
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    URL.revokeObjectURL(url);
  }
}
