import { env } from "../config/env.js";

const redisUrl = new URL(env.redisUrl);

export const redisConnection = {
  host: redisUrl.hostname,
  port: Number(redisUrl.port || 6379),
  maxRetriesPerRequest: null
};

if (redisUrl.username) {
  redisConnection.username = decodeURIComponent(redisUrl.username);
}

if (redisUrl.password) {
  redisConnection.password = decodeURIComponent(redisUrl.password);
}

if (redisUrl.protocol === "rediss:") {
  redisConnection.tls = {};
}
