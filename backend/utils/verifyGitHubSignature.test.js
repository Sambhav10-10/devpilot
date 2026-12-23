import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { verifyGitHubSignature } from "./verifyGitHubSignature.js";

const secret = "local-test-secret";
const body = Buffer.from('{"action":"opened"}');

function sign(payload) {
  return `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`;
}

test("accepts a valid GitHub SHA-256 signature", () => {
  assert.equal(verifyGitHubSignature(body, sign(body), secret), true);
});

test("rejects a signature when the body has changed", () => {
  assert.equal(verifyGitHubSignature(Buffer.from("{}"), sign(body), secret), false);
});

test("rejects missing and malformed signatures", () => {
  assert.equal(verifyGitHubSignature(body, undefined, secret), false);
  assert.equal(verifyGitHubSignature(body, "sha1=not-a-sha256-signature", secret), false);
});
