import { createHash } from "node:crypto";
import { App } from "@octokit/app";
import { env } from "../config/env.js";

const githubApp = new App({
  appId: env.githubAppId,
  privateKey: env.githubPrivateKey
});

function splitRepository(repository) {
  const [owner, name, extra] = repository.split("/");
  if (!owner || !name || extra) {
    throw new Error("Repository must be in owner/name format.");
  }

  return { owner, name };
}

async function getInstallationOctokit(installationId) {
  if (!Number.isInteger(installationId) || installationId < 1) {
    throw new Error("A valid GitHub App installation ID is required.");
  }

  return githubApp.getInstallationOctokit(installationId);
}

async function hasReviewMarker(octokit, owner, repository, pullRequestNumber, marker) {
  for (let page = 1; ; page += 1) {
    const response = await octokit.request(
      "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews",
      {
        owner,
        repo: repository,
        pull_number: pullRequestNumber,
        per_page: 100,
        page
      }
    );

    if (!Array.isArray(response.data)) {
      throw new Error("GitHub did not return pull request reviews.");
    }

    if (response.data.some((review) => review.body?.includes(marker))) {
      return true;
    }

    if (response.data.length < 100) {
      return false;
    }
  }
}

export async function fetchPullRequestDiff({
  installationId,
  repository,
  pullRequestNumber,
  headSha
}) {
  const { owner, name } = splitRepository(repository);
  const octokit = await getInstallationOctokit(installationId);
  const pullRequest = await octokit.request(
    "GET /repos/{owner}/{repo}/pulls/{pull_number}",
    { owner, repo: name, pull_number: pullRequestNumber }
  );

  if (pullRequest.data.head?.sha !== headSha) {
    return null;
  }

  const response = await octokit.request(
    "GET /repos/{owner}/{repo}/pulls/{pull_number}",
    {
      owner,
      repo: name,
      pull_number: pullRequestNumber,
      headers: { accept: "application/vnd.github.diff" }
    }
  );

  if (typeof response.data !== "string") {
    throw new Error("GitHub did not return a pull request diff.");
  }

  return response.data;
}

export async function readRepositoryFile({ installationId, repository, headSha, path }) {
  if (
    typeof path !== "string" ||
    !path.trim() ||
    path.startsWith("/") ||
    path.includes("\\") ||
    path.split("/").some((part) => part === ".." || part === "")
  ) {
    throw new Error("A repository-relative file path is required.");
  }

  const { owner, name } = splitRepository(repository);
  const octokit = await getInstallationOctokit(installationId);
  const response = await octokit.request(
    "GET /repos/{owner}/{repo}/contents/{path}",
    { owner, repo: name, path, ref: headSha }
  );
  const file = response.data;

  if (file.type !== "file" || file.encoding !== "base64" || typeof file.content !== "string") {
    throw new Error("GitHub did not return a readable file.");
  }

  return { content: Buffer.from(file.content, "base64").toString("utf8") };
}

export async function searchRepositoryCode({ installationId, repository, query }) {
  const { owner, name } = splitRepository(repository);
  const searchText = query
    .replace(/[^\w./-]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 120);

  if (!searchText) {
    throw new Error("Search query must contain letters or numbers.");
  }

  const octokit = await getInstallationOctokit(installationId);
  const response = await octokit.request("GET /search/code", {
    q: `${searchText} repo:${owner}/${name}`,
    per_page: 8
  });

  return {
    results: response.data.items.map((item) => ({
      path: item.path,
      url: item.html_url
    }))
  };
}

export async function postReviewComments({
  installationId,
  repository,
  pullRequestNumber,
  headSha,
  deliveryId,
  comments
}) {
  if (comments.length === 0) {
    return;
  }

  const { owner, name } = splitRepository(repository);
  const octokit = await getInstallationOctokit(installationId);
  const markerId = createHash("sha256")
    .update(`${deliveryId}:${headSha}`)
    .digest("hex");
  const marker = `<!-- devpilot-review:${markerId} -->`;

  if (await hasReviewMarker(octokit, owner, name, pullRequestNumber, marker)) {
    return;
  }

  await octokit.request(
    "POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews",
    {
      owner,
      repo: name,
      pull_number: pullRequestNumber,
      commit_id: headSha,
      event: "COMMENT",
      body: `${marker}\nDevPilot found ${comments.length} potential issue(s).`,
      comments: comments.map((comment) => ({
        path: comment.file,
        line: comment.line,
        side: "RIGHT",
        body: `**${comment.severity.toUpperCase()} / ${comment.category}**\n\n${comment.comment}`
      }))
    }
  );
}
