import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getReviewHistory } from "../api/reviews.js";
import CategoryChart from "../components/CategoryChart.jsx";

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function formatCost(value) {
  return value === null || value === undefined ? "—" : `$${value.toFixed(6)}`;
}

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getReviewHistory(page)
      .then((response) => {
        if (active) {
          setData(response.data);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.error || "Could not load review history.");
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
  }, [page]);

  const summary = data?.summary;
  const feedback = summary?.feedbackCounts || { accepted: 0, dismissed: 0, pending: 0 };

  return (
    <main className="dashboard-page">
      <section className="page-heading">
        <div>
          <p className="eyebrow">PULL REQUEST QUALITY</p>
          <h1>Review dashboard</h1>
          <p className="muted">A clear view of DevPilot’s findings and your feedback.</p>
        </div>
        <span className="live-indicator"><span /> Review data</span>
      </section>

      <section className="stat-grid" aria-label="Review summary">
        <article className="stat-card">
          <span className="stat-label">Completed reviews</span>
          <strong>{summary?.totalReviews ?? "—"}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Accepted suggestions</span>
          <strong>{feedback.accepted}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Dismissed suggestions</span>
          <strong>{feedback.dismissed}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Awaiting feedback</span>
          <strong>{feedback.pending}</strong>
        </article>
      </section>

      <CategoryChart categoryCounts={summary?.categoryCounts} />

      <section className="panel history-panel">
        <div className="panel-heading history-heading">
          <div>
            <p className="eyebrow">RECENT ACTIVITY</p>
            <h2>Review history</h2>
          </div>
          {data && (
            <span className="muted">
              {data.pagination.total} {data.pagination.total === 1 ? "review" : "reviews"}
            </span>
          )}
        </div>

        {loading && <p className="empty-state">Loading reviews…</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {!loading && !error && data?.reviews.length === 0 && (
          <p className="empty-state">No pull request reviews yet. New reviews will appear here.</p>
        )}
        {!loading && !error && data?.reviews.length > 0 && (
          <div className="review-list">
            {data.reviews.map((review) => (
              <Link className="review-row" key={review.id} to={`/reviews/${review.id}`}>
                <div className="review-row-main">
                  <span className={`status-dot status-${review.status}`} />
                  <div>
                    <strong>{review.repository} <span className="pr-number">#{review.pullRequestNumber}</span></strong>
                    <span className="review-date">{formatDate(review.createdAt)}</span>
                  </div>
                </div>
                <div className="review-row-stats">
                  <span>{review.commentCount} {review.commentCount === 1 ? "finding" : "findings"}</span>
                  <span>{formatCost(review.metrics.estimatedCostUsd)}</span>
                  <span className={`status-label status-label-${review.status}`}>
                    {review.status.replaceAll("_", " ")}
                  </span>
                  <span className="row-arrow" aria-hidden="true">→</span>
                </div>
              </Link>
            ))}
          </div>
        )}

        {data?.pagination.totalPages > 1 && (
          <div className="pagination">
            <button
              className="button button-outline"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => current - 1)}
              type="button"
            >
              Previous
            </button>
            <span>Page {page} of {data.pagination.totalPages}</span>
            <button
              className="button button-outline"
              disabled={page >= data.pagination.totalPages || loading}
              onClick={() => setPage((current) => current + 1)}
              type="button"
            >
              Next
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
