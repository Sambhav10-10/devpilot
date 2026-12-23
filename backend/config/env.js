const port = Number(process.env.PORT || 3000);
const mongoUri = process.env.MONGODB_URI;
const githubWebhookSecret = process.env.GITHUB_WEBHOOK_SECRET;
const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
const githubAppId = Number(process.env.GITHUB_APP_ID);
const githubPrivateKey = process.env.GITHUB_PRIVATE_KEY?.replace(/\\n/g, "\n");
const geminiApiKey = process.env.GEMINI_API_KEY;
const geminiModel = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const agentMaxIterations = Number(process.env.AGENT_MAX_ITERATIONS || 8);
const geminiInputUsdPerMillionTokens = Number(
  process.env.GEMINI_INPUT_USD_PER_MILLION_TOKENS ?? 0.75
);
const geminiOutputUsdPerMillionTokens = Number(
  process.env.GEMINI_OUTPUT_USD_PER_MILLION_TOKENS ?? 3.75
);
const adminUsername = process.env.ADMIN_USERNAME;
const adminPasswordHash = process.env.ADMIN_PASSWORD_HASH;
const jwtSecret = process.env.JWT_SECRET;
const isProduction = process.env.NODE_ENV === "production";

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid port number.");
}

if (!mongoUri) {
  throw new Error("MONGODB_URI is required.");
}

if (!githubWebhookSecret) {
  throw new Error("GITHUB_WEBHOOK_SECRET is required.");
}

if (!Number.isInteger(githubAppId) || githubAppId < 1) {
  throw new Error("GITHUB_APP_ID must be a positive integer.");
}

if (!githubPrivateKey) {
  throw new Error("GITHUB_PRIVATE_KEY is required.");
}

if (!geminiApiKey) {
  throw new Error("GEMINI_API_KEY is required.");
}

if (!Number.isInteger(agentMaxIterations) || agentMaxIterations < 2 || agentMaxIterations > 12) {
  throw new Error("AGENT_MAX_ITERATIONS must be an integer between 2 and 12.");
}

if (
  !Number.isFinite(geminiInputUsdPerMillionTokens) ||
  geminiInputUsdPerMillionTokens < 0 ||
  !Number.isFinite(geminiOutputUsdPerMillionTokens) ||
  geminiOutputUsdPerMillionTokens < 0
) {
  throw new Error("Gemini token prices must be non-negative numbers.");
}

if (!adminUsername) {
  throw new Error("ADMIN_USERNAME is required.");
}

if (!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(adminPasswordHash || "")) {
  throw new Error("ADMIN_PASSWORD_HASH must be a bcrypt hash.");
}

if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long.");
}

let parsedRedisUrl;
try {
  parsedRedisUrl = new URL(redisUrl);
} catch {
  throw new Error("REDIS_URL must be a valid Redis URL.");
}

if (!["redis:", "rediss:"].includes(parsedRedisUrl.protocol) || !parsedRedisUrl.hostname) {
  throw new Error("REDIS_URL must use the redis:// or rediss:// protocol.");
}

export const env = {
  port,
  mongoUri,
  githubWebhookSecret,
  redisUrl,
  githubAppId,
  githubPrivateKey,
  geminiApiKey,
  geminiModel,
  agentMaxIterations,
  geminiInputUsdPerMillionTokens,
  geminiOutputUsdPerMillionTokens,
  adminUsername,
  adminPasswordHash,
  jwtSecret,
  isProduction
};
