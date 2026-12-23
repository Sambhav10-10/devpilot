import assert from "node:assert/strict";
import test from "node:test";
import { parseDiff } from "./parseDiff.js";

test("tracks new-side lines across additions, removals, and hunks", () => {
  const diff = [
    "diff --git a/src/file.js b/src/file.js",
    "--- a/src/file.js",
    "+++ b/src/file.js",
    "@@ -4,3 +4,4 @@",
    " keep();",
    "-old();",
    "+new();",
    " next();",
    "@@ -20,1 +21,1 @@",
    "-before();",
    "+after();"
  ].join("\n");

  const lines = parseDiff(diff).get("src/file.js");
  assert.deepEqual([...lines], [4, 5, 6, 21]);
});
