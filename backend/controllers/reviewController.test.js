import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import WebhookDelivery from "../models/WebhookDelivery.js";
import {
  getReviewHistory,
  updateReviewFeedback
} from "./reviewController.js";

function createResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test("returns review summaries and saves accepted or dismissed feedback", async () => {
  const originalFind = WebhookDelivery.find;
  const originalCountDocuments = WebhookDelivery.countDocuments;
  const originalAggregate = WebhookDelivery.aggregate;
  const originalFindOneAndUpdate = WebhookDelivery.findOneAndUpdate;
  const reviewId = new mongoose.Types.ObjectId();
  const review = {
    _id: reviewId,
    repository: "owner/repo",
    pullRequestNumber: 8,
    headSha: "a".repeat(40),
    queueStatus: "completed",
    createdAt: new Date("2026-01-02T03:04:05.000Z"),
    updatedAt: new Date("2026-01-02T03:05:05.000Z"),
    reviewAttempts: [{
      attempt: 1,
      inputTokens: 100,
      outputTokens: 20,
      totalTokens: 120,
      estimatedCostUsd: 0.00015,
      agentLatencyMs: 250,
      droppedCommentCount: 1
    }],
    reviewComments: [{
      findingId: "finding-1",
      file: "src/app.js",
      line: 12,
      severity: "high",
      category: "bug",
      comment: "This value may be undefined.",
      feedback: "pending"
    }]
  };

  try {
    const query = {
      select() { return this; },
      sort() { return this; },
      skip() { return this; },
      limit() { return this; },
      lean: async () => [review]
    };
    WebhookDelivery.find = () => query;
    WebhookDelivery.countDocuments = async (filter) =>
      filter?.queueStatus === "completed" ? 1 : 1;
    WebhookDelivery.aggregate = async () => [{
      categories: [{ _id: "bug", count: 1 }],
      feedback: [{ _id: "pending", count: 1 }]
    }];

    const historyResponse = createResponse();
    await getReviewHistory({ query: { page: "1", limit: "10" } }, historyResponse);
    assert.equal(historyResponse.statusCode, 200);
    assert.equal(historyResponse.body.reviews[0].metrics.inputTokens, 100);
    assert.deepEqual(historyResponse.body.summary.categoryCounts, [
      { category: "bug", count: 1 }
    ]);

    let updateFilter;
    let updateDocument;
    WebhookDelivery.findOneAndUpdate = (filter, update) => {
      updateFilter = filter;
      updateDocument = update;
      return {
        lean: async () => ({
          ...review,
          reviewComments: [{
            ...review.reviewComments[0],
            feedback: "accepted",
            feedbackUpdatedAt: new Date()
          }]
        })
      };
    };

    const feedbackResponse = createResponse();
    await updateReviewFeedback({
      params: { reviewId: String(reviewId), findingId: "finding-1" },
      body: { feedback: "accepted" }
    }, feedbackResponse);
    assert.equal(feedbackResponse.statusCode, 200);
    assert.equal(feedbackResponse.body.comment.feedback, "accepted");
    assert.equal(updateFilter["reviewComments.findingId"], "finding-1");
    assert.equal(updateDocument.$set["reviewComments.$.feedback"], "accepted");
  } finally {
    WebhookDelivery.find = originalFind;
    WebhookDelivery.countDocuments = originalCountDocuments;
    WebhookDelivery.aggregate = originalAggregate;
    WebhookDelivery.findOneAndUpdate = originalFindOneAndUpdate;
  }
});
