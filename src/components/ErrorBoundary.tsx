import { InlineNotification, Button } from "@carbon/react";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  title?: string;
  compact?: boolean;
  resetKey?: string | number | null;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Jobshop Desk] Render error caught by boundary:", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    const message = this.state.error.message || "Unexpected rendering error";

    if (this.props.compact) {
      return (
        <div className="js-stack" style={{ gap: "0.5rem" }}>
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title={this.props.title || "Component failed to render"}
            subtitle={message}
          />
          <div>
            <Button kind="ghost" size="sm" onClick={this.handleReset}>
              Retry
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div style={{ padding: "1.5rem", maxWidth: "42rem" }} className="js-stack">
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title={this.props.title || "Something went wrong"}
          subtitle={message}
        />
        <div className="js-row">
          <Button kind="primary" size="sm" onClick={this.handleReset}>
            Try again
          </Button>
          <Button kind="secondary" size="sm" onClick={() => window.location.reload()}>
            Reload page
          </Button>
        </div>
      </div>
    );
  }
}
