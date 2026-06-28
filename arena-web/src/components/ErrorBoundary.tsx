/**
 * @Author: Danson zheng
 * @Date: 2026-06-28
 * @Description: React 错误边界 — 捕获渲染异常防止白屏，显示友好错误提示并支持重试
 */

import { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: any) {
    console.error("ErrorBoundary 捕获到渲染异常:", error, errorInfo);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="min-h-[200px] flex items-center justify-center">
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-6 text-center max-w-md">
            <div className="text-3xl mb-3">💥</div>
            <div className="text-red-400 font-bold mb-2">页面渲染异常</div>
            <div className="text-red-300/70 text-sm mb-4">
              {this.state.error?.message || "未知错误"}
            </div>
            <button
              onClick={this.handleRetry}
              className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded-lg text-sm transition"
            >
              🔄 重试
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
