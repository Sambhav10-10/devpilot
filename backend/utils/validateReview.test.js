import assert from "node:assert/strict";
import test from "node:test";
import { validateReviewOutput } from "./validateReview.js";

const changedLines = new Map([["src/file.js", new Set([12])]]);

test("accepts valid findings on lines in the diff", () => {
  const response = JSON.stringify({
    comments: [{
      file: "src/file.js",
      line: 12,
      severity: "high",
      category: "bug",
      comment: "This value can be null before it is read."
    }]
  });

  const result = validateReviewOutput(response, changedLines);
  assert.equal(result.comments.length, 1);
  assert.equal(result.droppedCommentCount, 0);
});

test("drops findings outside the diff and rejects invalid fields", () => {
  const outsideDiff = JSON.stringify({
    comments: [
      {
        file: "src/file.js",
        line: 13,
        severity: "high",
        category: "bug",
        comment: "This line is not in the diff."
      },
      {
        file: "src/file.js",
        line: "12",
        severity: "high",
        category: "bug",
        comment: "Line must be an integer."
      },
      {
        file: "src/file.js",
        line: 0,
        severity: "high",
        category: "bug",
        comment: "Line must be positive."
      }
    ]
  });
  const invalidSeverity = JSON.stringify({
    comments: [{
      file: "src/file.js",
      line: 12,
      severity: "urgent",
      category: "bug",
      comment: "Invalid severity."
    }]
  });

  const result = validateReviewOutput(outsideDiff, changedLines);
  assert.deepEqual(result.comments, []);
  assert.equal(result.droppedCommentCount, 3);
  assert.throws(() => validateReviewOutput(invalidSeverity, changedLines), /invalid comment/);
});
