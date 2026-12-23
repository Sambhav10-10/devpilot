import WebhookDelivery from "../models/WebhookDelivery.js";
import { env } from "../config/env.js";
import { enqueueReview } from "../queues/reviewQueue.js";
import { verifyGitHubSignature } from "../utils/verifyGitHubSignature.js";

const supportedActions = new Set(["opened", "synchronize"]);
const enqueueableStatuses = ["received", "enqueue_failed", null];

export async function receiveGitHubWebhook(req, res) {
  if (!Buffer.isBuffer(req.body)) {
    return res.status(415).json({ error: "Expected an application/json body." });
  }

  if (!verifyGitHubSignature(req.body, req.get("x-hub-signature-256"), env.githubWebhookSecret)) {
    return res.status(401).json({ error: "Invalid webhook signature." });
  }

  let payload;
  try {
    payload = JSON.parse(req.body.toString("utf8"));
  } catch {
    return res.status(400).json({ error: "Invalid JSON payload." });
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return res.status(400).json({ error: "Webhook payload must be a JSON object." });
  }

  if (req.get("x-github-event") !== "pull_request" || !supportedActions.has(payload.action)) {
    return res.status(200).json({ status: "ignored" });
  }

  const deliveryId = req.get("x-github-delivery");
  const pullRequestNumber = payload.pull_request?.number;
  const headSha = payload.pull_request?.head?.sha;
  const repository = payload.repository?.full_name;
  const installationId = payload.installation?.id;

  if (
    !deliveryId ||
    !Number.isInteger(pullRequestNumber) ||
    !Number.isInteger(installationId) ||
    installationId < 1 ||
    typeof headSha !== "string" ||
    !headSha ||
    typeof repository !== "string" ||
    !repository
  ) {
    return res.status(400).json({ error: "Pull request payload is missing required fields." });
  }

  let delivery;
  let isDuplicate = false;

  try {
    delivery = await WebhookDelivery.create({
      deliveryId,
      headSha,
      repository,
      pullRequestNumber,
      installationId,
      action: payload.action
    });
  } catch (error) {
    if (error.code !== 11000) {
      console.error(`Could not save GitHub webhook: ${error.message}`);
      return res.status(500).json({ error: "Could not record webhook." });
    }

    try {
      delivery = await WebhookDelivery.findOne({ deliveryId, headSha });
    } catch (lookupError) {
      console.error(`Could not find existing GitHub webhook: ${lookupError.message}`);
      return res.status(500).json({ error: "Could not check webhook delivery." });
    }

    if (!delivery) {
      return res.status(500).json({ error: "Could not find existing webhook delivery." });
    }
    isDuplicate = true;
  }

  if (isDuplicate && !enqueueableStatuses.includes(delivery.queueStatus ?? null)) {
    return res.status(200).json({ status: "duplicate" });
  }

  let enqueueTimeout;
  try {
    const job = await Promise.race([
      enqueueReview(delivery),
      new Promise((resolve, reject) => {
        enqueueTimeout = setTimeout(
          () => reject(new Error("Timed out waiting for Redis to enqueue the review.")),
          5000
        );
      })
    ]);
    await WebhookDelivery.updateOne(
      { _id: delivery._id, queueStatus: { $in: enqueueableStatuses } },
      { $set: { queueStatus: "queued", queueJobId: job.id } }
    );
  } catch (error) {
    await WebhookDelivery.updateOne(
      { _id: delivery._id, queueStatus: { $in: enqueueableStatuses } },
      { $set: { queueStatus: "enqueue_failed" } }
    ).catch((updateError) => {
      console.error(`Could not update webhook queue status: ${updateError.message}`);
    });

    console.error(`Could not enqueue PR review: ${error.message}`);
    return res.status(503).json({ error: "Could not enqueue PR review." });
  } finally {
    clearTimeout(enqueueTimeout);
  }

  return res.status(isDuplicate ? 200 : 202).json({
    status: isDuplicate ? "duplicate" : "queued"
  });
}
