import { createHash } from "node:crypto";
import { Queue } from "bullmq";
import { redisConnection } from "./redisConnection.js";

export const reviewQueueName = "pr-reviews";

export const reviewQueue = new Queue(reviewQueueName, {
  connection: { ...redisConnection, maxRetriesPerRequest: 1 },
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: { age: 86400, count: 1000 }
  }
});

export function enqueueReview(delivery) {
  const jobId = createHash("sha256")
    .update(`${delivery.deliveryId}:${delivery.headSha}`)
    .digest("hex");

  return reviewQueue.add(
    "review-pull-request",
    {
      deliveryId: delivery.deliveryId,
      headSha: delivery.headSha,
      repository: delivery.repository,
      pullRequestNumber: delivery.pullRequestNumber,
      installationId: delivery.installationId
    },
    { jobId }
  );
}
