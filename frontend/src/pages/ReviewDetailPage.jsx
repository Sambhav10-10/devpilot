import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getReviewDetail, updateReviewFeedback } from "../api/reviews.js";
import FeedbackButtons from "../components/FeedbackButtons.jsx";

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function formatCost(value) {
  return value === null || value === undefined ? "Not available" : `$${value.toFixed(6)}`;
}

export default function ReviewDetailPage() {
  const { reviewId } = useParams();
  const [review, setReview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedbackError, setFeedbackError] = useState("");
  const [updatingFinding, setUpdatingFinding] = useState("");

  useEffect(() => {
    let active = true;
    getReviewDetail(reviewId)
      .then((response) => {
        if (active) {
          setReview(response.data.review);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.error || "Could not load this review.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [reviewId]);

  const handleFeedback = useCallback(async (findingId, feedback) => {
    setUpdatingFinding(findingId);
    setFeedbackError("");
    try {
      const response = await updateReviewFeedback(reviewId, findingId, feedback);
      setReview((current) => ({
        ...current,
        comments: current.comments.map((comment) =>
          comment.findingId === findingId ? response.data.comment : comment
        )
      }));
    } catch (requestError) {
      setFeedbackError(
        requestError.response?.data?.error || "Could not save your feedback. Try again."
      );
    } finally {
      setUpdatingFinding("");
    }
  }, [reviewId]);

  if (loading) {
    return <main className="page-state">Loading review…</main>;
  }
  if (error) {
    return <main className="page-state error-state">{error}</main>;
  }
  if (!review) {
    return null;
  }

  const metrics = review.metrics;

  return (
    <main className="dashboard-page detail-page">
      <Link className="back-link" to="/">← Review history</Link>
      <section className="page-heading detail-heading">
        <div>
          <p className="eyebrow">PULL REQUEST REVIEW</p>
          <h1>{review.repository} <span className="pr-number">#{review.pullRequestNumber}</span></h1>
          <p className="muted">
            Head {review.headSha.slice(0, 10)} · received {formatDate(review.createdAt)}
          </p>
        </div>
        <span className={`status-label status-label-${review.status}`}>
          {review.status.replaceAll("_", " ")}
        </span>
      </section>

      <section className="detail-stats">
        <article className="stat-card">
          <span className="stat-label">Findings</span>
          <strong>{review.commentCount}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Estimated cost</span>
          <strong>{formatCost(metrics.estimatedCostUsd)}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Agent latency</span>
          <strong>{metrics.agentLatencyMs} ms</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Tokens</span>
          <strong>{metrics.totalTokens?.toLocaleString() ?? "—"}</strong>
        </article>
      </section>

      {review.status !== "completed" && (
        <div className="notice">
          This review is {review.status.replaceAll("_", " ")}. Findings will appear once it completes.
        </div>
      )}
      {feedbackError && <p className="form-error" role="alert">{feedbackError}</p>}

      <section className="findings-section">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">SUGGESTIONS</p>
            <h2>Review findings</h2>
          </div>
          <span className="muted">{metrics.attempts} agent {metrics.attempts === 1 ? "attempt" : "attempts"}</span>
        </div>

        {review.comments.length === 0 ? (
          <div className="panel empty-state">No findings were reported for this pull request.</div>
        ) : (
          <div className="finding-list">
            {review.comments.map((comment) => (
              <article className="panel finding-card" key={comment.findingId}>
                <div className="finding-heading">
                  <div className="finding-tags">
                    <span className={`severity severity-${comment.severity}`}>{comment.severity}</span>
                    <span className="category-tag">{comment.category}</span>
                    <code>{comment.file}:{comment.line}</code>
                  </div>
                  <FeedbackButtons
                    disabled={updatingFinding === comment.findingId}
                    feedback={comment.feedback}
                    onChange={(feedback) => handleFeedback(comment.findingId, feedback)}
                  />
                </div>
                <p className="finding-comment">{comment.comment}</p>
                {comment.feedbackUpdatedAt && (
                  <span className="feedback-date">Feedback updated {formatDate(comment.feedbackUpdatedAt)}</span>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
