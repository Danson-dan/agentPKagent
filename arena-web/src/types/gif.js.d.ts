declare module "gif.js.optimized" {
  interface GIFOptions {
    workers?: number;
    quality?: number;
    width?: number;
    height?: number;
    workerScript?: string;
    repeat?: number;
    background?: string;
    transparent?: string | null;
  }

  class GIF {
    constructor(options: GIFOptions);
    addFrame(element: CanvasImageSource | ImageData, options?: { delay?: number; copy?: boolean; dispose?: number }): void;
    on(event: "finished", callback: (blob: Blob) => void): void;
    on(event: "progress", callback: (percent: number) => void): void;
    on(event: "error", callback: (err: any) => void): void;
    render(): void;
    abort(): void;
  }

  export default GIF;
}
