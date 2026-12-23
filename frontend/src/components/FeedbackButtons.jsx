export default function FeedbackButtons({ feedback, disabled, onChange }) {
  return (
    <div className="feedback-actions">
      <button
        className={`button ${feedback === "accepted" ? "button-accepted" : "button-outline"}`}
        disabled={disabled || feedback === "accepted"}
        onClick={() => onChange("accepted")}
        type="button"
      >
        {feedback === "accepted" ? "Accepted" : "Accept"}
      </button>
      <button
        className={`button ${feedback === "dismissed" ? "button-dismissed" : "button-outline"}`}
        disabled={disabled || feedback === "dismissed"}
        onClick={() => onChange("dismissed")}
        type="button"
      >
        {feedback === "dismissed" ? "Dismissed" : "Dismiss"}
      </button>
    </div>
  );
}
