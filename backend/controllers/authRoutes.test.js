import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";

process.env.PORT = "3000";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/devpilot-test";
process.env.GITHUB_WEBHOOK_SECRET = "test-secret";
process.env.REDIS_URL = "redis://127.0.0.1:6379";
process.env.GITHUB_APP_ID = "123";
process.env.GITHUB_PRIVATE_KEY = "test-private-key";
process.env.GEMINI_API_KEY = "test-api-key";
process.env.ADMIN_USERNAME = "test-admin";
process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash("test-password", 4);
process.env.JWT_SECRET = "test-jwt-secret-that-is-long-enough-123456";
process.env.NODE_ENV = "test";

const { default: app } = await import("../app.js");
const { reviewQueue } = await import("../queues/reviewQueue.js");
await reviewQueue.close();

test("keeps health and webhooks public, protects API routes, and authenticates the admin", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);

    const protectedHealth = await fetch(`${baseUrl}/api/health`);
    assert.equal(protectedHealth.status, 401);
    assert.equal(protectedHealth.headers.get("cache-control"), "no-store");

    const protectedReviews = await fetch(`${baseUrl}/api/reviews`);
    assert.equal(protectedReviews.status, 401);

    const protectedUnknownRoute = await fetch(`${baseUrl}/api/not-a-route`);
    assert.equal(protectedUnknownRoute.status, 401);

    const webhook = await fetch(`${baseUrl}/webhooks/github`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
    assert.equal(webhook.status, 401);
    assert.match((await webhook.json()).error, /webhook signature/);

    const rejectedLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "wrong", password: "test-password" })
    });
    assert.equal(rejectedLogin.status, 401);

    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "test-admin", password: "test-password" })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    assert.match(login.headers.get("set-cookie"), /HttpOnly/i);
    assert.match(login.headers.get("set-cookie"), /SameSite=Strict/i);

    const currentAdmin = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie }
    });
    assert.equal(currentAdmin.status, 200);
    assert.deepEqual((await currentAdmin.json()).admin, { username: "test-admin" });

    const authenticatedHealth = await fetch(`${baseUrl}/api/health`, {
      headers: { cookie }
    });
    assert.equal(authenticatedHealth.status, 200);

    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { cookie }
    });
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get("set-cookie"), /Expires=/i);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
