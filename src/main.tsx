import React from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const RootComponent =
  location.hash === "#desktop"
    ? (await import("./components/DesktopPanel")).default
    : location.hash === "#capture"
      ? (await import("./components/QuickCapture")).default
      : (await import("./App")).default;

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error?: string }
> {
  state: { error?: string } = {};
  static getDerivedStateFromError(error: Error) {
    return { error: error.message };
  }
  render() {
    if (this.state.error)
      return (
        <main className="fatal">
          <h1>飞历遇到显示问题</h1>
          <p>{this.state.error}</p>
          <button onClick={() => location.reload()}>重新载入</button>
        </main>
      );
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <RootComponent />
  </ErrorBoundary>,
);
