import assert from "node:assert/strict";
import test from "node:test";
import { chunkDiff } from "./chunkDiff.js";

test("returns consecutive line chunks with a continuation offset", () => {
  const diff = Array.from({ length: 205 }, (_, index) => `line ${index + 1}`).join("\n");
  const first = chunkDiff(diff);
  const second = chunkDiff(diff, first.nextStartLine);

  assert.equal(first.startLine, 1);
  assert.equal(first.endLine, 200);
  assert.equal(first.nextStartLine, 201);
  assert.equal(second.content, "line 201\nline 202\nline 203\nline 204\nline 205");
  assert.equal(second.nextStartLine, null);
});

test("rejects offsets outside the diff", () => {
  assert.throws(() => chunkDiff("one line", 2), /outside the diff/);
});
