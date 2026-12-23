import assert from "node:assert/strict";
import test from "node:test";
import { scoreFindings } from "./evaluationMetrics.js";

test("matches each labeled issue at most once within the line tolerance", () => {
  const knownIssues = [
    { file: "src/a.js", line: 20, category: "bug" },
    { file: "src/a.js", line: 23, category: "bug" },
    { file: "src/b.js", line: 40, category: "performance" }
  ];
  const findings = [
    { file: "src/a.js", line: 22, category: "bug" },
    { file: "src/a.js", line: 19, category: "bug" },
    { file: "src/a.js", line: 20, category: "security" },
    { file: "src/b.js", line: 44, category: "performance" }
  ];

  assert.deepEqual(scoreFindings(knownIssues, findings), {
    knownIssueCount: 3,
    findingCount: 4,
    truePositives: 2,
    falsePositives: 2,
    falseNegatives: 1,
    recall: 2 / 3,
    noiseRate: 0.5
  });
});

test("reports recall as undefined with no labels and zero noise with no findings", () => {
  assert.equal(scoreFindings([], []).recall, null);
  assert.equal(scoreFindings([], []).noiseRate, 0);

  const result = scoreFindings(
    [{ file: "src/a.js", line: 20, category: "bug" }],
    []
  );
  assert.equal(result.recall, 0);
  assert.equal(result.noiseRate, 0);
  assert.equal(result.falseNegatives, 1);
});
