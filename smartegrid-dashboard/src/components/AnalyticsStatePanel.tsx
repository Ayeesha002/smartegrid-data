import type { ReactNode } from "react";
import type { AnalyticsViewState } from "../analytics/presentation";
import { analyticsStateLabel } from "../analytics/presentation";

export function AnalyticsStatePanel<T>({
  title,
  state,
  render,
}: {
  title: string;
  state: AnalyticsViewState<T>;
  render?: (data: T) => ReactNode;
}) {
  if (state.status === "available") {
    return (
      <section className="panel">
        <h2>{title}</h2>
        {render?.(state.data)}
      </section>
    );
  }

  return (
    <section className="panel analytics-state" aria-live="polite">
      <h2>{title}</h2>
      <p className={state.status === "error" ? "errors" : "notice"}>
        {analyticsStateLabel(state)}
      </p>
    </section>
  );
}
