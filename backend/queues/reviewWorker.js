import { Worker } from "bullmq";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { connectToDatabase } from "../config/database.js";
import FailedJob from "../models/FailedJob.js";
import WebhookDelivery from "../models/WebhookDelivery.js";
import { fetchPullRequestDiff, postReviewComments } from "../services/githubService.js";
import { reviewPullRequestDiff } from "../services/geminiService.js";
import { parseDiff } from "../utils/parseDiff.js";
import { redisConnection } from "./redisConnection.js";

const reviewQueueName = "pr-reviews";

async function saveReviewAttempt(delivery, job, metrics) {
  const attempt = job.attemptsMade + 1;
  const attemptMetrics = {
    attempt,
    agentLatencyMs: metrics.agentLatencyMs,
    droppedCommentCount: metrics.droppedCommentCount,
    ...(metrics.usage || {})
  };
  await WebhookDelivery.updateOne(
    {
      _id: delivery._id,
      "reviewAttempts.attempt": { $ne: attempt }
    },
    { $push: { reviewAttempts: attemptMetrics } }
  );
}

function getStoredReviewComments(comments, previousComments) {
  const previousFeedback = new Map(
    previousComments.map((comment) => [
      comment.findingId,
      { feedback: comment.feedback, feedbackUpdatedAt: comment.feedbackUpdatedAt }
    ])
  );

  return comments.map((comment) => {
    const findingId = createHash("sha256")
      .update(JSON.stringify([
        comment.file,
        comment.line,
        comment.severity,
        comment.category,
        comment.comment
      ]))
      .digest("hex");
    const previous = previousFeedback.get(findingId);

    return {
      findingId,
      ...comment,
      feedback: previous?.feedback || "pending",
      feedbackUpdatedAt: previous?.feedbackUpdatedAt
    };
  });
}

async function processReviewJob(job) {
  const delivery = await WebhookDelivery.findOneAndUpdate(
    { deliveryId: job.data.deliveryId, headSha: job.data.headSha },
    { $set: { queueStatus: "processing", queueJobId: job.id } },
    { new: true }
  );

  if (!delivery) {
    throw new Error("Webhook delivery was not found for this review job.");
  }

  const diff = await fetchPullRequestDiff(job.data);
  if (diff === null) {
    await WebhookDelivery.updateOne(
      { _id: delivery._id, queueStatus: "processing" },
      { $set: { queueStatus: "superseded" } }
    );
    return { deliveryId: job.data.deliveryId, superseded: true };
  }

  const changedLines = parseDiff(diff);
  const reviewStartedAt = performance.now();
  const metrics = {
    usage: null,
    droppedCommentCount: 0,
    agentLatencyMs: 0
  };
  let review;
  try {
    review = await reviewPullRequestDiff({
      diff,
      changedLines,
      job: job.data,
      onUsage: (usage) => {
        metrics.usage = usage;
      }
    });
    metrics.droppedCommentCount = review.droppedCommentCount;
    metrics.usage = review.usage || metrics.usage;
  } finally {
    metrics.agentLatencyMs = Math.round(performance.now() - reviewStartedAt);
    await saveReviewAttempt(delivery, job, metrics);
  }

  const reviewComments = getStoredReviewComments(
    review.comments,
    delivery.reviewComments || []
  );
  await WebhookDelivery.updateOne(
    { _id: delivery._id },
    { $set: { reviewComments } }
  );

  await postReviewComments({
    ...job.data,
    comments: review.comments
  });

  await WebhookDelivery.updateOne(
    { _id: delivery._id, queueStatus: "processing" },
    { $set: { queueStatus: "completed" } }
  );

  return { deliveryId: job.data.deliveryId, commentCount: review.comments.length };
}

async function recordFailedJob(job, error) {
  const failure = {
    queueJobId: job.id,
    deliveryId: job.data.deliveryId,
    headSha: job.data.headSha,
    repository: job.data.repository,
    pullRequestNumber: job.data.pullRequestNumber,
    attemptsMade: job.attemptsMade,
    failedReason: error.message
  };

  await FailedJob.updateOne(
    { queueJobId: job.id },
    { $set: failure },
    { upsert: true }
  );
  await WebhookDelivery.updateOne(
    { deliveryId: job.data.deliveryId, headSha: job.data.headSha },
    { $set: { queueStatus: "failed", queueJobId: job.id } }
  );
}

async function startWorker() {
  try {
    await connectToDatabase();

    const worker = new Worker(reviewQueueName, processReviewJob, {
      connection: redisConnection
    });

    worker.on("completed", (job) => {
      console.log(`Completed review queue job ${job.id}.`);
    });

    worker.on("failed", (job, error) => {
      if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) {
        return;
      }

      recordFailedJob(job, error).catch((recordError) => {
        console.error(`Could not save failed review job: ${recordError.message}`);
      });
    });

    worker.on("error", (error) => {
      console.error(`Review worker error: ${error.message}`);
    });

    console.log("Review worker is listening for jobs.");
  } catch (error) {
    console.error(`Failed to start review worker: ${error.message}`);
    process.exitCode = 1;
  }
}

startWorker();
