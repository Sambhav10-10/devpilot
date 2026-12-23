import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fetchPullRequestDiff } from "../backend/services/githubService.js";
import { reviewPullRequestDiff } from "../backend/services/geminiService.js";
import { parseDiff } from "../backend/utils/parseDiff.js";
import { scoreFindings } from "./evaluationMetrics.js";

const allowedCategories = new Set([
  "bug",
  "security",
  "performance",
  "maintainability",
  "style"
]);
const lineTolerance = 3;

function isRepositoryPath(file) {
  return typeof file === "string" &&
    file.trim().length > 0 &&
    !file.startsWith("/") &&
    !file.includes("\\") &&
    !file.split("/").some((part) => part === ".." || part === "");
}

function validateDataset(dataset, fileName) {
  if (
    !dataset ||
    typeof dataset !== "object" ||
    Array.isArray(dataset) ||
    typeof dataset.repository !== "string" ||
    !/^[^/\s]+\/[^/\s]+$/.test(dataset.repository) ||
    !Number.isInteger(dataset.pullRequestNumber) ||
    dataset.pullRequestNumber < 1 ||
    !Number.isInteger(dataset.installationId) ||
    dataset.installationId < 1 ||
    typeof dataset.headSha !== "string" ||
    !/^[a-f0-9]{40,64}$/i.test(dataset.headSha) ||
    !Array.isArray(dataset.knownIssues)
  ) {
    throw new Error(`${fileName} must contain a valid PR reference and knownIssues array.`);
  }

  for (const [index, issue] of dataset.knownIssues.entries()) {
    if (
      !issue ||
      typeof issue !== "object" ||
      !isRepositoryPath(issue.file) ||
      !Number.isInteger(issue.line) ||
      issue.line < 1 ||
      !allowedCategories.has(issue.category)
    ) {
      throw new Error(
        `${fileName} has an invalid known issue at index ${index}; expected file, positive line, and category.`
      );
    }
  }

  return dataset;
}

async function loadDataset(filePath) {
  const fileName = path.basename(filePath);
  let dataset;
  try {
    dataset = JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    throw new Error(`${fileName} could not be read as JSON: ${error.message}`);
  }
  return validateDataset(dataset, fileName);
}

function formatRate(rate) {
  return rate === null ? "N/A" : `${(rate * 100).toFixed(2)}%`;
}

function formatCost(value) {
  return Number.isFinite(value) ? `$${value.toFixed(6)}` : "N/A";
}

async function evaluatePullRequest(filePath) {
  const dataset = await loadDataset(filePath);
  const job = {
    repository: dataset.repository,
    pullRequestNumber: dataset.pullRequestNumber,
    installationId: dataset.installationId,
    headSha: dataset.headSha
  };
  const diff = await fetchPullRequestDiff(job);
  if (diff === null) {
    throw new Error(
      `${path.basename(filePath)} is stale: the PR head no longer matches headSha.`
    );
  }

  const startedAt = performance.now();
  const review = await reviewPullRequestDiff({
    diff,
    changedLines: parseDiff(diff),
    job
  });
  const latencyMs = Math.round(performance.now() - startedAt);

  return {
    fileName: path.basename(filePath),
    score: scoreFindings(dataset.knownIssues, review.comments, lineTolerance),
    latencyMs,
    estimatedCostUsd: review.usage?.estimatedCostUsd ?? null,
    droppedCommentCount: review.droppedCommentCount
  };
}

function printReport(results) {
  const totals = results.reduce((summary, result) => ({
    knownIssueCount: summary.knownIssueCount + result.score.knownIssueCount,
    findingCount: summary.findingCount + result.score.findingCount,
    truePositives: summary.truePositives + result.score.truePositives,
    falsePositives: summary.falsePositives + result.score.falsePositives,
    falseNegatives: summary.falseNegatives + result.score.falseNegatives,
    latencyMs: summary.latencyMs + result.latencyMs,
    droppedCommentCount: summary.droppedCommentCount + result.droppedCommentCount
  }), {
    knownIssueCount: 0,
    findingCount: 0,
    truePositives: 0,
    falsePositives: 0,
    falseNegatives: 0,
    latencyMs: 0,
    droppedCommentCount: 0
  });
  const estimatedCostUsd = results.every((result) =>
    Number.isFinite(result.estimatedCostUsd)
  )
    ? results.reduce((total, result) => total + result.estimatedCostUsd, 0)
    : null;
  const recall = totals.knownIssueCount === 0
    ? null
    : totals.truePositives / totals.knownIssueCount;
  const noiseRate = totals.findingCount === 0
    ? 0
    : totals.falsePositives / totals.findingCount;

  console.log("\nPer-PR results");
  console.log("Dataset | Recall | Noise | TP / labels | FP / findings | Latency");
  for (const result of results) {
    console.log([
      result.fileName,
      formatRate(result.score.recall),
      formatRate(result.score.noiseRate),
      `${result.score.truePositives}/${result.score.knownIssueCount}`,
      `${result.score.falsePositives}/${result.score.findingCount}`,
      `${result.latencyMs} ms`
    ].join(" | "));
  }

  console.log("\nOverall results");
  console.log(`PRs: ${results.length}`);
  console.log(`Recall: ${formatRate(recall)} (${totals.truePositives}/${totals.knownIssueCount})`);
  console.log(`Noise rate: ${formatRate(noiseRate)} (${totals.falsePositives}/${totals.findingCount})`);
  console.log(`Estimated Gemini cost: ${formatCost(estimatedCostUsd)}`);
  console.log(`Agent latency: ${totals.latencyMs} ms total`);
  console.log(`Dropped invalid findings: ${totals.droppedCommentCount}`);
}

async function main() {
  const datasetDirectory = path.resolve(process.argv[2] || "evals/dataset");
  const entries = await readdir(datasetDirectory, { withFileTypes: true });
  const datasetFiles = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".json"))
    .map((entry) => path.join(datasetDirectory, entry.name))
    .sort();

  if (datasetFiles.length === 0) {
    throw new Error(`No JSON PR datasets found in ${datasetDirectory}.`);
  }

  console.log(`Running ${datasetFiles.length} live PR evaluation(s). Findings will not be posted.`);
  const results = [];
  for (const filePath of datasetFiles) {
    results.push(await evaluatePullRequest(filePath));
  }
  printReport(results);
}

main().catch((error) => {
  console.error(`Evaluation failed: ${error.message}`);
  process.exitCode = 1;
});
