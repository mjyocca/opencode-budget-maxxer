/** @jsxImportSource @opentui/solid */

import { TextAttributes } from "@opentui/core";
import { Show } from "solid-js";
import type { GoRateLimit, GoWindow } from "../../providers/opencode-go/go.types.ts";
import {
  barColor,
  buildBar,
  formatDuration,
  safePercent,
  type QuotaTheme,
} from "./quota-visuals.ts";

export function GoQuota(props: { data: GoRateLimit; theme: QuotaTheme }) {
  const renderWindow = (label: string, value: GoWindow | null) => (
    <Show when={value} keyed fallback={<box height={0}></box>}>
      {(window: GoWindow) => (
        <>
          <text attributes={TextAttributes.BOLD} fg={props.theme.text.base}>
            {"\n"}
            {label}{window.limited ? " · limited" : ""}
          </text>
          <text fg={barColor(safePercent(window.usagePercent), props.theme)}>
            {buildBar(safePercent(window.usagePercent))}
          </text>
          <text fg={props.theme.text.base}>{safePercent(window.usagePercent)}%</text>
          <text fg={props.theme.text.base}>{formatDuration(window.resetInSec)}</text>
        </>
      )}
    </Show>
  );

  return (
    <box flexDirection="column">
      <text attributes={TextAttributes.DIM} fg={props.theme.text.muted}>OpenCode Go</text>
      {renderWindow("Daily", props.data.rolling5h)}
      {renderWindow("Weekly", props.data.weekly)}
      {renderWindow("Monthly", props.data.monthly)}
    </box>
  );
}
