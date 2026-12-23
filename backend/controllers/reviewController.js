import mongoose from "mongoose";
import WebhookDelivery from "../models/WebhookDelivery.js";

const validFeedback = new Set(["accepted", "dismissed"]);

function summarizeComments(comments = []) {
  const categoryCounts = {};
  const feedbackCounts = { pending: 0, accepted: 0, dismissed: 0 };

  for (const comment of comments) {
    categoryCounts[comment.category] = (categoryCounts[comment.category] || 0) + 1;
    feedbackCounts[comment.feedback || "pending"] += 1;
  }

  return { categoryCounts, feedbackCounts };
}

function summarizeAttempts(attempts = []) {
  const summary = {
    attempts: attempts.length,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
    agentLatencyMs: 0,
    droppedCommentCount: 0
  };
  let hasUsage = false;
  let hasEstimatedCost = false;

  for (const attempt of attempts) {
    if (Number.isFinite(attempt.inputTokens)) {
      summary.inputTokens += attempt.inputTokens;
      hasUsage = true;
    }
    if (Number.isFinite(attempt.outputTokens)) {
      summary.outputTokens += attempt.outputTokens;
      hasUsage = true;
    }
    if (Number.isFinite(attempt.totalTokens)) {
      summary.totalTokens += attempt.totalTokens;
    }
    if (Number.isFinite(attempt.estimatedCostUsd)) {
      summary.estimatedCostUsd += attempt.estimatedCostUsd;
      hasEstimatedCost = true;
    }
    summary.agentLatencyMs += attempt.agentLatencyMs || 0;
    summary.droppedCommentCount += attempt.droppedCommentCount || 0;
  }

  if (!hasUsage) {
    summary.inputTokens = null;
    summary.outputTokens = null;
    summary.totalTokens = null;
  }
  if (!hasEstimatedCost) {
    summary.estimatedCostUsd = null;
  }

  return summary;
}

function toReviewHistoryItem(review) {
  const comments = review.reviewComments || [];
  return {
    id: String(review._id),
    repository: review.repository,
    pullRequestNumber: review.pullRequestNumber,
    headSha: review.headSha,
    status: review.queueStatus,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
    commentCount: comments.length,
    ...summarizeComments(comments),
    metrics: summarizeAttempts(review.reviewAttempts)
  };
}

async function getDashboardSummary() {
  const [totalReviews, aggregated] = await Promise.all([
    WebhookDelivery.countDocuments({ queueStatus: "completed" }),
    WebhookDelivery.aggregate([
      { $match: { queueStatus: "completed" } },
      { $unwind: "$reviewComments" },
      {
        $facet: {
          categories: [
            { $group: { _id: "$reviewComments.category", count: { $sum: 1 } } },
            { $sort: { _id: 1 } }
          ],
          feedback: [
            { $group: { _id: "$reviewComments.feedback", count: { $sum: 1 } } }
          ]
        }
      }
    ])
  ]);
  const summary = aggregated[0] || { categories: [], feedback: [] };
  const feedbackCounts = { pending: 0, accepted: 0, dismissed: 0 };

  for (const item of summary.feedback) {
    if (Object.hasOwn(feedbackCounts, item._id)) {
      feedbackCounts[item._id] = item.count;
    }
  }

  return {
    totalReviews,
    categoryCounts: summary.categories.map((item) => ({
      category: item._id,
      count: item.count
    })),
    feedbackCounts
  };
}

export async function getReviewHistory(request, response) {
  const page = Number(request.query.page || 1);
  const limit = Number(request.query.limit || 20);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    return response.status(400).json({ error: "Page and limit must be valid positive integers; limit max is 50." });
  }

  try {
    const [reviews, total, summary] = await Promise.all([
      WebhookDelivery.find()
        .select("repository pullRequestNumber headSha queueStatus createdAt updatedAt reviewAttempts reviewComments")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      WebhookDelivery.countDocuments(),
      getDashboardSummary()
    ]);

    return response.status(200).json({
      reviews: reviews.map(toReviewHistoryItem),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      summary
    });
  } catch (error) {
    console.error(`Could not load review history: ${error.message}`);
    return response.status(500).json({ error: "Could not load review history." });
  }
}

export async function getReviewDetail(request, response) {
  if (!mongoose.Types.ObjectId.isValid(request.params.reviewId)) {
    return response.status(400).json({ error: "Review ID is invalid." });
  }

  try {
    const review = await WebhookDelivery.findById(request.params.reviewId)
      .select("repository pullRequestNumber headSha queueStatus createdAt updatedAt reviewAttempts reviewComments")
      .lean();
    if (!review) {
      return response.status(404).json({ error: "Review was not found." });
    }

    return response.status(200).json({
      review: {
        ...toReviewHistoryItem(review),
        comments: review.reviewComments || [],
        attempts: review.reviewAttempts || []
      }
    });
  } catch (error) {
    console.error(`Could not load review details: ${error.message}`);
    return response.status(500).json({ error: "Could not load review details." });
  }
}

export async function updateReviewFeedback(request, response) {
  const { reviewId, findingId } = request.params;
  const { feedback } = request.body || {};
  if (!mongoose.Types.ObjectId.isValid(reviewId)) {
    return response.status(400).json({ error: "Review ID is invalid." });
  }
  if (!validFeedback.has(feedback)) {
    return response.status(400).json({ error: "Feedback must be accepted or dismissed." });
  }

  try {
    const review = await WebhookDelivery.findOneAndUpdate(
      {
        _id: reviewId,
        queueStatus: "completed",
        "reviewComments.findingId": findingId
      },
      {
        $set: {
          "reviewComments.$.feedback": feedback,
          "reviewComments.$.feedbackUpdatedAt": new Date()
        }
      },
      { new: true }
    ).lean();

    if (!review) {
      return response.status(404).json({ error: "Review finding was not found." });
    }

    const comment = review.reviewComments.find((item) => item.findingId === findingId);
    return response.status(200).json({ comment });
  } catch (error) {
    console.error(`Could not update review feedback: ${error.message}`);
    return response.status(500).json({ error: "Could not update review feedback." });
  }
}
