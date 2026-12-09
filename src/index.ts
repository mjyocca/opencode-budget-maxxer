import { Plugin } from "@opencode/plugin";
import { PLUGIN_ID } from "./lib/core/constants.ts";
import { setupBudgetServer } from "./server/setup.ts";

export default Plugin.define({
  id: PLUGIN_ID,
  setup: setupBudgetServer,
});
