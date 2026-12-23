import assert from "node:assert/strict";
import test from "node:test";
import { lintJavaScript } from "./lintJavaScript.js";

test("reports JavaScript errors without loading repository configuration", async () => {
  const result = await lintJavaScript("missingFunction();", "src/example.js");

  assert.equal(result.errorCount, 1);
  assert.equal(result.messages[0].ruleId, "no-undef");
});
