# DevPilot evaluation set

Put one labeled pull request in each JSON file under `evals/dataset/`. The runner reads only JSON files directly in that folder.

Each file must contain:

```json
{
  "repository": "owner/repo",
  "pullRequestNumber": 123,
  "installationId": 456789,
  "headSha": "the-40-or-64-character-commit-sha",
  "knownIssues": [
    {
      "file": "src/example.js",
      "line": 42,
      "category": "bug"
    }
  ]
}
```

`knownIssues` can be empty for a reviewed PR with no known defects. Use the PR head SHA that was labeled so the runner can reject stale data. Supported categories are `bug`, `security`, `performance`, `maintainability`, and `style`.

The evaluator fetches the diff and runs the same Gemini agent and GitHub-backed tools as a normal review. It does not write comments, create database records, or use the queue. Calls to Gemini and GitHub are real and may incur API cost.

A finding matches one known issue when file and category are equal and the line is within three lines of the label. Matching is one-to-one. Recall is `true positives / known issues`; noise rate is `false positives / findings`. Recall is `N/A` when the dataset has no known issues, and noise rate is `0%` when the agent returns no findings.

Run the default folder with `npm run evals`, or pass another folder with `npm run evals -- path\\to\\labeled-prs`. The script reads credentials and model settings from `.env`.
