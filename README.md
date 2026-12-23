# DevPilot

DevPilot is an agentic GitHub pull request reviewer. A GitHub App webhook queues a review in BullMQ; a worker fetches the PR diff, asks Gemini to inspect it with repository tools, validates the findings, and posts inline comments. The React dashboard shows review history and metrics and lets an admin accept or dismiss suggestions.

## Features

- GitHub webhook signature verification and delivery/head-SHA idempotency.
- BullMQ jobs with retry backoff and failed-job records in MongoDB.
- Gemini agent loop with `get_diff`, `read_file`, `search_repo`, and isolated `run_eslint` tools.
- Diff chunking, structured review validation, and filtering of findings outside changed lines.
- Prompt-injection guidance for untrusted PR content.
- Per-attempt token, estimated cost, latency, and dropped-finding metrics.
- Admin dashboard with paginated history, category and feedback counts, review details, and feedback controls.
- Evaluation runner reporting recall and noise rate against labeled PRs.

## Requirements

- Node.js 20.19 or newer.
- MongoDB and Redis.
- A GitHub App installed on the repositories you want to review.
- A Gemini API key.

## Setup

Install the backend dependencies and copy the environment template:

```powershell
npm install
Copy-Item .env.example .env
```

Install the dashboard dependencies:

```powershell
npm install --prefix frontend
```

Fill in `.env`:

| Variable | Description |
| --- | --- |
| `PORT` | Express port (defaults to `3000`). |
| `MONGODB_URI` | MongoDB connection string. |
| `REDIS_URL` | Redis connection string, such as `redis://127.0.0.1:6379`. |
| `GITHUB_WEBHOOK_SECRET` | The webhook secret configured in your GitHub App. |
| `GITHUB_APP_ID` | GitHub App ID. |
| `GITHUB_PRIVATE_KEY` | GitHub App private key. Use quotes if it contains newlines; escaped `\n` sequences are also converted. |
| `GEMINI_API_KEY` | Gemini API key. |
| `GEMINI_MODEL` | Gemini model name; defaults to `gemini-3.8-flash`. |
| `AGENT_MAX_ITERATIONS` | Agent tool-loop limit, from 2 to 12; defaults to `8`. |
| `GEMINI_INPUT_USD_PER_MILLION_TOKENS` | Input list-price used for estimated cost. |
| `GEMINI_OUTPUT_USD_PER_MILLION_TOKENS` | Output list-price used for estimated cost. |
| `ADMIN_USERNAME` | Dashboard administrator username. |
| `ADMIN_PASSWORD_HASH` | Bcrypt hash of the dashboard administrator password. |
| `JWT_SECRET` | Secret used to sign dashboard session JWTs; at least 32 characters. |
| `NODE_ENV` | Set to `production` in production to enable secure cookies. |

Generate a bcrypt hash using the installed dependency:

```powershell
node --input-type=module -e "import bcrypt from 'bcryptjs'; console.log(await bcrypt.hash('replace-this-password', 12))"
```

Generate a JWT secret in PowerShell:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Keep `.env` private and do not commit real credentials.

## GitHub App setup

Create a GitHub App and configure:

1. Subscribe to the `Pull request` webhook event and set the webhook URL to `https://YOUR_HOST/webhooks/github`.
2. Set a webhook secret and copy the same value to `GITHUB_WEBHOOK_SECRET`.
3. Give the app access to the repositories it should review. Grant the repository permissions needed to read repository contents and pull requests and to write pull request reviews/comments.
4. Install the app on the target repository and set `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` in `.env`.
5. Forward GitHub webhooks to your local server when developing (for example, with a secure tunnel), and configure the resulting public URL in the app settings.

The webhook handles pull requests opened or synchronized. The server verifies the request signature before enqueueing work.

## Run locally

Start MongoDB and Redis, then run each process in a separate terminal:

```powershell
# API server
npm run dev
```

```powershell
# BullMQ worker
npm run worker:dev
```

```powershell
# Vite dashboard
npm run dev:frontend
```

Open the Vite URL printed in the terminal (normally `http://127.0.0.1:5173`) and sign in with `ADMIN_USERNAME` and the password corresponding to `ADMIN_PASSWORD_HASH`. Vite proxies `/api` requests to the Express server.

For a single-server production build:

```powershell
npm run build:frontend
$env:NODE_ENV = "production"
npm start
```

The Express app serves `frontend/dist` when it exists. Run the worker separately with `npm run worker`.

The unauthenticated health check is `GET /health`. Dashboard API endpoints are protected by the admin JWT cookie. The GitHub webhook is public but requires a valid GitHub signature.

## Evaluation set

Add one JSON file per labeled pull request directly under `evals/dataset/`. Each dataset includes the repo, PR number, GitHub App installation ID, the labeled head SHA, and known issues:

```json
{
  "repository": "owner/repo",
  "pullRequestNumber": 123,
  "installationId": 456789,
  "headSha": "0123456789abcdef0123456789abcdef01234567",
  "knownIssues": [
    {
      "file": "src/example.js",
      "line": 42,
      "category": "bug"
    }
  ]
}
```

Run the evaluation against the default folder:

```powershell
npm run evals
```

Or pass another folder:

```powershell
npm run evals -- path\to\labeled-prs
```

A prediction matches a label when file and category match and the line is within three lines; each finding/label can match only once. Recall is matched labels divided by known issues. Noise rate is unmatched findings divided by all findings. The evaluator fetches current PR data and calls Gemini, so these runs require valid credentials and may incur API charges. It does not post review comments. See [evals/README.md](evals/README.md) for the full dataset format and metric behavior.

## Tests and build

```powershell
npm test
npm run build:frontend
```

Unit tests do not require live GitHub, Gemini, MongoDB, or Redis services. Full webhook-to-review integration does require valid service configuration.

## Project layout

```text
backend/
  config/       Environment and database configuration
  controllers/  Webhook, authentication, and dashboard API handlers
  models/       MongoDB schemas
  queues/       BullMQ queue and review worker
  routes/       Express routes
  services/     GitHub and Gemini integrations, review tools
  utils/        Validation, diff parsing, and authentication helpers
frontend/
  src/
    api/        Axios API clients
    components/ Dashboard components
    pages/      Login, history, and review detail
scripts/        Evaluation runner and scoring
evals/          Evaluation instructions and dataset folder
```

## Current limitations

- The dashboard is a single-admin interface, not a multi-user GitHub OAuth app.
- Estimated model cost uses configured list prices and may differ from actual billing, including due to caching, discounts, or pricing changes.
- Evaluation results are only as useful as the labeled PRs; no sample labels or performance claims are included.
- Live integration requires configuring a GitHub App, Gemini, MongoDB, Redis, and a public webhook endpoint.
