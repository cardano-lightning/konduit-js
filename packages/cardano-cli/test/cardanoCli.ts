import { spawnSync } from "node:child_process";

/** Whether a real `cardano-cli` is on `PATH`; tests that need one skip if not. */
export const noCardanoCli =
  spawnSync("cardano-cli", ["--version"], { stdio: "ignore" }).error !==
  undefined;
