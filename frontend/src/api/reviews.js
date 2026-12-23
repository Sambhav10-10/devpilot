import api from "./client.js";

export function getReviewHistory(page = 1) {
  return api.get("/reviews", { params: { page, limit: 10 } });
}

export function getReviewDetail(reviewId) {
  return api.get(`/reviews/${encodeURIComponent(reviewId)}`);
}

export function updateReviewFeedback(reviewId, findingId, feedback) {
  return api.patch(
    `/reviews/${encodeURIComponent(reviewId)}/comments/${encodeURIComponent(findingId)}/feedback`,
    { feedback }
  );
}
