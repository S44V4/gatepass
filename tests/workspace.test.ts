import { expect, test } from "vitest";
import web from "../apps/web/package.json";
import reconcile from "../packages/reconcile/package.json";
import tickets from "../packages/tickets/package.json";
import config from "../tsconfig.json";

test("scaffold includes the three private Gatepass workspaces and strict types", () => {
  const workspaces = [web, reconcile, tickets];
  expect(workspaces.map((workspace) => workspace.name)).toEqual([
    "@gatepass/web",
    "@gatepass/reconcile",
    "@gatepass/tickets",
  ]);
  expect(workspaces.every((workspace) => workspace.private)).toBe(true);
  expect(config.compilerOptions.strict).toBe(true);
});
