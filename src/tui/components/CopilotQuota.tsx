/** @jsxImportSource @opentui/solid */

import { TextAttributes } from "@opentui/core";
import { Show } from "solid-js";
import type { CopilotUsage, CopilotQuotaSnapshot } from "../../providers/copilot/copilot.types.ts";
import {
  barColor,
  buildBar,
  safePercent,
  type QuotaTheme,
} from "./quota-visuals.ts";

export function CopilotQuota(props: { data: CopilotUsage; theme: QuotaTheme }) {
  const percentUsed = () => {
    if (props.data.unlimited || !props.data.premiumInteractions) return 0;
    return 100 - safePercent(props.data.premiumInteractions.percent_remaining);
  };

  return (
    <box flexDirection="column">
      <text attributes={TextAttributes.DIM} fg={props.theme.text.muted}>GitHub Copilot</text>
      <Show
        when={!props.data.unlimited && props.data.premiumInteractions}
        keyed
        fallback={<box height={0}></box>}
      >
        {(premium: CopilotQuotaSnapshot) => (
          <>
            <text attributes={TextAttributes.BOLD} fg={props.theme.text.base}>
              {"\n"}
              Monthly
            </text>
            <text fg={barColor(safePercent(percentUsed()), props.theme)}>
              {buildBar(percentUsed())}
            </text>
            <text fg={props.theme.text.base}>{percentUsed()}%</text>
            <text fg={props.theme.text.base}>
              {premium.remaining}/{premium.entitlement}
            </text>
          </>
        )}
      </Show>
      <Show when={props.data.unlimited} fallback={<box height={0}></box>}>
        <text fg={props.theme.text.feedback.success.base}>{"\n"} Unlimited</text>
      </Show>
    </box>
  );
}
