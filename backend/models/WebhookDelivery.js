import mongoose from "mongoose";

const reviewAttemptSchema = new mongoose.Schema(
  {
    attempt: { type: Number, required: true, min: 1 },
    inputTokens: { type: Number, min: 0 },
    outputTokens: { type: Number, min: 0 },
    totalTokens: { type: Number, min: 0 },
    estimatedCostUsd: { type: Number, min: 0 },
    agentLatencyMs: { type: Number, required: true, min: 0 },
    droppedCommentCount: { type: Number, required: true, min: 0 }
  },
  { _id: false }
);

const reviewCommentSchema = new mongoose.Schema(
  {
    findingId: { type: String, required: true },
    file: { type: String, required: true },
    line: { type: Number, required: true, min: 1 },
    severity: {
      type: String,
      enum: ["critical", "high", "medium", "low"],
      required: true
    },
    category: {
      type: String,
      enum: ["bug", "security", "performance", "maintainability", "style"],
      required: true
    },
    comment: { type: String, required: true },
    feedback: {
      type: String,
      enum: ["pending", "accepted", "dismissed"],
      default: "pending"
    },
    feedbackUpdatedAt: { type: Date }
  },
  { _id: false }
);

const webhookDeliverySchema = new mongoose.Schema(
  {
    deliveryId: { type: String, required: true },
    headSha: { type: String, required: true },
    repository: { type: String, required: true },
    pullRequestNumber: { type: Number, required: true },
    installationId: { type: Number, required: true },
    action: { type: String, required: true },
    queueStatus: {
      type: String,
      enum: [
        "received",
        "queued",
        "processing",
        "completed",
        "superseded",
        "failed",
        "enqueue_failed"
      ],
      default: "received"
    },
    queueJobId: { type: String },
    reviewAttempts: { type: [reviewAttemptSchema], default: [] },
    reviewComments: { type: [reviewCommentSchema], default: [] }
  },
  { timestamps: true }
);

webhookDeliverySchema.index({ deliveryId: 1, headSha: 1 }, { unique: true });

export default mongoose.model("WebhookDelivery", webhookDeliverySchema);
