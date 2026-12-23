const severities = new Set(["critical", "high", "medium", "low"]);
const categories = new Set([
  "bug",
  "security",
  "performance",
  "maintainability",
  "style"
]);

export const reviewResponseSchema = {
  type: "object",
  properties: {
    comments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          file: { type: "string" },
          line: { type: "integer" },
          severity: { type: "string", enum: [...severities] },
          category: { type: "string", enum: [...categories] },
          comment: { type: "string" }
        },
        required: ["file", "line", "severity", "category", "comment"]
      }
    }
  },
  required: ["comments"]
};

export function validateReviewOutput(responseText, changedLines) {
  let output;

  const cleanedText = responseText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    output = JSON.parse(cleanedText);
  } catch (error) {
    console.error("JSON parse error:", error.message);
    throw new Error("Gemini returned invalid JSON.");
  }

  if (!output || typeof output !== "object" || !Array.isArray(output.comments)) {
    throw new Error("Gemini response must contain a comments array.");
  }

  const comments = [];
  let droppedCommentCount = 0;

  for (const [index, comment] of output.comments.entries()) {
    if (
      !comment ||
      typeof comment.file !== "string" ||
      !Number.isInteger(comment.line) ||
      comment.line < 1 ||
      !changedLines.get(comment.file)?.has(comment.line)
    ) {
      droppedCommentCount += 1;
      continue;
    }

    if (
      !severities.has(comment.severity) ||
      !categories.has(comment.category) ||
      typeof comment.comment !== "string" ||
      !comment.comment.trim()
    ) {
      throw new Error(`Gemini returned an invalid comment at index ${index}.`);
    }

    comments.push({
      file: comment.file,
      line: comment.line,
      severity: comment.severity,
      category: comment.category,
      comment: comment.comment.trim()
    });
  }

  return { comments, droppedCommentCount };
}
