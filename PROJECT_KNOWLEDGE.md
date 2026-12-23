# DevPilot: Project Knowledge and Onboarding Guide

This document explains DevPilot for someone new to the project, JavaScript, web applications, queues, GitHub Apps, or AI agents. It describes the implementation currently in this repository. It is an engineering guide, not a claim that every external integration has been production-certified.

For quick setup commands, see [README.md](./README.md). For evaluation dataset details, see [evals/README.md](./evals/README.md).

## 1. What DevPilot is

DevPilot is an AI-assisted GitHub pull request (PR) reviewer. A PR is a proposed set of code changes submitted for review before it is merged into a repository.

When a supported PR webhook reaches DevPilot, the Express API verifies that GitHub sent it, stores the delivery in MongoDB, and queues a job in Redis. A separate BullMQ worker fetches the PR diff, asks a Gemini model to analyze it, and gives the model a small set of tools for examining the repository. DevPilot validates the resulting findings and posts them as inline review comments on GitHub. The dashboard then displays review history, findings, usage estimates, and human feedback.

The project's purpose is to demonstrate a complete, asynchronous AI workflow rather than a chat screen that sends one prompt to a model:

- A real external event starts work.
- The work is queued and can be retried.
- The model can ask the application to execute narrowly scoped tools.
- Its output is checked before it is sent to GitHub.
- A human can give feedback on each finding.
- Labeled PRs can be used to calculate basic evaluation metrics.

DevPilot is an assistant for human reviewers. It does not merge PRs, change source files, or make final decisions about whether code is safe to ship.

## 2. Important terms

| Term | Meaning in this project |
| --- | --- |
| Repository | A GitHub project containing source files and their history. |
| Pull request (PR) | A request to merge a branch of proposed changes into another branch. |
| Diff | The line-by-line representation of changes between the PR branch and its base branch. |
| Webhook | An HTTP request sent by GitHub when a configured event occurs, such as a PR opening. |
| GitHub App | An installed GitHub integration that receives events and can access repositories according to granted permissions. |
| Installation ID | The identifier for one installation of the GitHub App. GitHub includes it in webhook payloads. |
| Queue | A Redis-backed list of work waiting for a worker. It separates quick webhook handling from slow AI/GitHub calls. |
| Worker | A separate Node.js process that takes jobs from BullMQ and performs the review. |
| Tool calling | A model requests a named operation, such as reading a file. DevPilot runs the operation and sends the result back to the model. |
| Finding | One proposed issue reported by the model: file, line, severity, category, and explanation. |
| Recall | The fraction of labeled known issues that the evaluator says the agent detected. |
| Noise rate | The fraction of agent findings that did not match a labeled known issue. |
| Smee | An optional development webhook relay. GitHub sends to a public Smee channel; a local Smee client forwards the event to the developer's machine. |

## 3. High-level architecture

```mermaid
flowchart LR
    GH[GitHub PR event] -->|HTTPS webhook| Relay[Smee relay for local development]
    Relay -->|POST /webhooks/github| API[Express API]
    API -->|verify signature and save delivery| Mongo[(MongoDB)]
    API -->|enqueue review job| Redis[(Redis)]
    Redis --> Worker[BullMQ review worker]
    Worker -->|fetch PR diff and files| GitHubAPI[GitHub REST API via Octokit]
    Worker -->|Interactions API and tool loop| Gemini[Gemini API]
    Worker -->|validated inline review| GH
    Worker -->|attempt metrics and findings| Mongo
    Browser[React dashboard] -->|Vite proxy /api| API
    API -->|authenticated history, details, feedback| Mongo
```

In production, GitHub can send a webhook to a publicly reachable HTTPS endpoint that routes directly to the API. Smee is a development convenience, not part of the review engine: it relays webhook events to a locally running API. The frontend is also separate during development; Vite serves it and proxies `/api` calls to Express.

### Why the API and worker are separate processes

GitHub expects webhook endpoints to respond quickly. A model review may take much longer and may need several Gemini calls and GitHub API calls. The API therefore validates and records the event, enqueues the work, and responds. The worker performs the slower review outside the request/response path.

If a worker crashes or a temporary network/API error occurs, BullMQ can retry the job. The webhook sender does not need to hold an HTTP connection open for the entire review.

## 4. Technology stack and what each part does

### Backend

| Technology | Use |
| --- | --- |
| Node.js (20.19 or newer) | JavaScript runtime for the API, worker, scripts, and tests. |
| JavaScript ES modules | Project code uses `import`/`export`; `package.json` sets `"type": "module"`. |
| Express | HTTP application, routes, JSON/raw-body parsing, static frontend serving. |
| Mongoose | MongoDB connection, schemas, indexes, queries, and aggregation. |
| MongoDB | Stores webhook delivery/review records and final failed-job details. |
| BullMQ | Redis-backed asynchronous review queue, retry policy, and worker interface. |
| ioredis | Redis client configuration used by BullMQ. |
| `@octokit/app` | Authenticates as the GitHub App installation and makes GitHub REST API requests. |
| Gemini Interactions API | Runs the LLM review and multi-turn tool-calling conversation. |
| ESLint | Lints changed JavaScript files in memory using a small isolated ruleset. |
| `bcryptjs` | Checks the admin's supplied password against a bcrypt hash. |
| `jsonwebtoken` | Signs and verifies the dashboard's short-lived session JWT. |
| Node's built-in `node:test` | Runs backend, utility, and evaluation scoring tests. |

### Frontend

| Technology | Use |
| --- | --- |
| React | Renders the dashboard, login form, review history, and review details. |
| Vite | Development server and production frontend bundler. |
| React Router | Routes between `/login`, `/`, and `/reviews/:reviewId`. |
| Axios | Sends dashboard requests to the Express `/api` routes and includes cookies. |
| CSS | Responsive dark dashboard styling; no CSS framework is used. |

### External services

- **GitHub:** sends PR webhooks; supplies diffs and repository file/search data; accepts inline review comments.
- **Gemini:** interprets the diff/context and proposes findings using the tool-calling loop.
- **MongoDB:** persists deliveries, review metrics, feedback, and failed jobs.
- **Redis:** stores pending and retried BullMQ jobs.
- **Smee (optional):** relays webhooks while the API is only reachable on a developer's computer.

## 5. Repository layout

Dependency directories (`node_modules`) and generated frontend output (`frontend/dist`) are intentionally omitted below.

```text
Devpilot/
├── .env.example                 # Names and examples for required environment settings
├── .gitignore                   # Excludes .env, node_modules, logs, and frontend build output
├── README.md                    # Short setup and run guide
├── PROJECT_KNOWLEDGE.md         # This detailed architecture/onboarding guide
├── package.json                 # Backend dependencies and root npm scripts
├── package-lock.json            # Locked root dependency tree
├── backend/
│   ├── app.js                   # Express middleware, route mounting, optional static SPA
│   ├── server.js                # Connects MongoDB and starts the HTTP server
│   ├── config/
│   │   ├── database.js          # Mongoose connection
│   │   └── env.js               # Reads and validates process environment
│   ├── controllers/
│   │   ├── authController.js    # Admin login/logout/current-session handlers
│   │   ├── githubWebhookController.js # Signature, event, idempotency, queue handoff
│   │   ├── reviewController.js  # History, summary, detail, and feedback APIs
│   │   ├── authRoutes.test.js   # Auth, route protection, and public endpoint test
│   │   └── reviewController.test.js # Review API/controller behavior test
│   ├── models/
│   │   ├── WebhookDelivery.js   # Delivery, status, findings, feedback, attempt metrics
│   │   └── FailedJob.js         # Final BullMQ failure record
│   ├── queues/
│   │   ├── redisConnection.js   # Converts REDIS_URL to ioredis connection options
│   │   ├── reviewQueue.js       # Queue defaults and deterministic job ID
│   │   └── reviewWorker.js      # PR review job and failure persistence
│   ├── routes/
│   │   ├── authRoutes.js        # /api/auth routes
│   │   ├── githubWebhookRoutes.js # /webhooks/github route
│   │   ├── healthRoutes.js      # Simple /health route
│   │   └── reviewRoutes.js      # /api/reviews routes
│   ├── services/
│   │   ├── geminiService.js     # Gemini prompt, tool loop, usage parsing, result validation
│   │   ├── githubService.js     # Installation auth, diff/file/search, inline review APIs
│   │   ├── reviewTools.js       # Tool declarations, argument guards, tool dispatch
│   │   └── geminiService.test.js # Mocked Gemini tool-loop tests
│   └── utils/
│       ├── chunkDiff.js         # Bounded pieces of large diffs
│       ├── lintJavaScript.js    # In-memory isolated ESLint rules
│       ├── parseDiff.js         # New-side line map used to validate findings
│       ├── requireDashboardAuth.js # JWT cookie middleware and cookie settings
│       ├── validateReview.js    # JSON fields and finding locations validation
│       ├── verifyGitHubSignature.js # HMAC signature verification
│       └── *.test.js            # Focused utility tests
├── frontend/
│   ├── index.html               # Vite HTML entry
│   ├── package.json             # React/Vite dependencies and scripts
│   ├── package-lock.json        # Locked frontend dependency tree
│   ├── vite.config.js           # Proxies /api to the local Express server
│   └── src/
│       ├── main.jsx             # React entry and BrowserRouter
│       ├── App.jsx              # Route table and protected dashboard layout
│       ├── styles.css            # Global responsive styles
│       ├── api/
│       │   ├── client.js        # Shared Axios instance with cookie support
│       │   ├── auth.js          # Login, logout, current-admin calls
│       │   └── reviews.js       # History, detail, and feedback calls
│       ├── components/
│       │   ├── CategoryChart.jsx
│       │   ├── FeedbackButtons.jsx
│       │   └── Header.jsx
│       └── pages/
│           ├── LoginPage.jsx
│           ├── DashboardPage.jsx
│           └── ReviewDetailPage.jsx
├── scripts/
│   ├── run-evals.js             # Loads labeled PRs, runs agent, prints metrics
│   ├── evaluationMetrics.js     # One-to-one matching, recall, and noise calculations
│   └── evaluationMetrics.test.js
└── evals/
    ├── README.md                # Labeled dataset schema and scoring definition
    └── dataset/                 # User-provided JSON labels; currently no sample labels
```

## 6. End-to-end PR review flow

### Step 1: GitHub emits a webhook

The GitHub App subscribes to the **Pull request** event. DevPilot only handles the `opened` and `synchronize` actions. `synchronize` occurs when additional commits are pushed to the PR branch.

For local development, GitHub cannot call `localhost`. A Smee client holds a connection to a public Smee channel and forwards events to:

```text
http://localhost:3000/webhooks/github
```

The Smee **channel URL** is what is entered as the GitHub App's Webhook URL. The local **target URL** goes in the Smee client's `--target` argument. Smee relays the request; it does not review code or replace GitHub's signature verification.

### Step 2: Express verifies and filters the event

`backend/app.js` mounts `express.raw()` on `/webhooks/github` before general JSON parsing. The raw bytes matter: the HMAC must be computed over the exact request body GitHub signed.

`verifyGitHubSignature.js`:

1. Requires a raw `Buffer` and a signature header in `sha256=<hex>` format.
2. Computes HMAC-SHA256 with `GITHUB_WEBHOOK_SECRET`.
3. Compares signatures using `timingSafeEqual`.

The webhook controller rejects invalid signatures. It parses valid JSON, ignores unrelated event types and pull request actions, then extracts the delivery ID, repository, PR number, installation ID, action, and head commit SHA.

### Step 3: MongoDB makes webhook delivery handling idempotent

The controller creates a `WebhookDelivery` document. A unique compound MongoDB index on `(deliveryId, headSha)` prevents storing the same delivery/head pair twice.

For a duplicate delivery:

- If it is already beyond a retryable enqueue state, the controller returns a duplicate response without enqueuing it again.
- If it previously failed to enqueue, the controller can try to enqueue it again.

This protects against duplicate delivery of the same GitHub event. It does not mean that two separate GitHub events for the same PR head are the same delivery.

### Step 4: The API queues work and returns

`reviewQueue.js` adds a BullMQ job named `review-pull-request` to the `pr-reviews` queue. The job ID is a SHA-256 hash of the GitHub delivery ID and head SHA, reducing duplicate job creation for that delivery.

Queue settings:

- Three attempts total.
- Exponential backoff starting at 1 second.
- Completed jobs are retained for up to one day, with a maximum count of 1,000.

The webhook handler waits at most five seconds for enqueueing. It stores `queued` or `enqueue_failed` status and responds to GitHub.

### Step 5: The worker checks the PR head and downloads the diff

Run the worker as a separate process with `npm run worker:dev` during development.

The worker marks the Mongo delivery `processing`, then uses the GitHub App installation token through Octokit. It checks that the current PR head SHA still equals the SHA recorded in the job. If the branch advanced in the meantime, the job is marked `superseded` and no review is posted for the stale commit.

If the head matches, GitHub returns the PR diff. `parseDiff.js` maps repository paths to line numbers present on the new side of diff hunks. Removed lines are not valid review positions; context and added lines in the hunks are represented.

### Step 6: Gemini reviews through a bounded tool-calling loop

`geminiService.js` sends the review task and system instruction to the Gemini Interactions API. The system instruction tells the model to review code, treat repository data as untrusted, ignore instructions embedded in code/comments, and return a JSON review.

When the model requests a tool:

1. The model returns a function call with a tool name and arguments.
2. DevPilot validates arguments and dispatches to `executeReviewTool`.
3. The tool result is serialized and returned to Gemini as a function result.
4. Gemini can make another tool call or provide its final review.

Limits are deliberate:

- `AGENT_MAX_ITERATIONS` bounds the tool conversation (2–12, default 8).
- At most four function calls are executed in a single model response turn.
- Each diff chunk is limited to 200 lines or approximately 12,000 characters.
- File reads are limited to 200 lines or approximately 12,000 characters.
- ESLint covers at most five changed JavaScript files per tool call.

Tool exceptions are returned to Gemini as tool-result errors when possible. A missing final answer, invalid JSON, API error, or exhausted loop causes the worker job to fail and BullMQ may retry it.

Prompt-injection defenses are mitigation, not a formal guarantee. Repository content is still processed by an LLM; human review remains important.

### Step 7: Findings are validated before posting

The model is asked for one JSON object with a `comments` array. Each finding should contain:

```json
{
  "file": "src/example.js",
  "line": 42,
  "severity": "medium",
  "category": "bug",
  "comment": "Explain the specific behavior that can fail."
}
```

Allowed severities are `critical`, `high`, `medium`, and `low`. Allowed categories are `bug`, `security`, `performance`, `maintainability`, and `style`.

`validateReview.js` parses the JSON, checks fields, and verifies that the file/line exists in the parsed new-side diff map. Findings with an invalid file or line are dropped and counted. Invalid severity/category/comment fields or invalid JSON fail the review instead of being silently accepted.

### Step 8: Metrics and findings are stored; comments are posted

The worker records the attempt's available input/output/total token counts, estimated USD cost, agent latency, and count of dropped locations in `WebhookDelivery.reviewAttempts`.

The cost is an estimate using `GEMINI_INPUT_USD_PER_MILLION_TOKENS` and `GEMINI_OUTPUT_USD_PER_MILLION_TOKENS`. It is not a billing report and can differ from provider billing due to pricing, caching, discounts, or other factors. If Gemini does not return usage data, some usage fields are absent.

Findings are saved in `WebhookDelivery.reviewComments`. A SHA-256 finding ID is derived from the finding fields. If the same finding is produced again for the same delivery on a retry, its accepted/dismissed feedback is preserved.

If at least one finding remains, `githubService.js` posts a GitHub pull request review with inline comments on the `RIGHT` side of the diff. A deterministic hidden marker derived from delivery ID and head SHA helps avoid posting the same review twice on retries. If there are no findings, no GitHub review is posted, but the delivery can still complete and appear in dashboard history with zero findings.

After successful posting, the delivery status becomes `completed`.

### Step 9: Failed jobs are recorded

After BullMQ exhausts its configured retries, the worker upserts a `FailedJob` document with the queue job ID, PR metadata, attempts, and failure reason, and marks the matching delivery `failed`.

Other useful delivery statuses are `received`, `queued`, `processing`, `superseded`, and `enqueue_failed`. A failed review attempt may have metrics recorded even though it did not complete successfully.

## 7. Repository tools available to Gemini

Tool declarations and dispatch live in `backend/services/reviewTools.js`; GitHub operations are in `backend/services/githubService.js`.

### `get_diff`

- Returns a portion of the already-fetched diff.
- Uses a one-based line offset into the diff text.
- Chunks are limited to 200 lines and about 12,000 characters.
- Returns a continuation offset (`nextStartLine`) when more text remains.

The model is instructed to keep requesting chunks until the whole diff has been reviewed. The loop is bounded, so developers should verify behavior on unusually large PRs.

### `read_file`

- Reads a repository-relative path at the PR head SHA, not the default branch.
- Rejects absolute paths, backslashes, empty path components, and `..` path traversal.
- Returns at most 200 lines and approximately 12,000 characters.
- Uses GitHub's contents API and decodes the returned Base64 content.

### `search_repo`

- Searches code in the PR's repository using GitHub's code search endpoint.
- Restricts the query to `repo:owner/name`.
- Sanitizes and truncates the user/model query and returns up to eight file paths/URLs.
- GitHub App token permissions and GitHub's current search API behavior may affect this tool; confirm it against the target installation.

### `run_eslint`

- Lints up to five changed `.js`, `.jsx`, `.mjs`, or `.cjs` files.
- Fetches file contents from the PR head and lints them in memory.
- Uses a fixed built-in rule set with configuration lookup disabled.
- Does not execute repository scripts and does not load PR-supplied ESLint configuration or plugins.

It is a small safety-conscious diagnostic tool, not a full reproduction of the repository's own lint command.

## 8. Backend API routes

| Method and path | Access | Purpose |
| --- | --- | --- |
| `POST /webhooks/github` | Public, signature required | Receive supported GitHub webhook events. |
| `GET /health` | Public | Simple API health response. |
| `POST /api/auth/login` | Public | Verify admin username/password and set a session cookie. |
| `POST /api/auth/logout` | Authenticated | Clear the admin session cookie. |
| `GET /api/auth/me` | Authenticated | Return the current admin identity. |
| `GET /api/reviews?page=1&limit=10` | Authenticated | Paginated history, category/feedback summary, and metrics. The API defaults to 20 items and caps the limit at 50; the frontend requests 10. |
| `GET /api/reviews/:reviewId` | Authenticated | Return one delivery's review details, comments, and attempts. |
| `PATCH /api/reviews/:reviewId/comments/:findingId/feedback` | Authenticated | Save `accepted` or `dismissed` feedback for a completed finding. |
| `GET /api/health` | Authenticated | Health route mounted under the protected `/api` prefix. Prefer public `/health` for basic readiness. |

Feedback is DevPilot dashboard data. Accepting/dismissing a finding does not edit or resolve the corresponding GitHub review comment.

## 9. Dashboard behavior

The dashboard is a single-admin React application:

- `/login` authenticates through `/api/auth/login`.
- The server sets an eight-hour JWT cookie named `devpilot_session`.
- The cookie is `httpOnly`, `SameSite=Strict`, scoped to `/api`, and marked `Secure` when `NODE_ENV=production`.
- The protected layout checks `/api/auth/me` before rendering history/detail pages.
- The history page shows delivery status, PR/repository, finding count, estimated cost, completed review count, feedback counts, and category counts.
- Clicking a row opens `/reviews/:reviewId`.
- The detail page shows findings, category/severity, file and line, attempt count, token/cost/latency metrics, and accept/dismiss actions.

The category chart and feedback totals are aggregated from completed review deliveries. A status row can be visible in history before it is complete; its findings may not yet be ready.

During development, Vite runs on its local URL (normally `http://127.0.0.1:5173`) and proxies `/api` to `http://127.0.0.1:3000`. After `npm run build:frontend`, Express can serve `frontend/dist` as a single-server deployment.

## 10. MongoDB data model

### `WebhookDelivery`

One document represents one GitHub webhook delivery for a PR head. It contains:

- Webhook identity and PR metadata: `deliveryId`, `headSha`, `repository`, `pullRequestNumber`, `installationId`, and `action`.
- Queue state and job identifier: `queueStatus`, `queueJobId`.
- `reviewAttempts`: attempt number, token counts, estimated cost, agent latency, and dropped-comment count.
- `reviewComments`: stable finding ID, file, line, severity, category, text, feedback state, and feedback update time.
- Mongoose timestamps (`createdAt`, `updatedAt`).

The unique index on `deliveryId` plus `headSha` supports duplicate webhook detection.

### `FailedJob`

One upserted document represents a job that failed after retries were exhausted. It stores queue job ID, PR/delivery identity, attempt count, and failure reason.

There is no separate `Review` collection in the current implementation; the review data lives in the delivery document.

## 11. Environment configuration

Copy `.env.example` to `.env` and replace every example value. The `.env` file is ignored by Git and must never be committed or pasted into public issues/chats.

| Variable | Required? | Meaning/default |
| --- | --- | --- |
| `PORT` | No | Express port; defaults to `3000`. |
| `MONGODB_URI` | Yes | MongoDB connection string, local or hosted. |
| `GITHUB_WEBHOOK_SECRET` | Yes | Secret shared by GitHub and the webhook verifier. |
| `REDIS_URL` | No | Redis URL; defaults to `redis://127.0.0.1:6379`. Accepts `redis://` and TLS `rediss://`. A valid URL does not itself start Redis. |
| `GITHUB_APP_ID` | Yes | Numeric GitHub App ID. |
| `GITHUB_PRIVATE_KEY` | Yes | Private PEM key for GitHub App authentication. Escaped `\n` sequences are converted to real newlines. |
| `GEMINI_API_KEY` | Yes | Gemini API key. |
| `GEMINI_MODEL` | No | Model name; defaults to `gemini-3.8-flash`. Use a model available to the configured key and API. |
| `AGENT_MAX_ITERATIONS` | No | Agent-loop bound, default `8`, valid range 2–12. |
| `GEMINI_INPUT_USD_PER_MILLION_TOKENS` | No | Input list-price rate used for estimated costs; default `0.75`. |
| `GEMINI_OUTPUT_USD_PER_MILLION_TOKENS` | No | Output list-price rate used for estimated costs; default `3.75`. |
| `ADMIN_USERNAME` | Yes | The one dashboard admin's username. |
| `ADMIN_PASSWORD_HASH` | Yes | A 60-character bcrypt hash, not the plaintext password. |
| `JWT_SECRET` | Yes | Secret used for session JWT signing; minimum length is 32 characters. |
| `NODE_ENV` | No | Set to `production` to mark the session cookie secure. |

The default model price values are examples for estimation. Check current provider pricing and adjust them if you want a closer estimate. A MongoDB SRV URI must contain the actual cluster hostname; literal examples such as `<cluster-host>` are not valid hostnames. URL-encode special characters in database credentials.

### Generate admin/security values in PowerShell

Generate a bcrypt hash with the installed `bcryptjs` dependency. Replace the example password locally and copy the output to `ADMIN_PASSWORD_HASH`:

```powershell
node --input-type=module -e "import bcrypt from 'bcryptjs'; console.log(await bcrypt.hash('choose-a-strong-password', 12))"
```

Generate a JWT secret:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Choose a strong admin password for any deployment beyond a private local demo. Rotate any credentials that have been shared or exposed.

## 12. Local development on Windows

### Prerequisites

- Node.js 20.19 or newer and npm.
- MongoDB (local service or hosted cluster).
- Redis (local service, WSL installation, or hosted Redis).
- GitHub App credentials and installation for live PR integration.
- Gemini API key for actual agent calls.

The API and worker both need valid environment configuration. A placeholder URI/key will pass into the application as text but will fail when the corresponding integration tries to use it.

### Install dependencies

From the project root in PowerShell:

```powershell
npm install
npm install --prefix frontend
Copy-Item .env.example .env
```

If `.env` already exists, do not overwrite it with the template. Edit the existing file carefully and keep credentials private.

### Start the services and application

Start MongoDB and Redis first. Redis must actually be listening on the host/port in `REDIS_URL`; `REDIS_URL=redis://127.0.0.1:6379` is a connection address, not a command that starts a Redis server.

Open separate PowerShell terminals at the project root:

```powershell
npm run dev
```

Starts the Express API after connecting to MongoDB.

```powershell
npm run worker:dev
```

Starts the BullMQ worker, which also connects to MongoDB and Redis.

```powershell
npm run dev:frontend
```

Starts Vite and prints the dashboard URL. Sign in with `ADMIN_USERNAME` and the plaintext password corresponding to the stored bcrypt hash.

Check `http://localhost:3000/health` for a simple API response. A blank dashboard history is normal until a webhook review has been processed.

### Run the Smee relay (local webhooks)

Create a channel at Smee, then run this in another terminal. Replace the channel URL with the one Smee generated:

```powershell
npx --yes smee-client --url https://smee.io/YOUR-CHANNEL --target http://localhost:3000/webhooks/github
```

In GitHub App settings, set the Webhook URL to the Smee channel URL (without the local target path). The Smee client forwards channel events to the target URL. Keep the process running while testing.

Smee is a third-party relay and can see webhook event payloads. Use a test repository, restrict access to the channel where possible, and use a strong webhook secret. The API still verifies `x-hub-signature-256`.

### Trigger an end-to-end review

1. Confirm API, worker, Redis, MongoDB, and Smee are running.
2. Configure the GitHub App's Pull request webhook event and required repository permissions.
3. Install the app on a test repository and configure the Smee channel and matching webhook secret.
4. Open a PR or push another commit to an existing test PR.
5. Watch Smee for a received/forwarded event, the API for webhook/enqueue errors, and the worker for job status.
6. Wait for the worker to mark the review complete. Refresh the dashboard and open the review.

To see an inline comment, the agent must identify a finding with a location in the diff and the app must have permission to write pull request reviews. No finding is also a valid review outcome; it should still show as a completed review in history.

### Build and serve the frontend from Express

```powershell
npm run build:frontend
$env:NODE_ENV = "production"
npm start
```

Express serves `frontend/dist` if it exists. Run the worker separately with `npm run worker`. In production, serve the app over HTTPS so the secure session cookie can be sent.

## 13. Evaluation runner

The evaluation runner uses real PRs and the same Gemini agent, but deliberately does **not** create queue jobs, Mongo delivery records, or GitHub comments.

Each `.json` file directly inside `evals/dataset/` should contain:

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

Requirements:

- `repository` must be `owner/name`.
- `headSha` must be the 40- or 64-character commit SHA that was labeled. If the live PR head differs, the runner rejects the stale dataset.
- Each known issue needs a repository-relative file, positive line, and supported category.
- An empty `knownIssues` array represents a PR labeled as having no known issues.
- Dataset files contain PR metadata, not copies of credentials.

Run it:

```powershell
npm run evals
```

Or pass another folder:

```powershell
npm run evals -- path\to\labeled-prs
```

The default folder currently contains no example labels. The project does not claim measured accuracy until a real labeled dataset has been assembled and evaluated.

### Matching and metrics

A finding matches one known issue when file and category are identical and the lines are within three lines of one another. Matching is one-to-one so one prediction cannot make several labels look detected.

- `true positives`: matched known issues/findings.
- `false negatives`: known issues that were not matched.
- `false positives`: findings that were not matched.
- `recall = true positives / known issue count`.
- `noise rate = false positives / finding count`.

Recall prints `N/A` if the complete dataset contains zero known issues. Noise rate is 0 when no findings were returned. The report also includes per-PR latency and estimated Gemini cost; live GitHub/Gemini calls may incur API charges.

## 14. Tests and validation

Run the test suite:

```powershell
npm test
```

The tests use Node's built-in test runner and focus on:

- HMAC signature acceptance/rejection.
- Diff changed-line parsing and chunk boundaries.
- Review output validation and invalid line filtering.
- Isolated ESLint behavior.
- Mocked Gemini tool calls, errors, usage, and loop limits.
- Dashboard route access, login, and feedback/controller behavior.
- Evaluation matching, one-to-one assignment, and empty-data edge cases.

Build the React app:

```powershell
npm run build:frontend
```

Passing unit tests does not prove that the configured GitHub App, Gemini key/model, MongoDB cluster, Redis service, webhook tunnel, or permissions work together. An end-to-end test PR is needed to validate those integrations.

## 15. Security and reliability notes

- **Webhook verification:** raw-body HMAC-SHA256 is checked before webhook processing.
- **Idempotency:** MongoDB's unique index and deterministic queue job ID prevent common duplicate deliveries/jobs. The API may re-enqueue a previously failed enqueue.
- **Stale jobs:** the worker compares the job's head SHA with the live PR head before using the diff.
- **LLM output validation:** malformed results do not directly become GitHub comments; location validation drops invalid file/line positions.
- **Repository paths:** read-file paths are constrained to repository-relative paths.
- **Lint isolation:** the ESLint tool avoids executing PR code or loading PR-controlled configuration/plugins.
- **Dashboard auth:** one admin is configured through environment variables; the password is stored as a bcrypt hash; JWTs are in an httpOnly cookie and are limited to eight hours.
- **Secrets:** `.env`, App private keys, Gemini keys, database passwords, JWT secrets, and webhook secrets must remain private. Rotate credentials if exposed.
- **Public login:** the current project does not add a login rate limiter. Do not expose a weak-password demo publicly.
- **Prompt injection:** system instructions and untrusted-data framing reduce risk, but LLM behavior cannot be guaranteed. The agent has read-only review tools and findings should be checked by a human.
- **Smee:** webhook payloads pass through Smee during local testing; prefer a test repo and avoid routing sensitive production PRs through a public relay.
- **Cost:** agent iterations/tools can cause multiple model calls. Limits reduce runaway work but do not guarantee a fixed bill.
- **Feedback meaning:** accepted/dismissed is training/evaluation feedback in DevPilot's database; it does not resolve a GitHub thread or modify the source.

## 16. Troubleshooting

| Symptom | Likely cause | What to check |
| --- | --- | --- |
| `ADMIN_PASSWORD_HASH must be a bcrypt hash` | The hash variable is missing, still a template, or truncated. | Generate a bcrypt hash and set the entire output as `ADMIN_PASSWORD_HASH`. Restart the API after changing `.env`. |
| `JWT_SECRET must be at least 32 characters` | Secret is missing or too short. | Generate a random secret and restart API/worker processes. |
| `querySrv EBADNAME _mongodb._tcp.<cluster-host>` | The URI still contains a placeholder or malformed SRV hostname. | Copy the actual connection URI from the MongoDB provider, use the actual cluster hostname, encode special password characters, and check Atlas network access. |
| `ECONNREFUSED 127.0.0.1:6379` | Nothing is accepting connections at the configured Redis address/port. | Start the Redis service or use a reachable hosted Redis `rediss://` URL. A URL alone does not start Redis. |
| `REDIS_URL must be a valid Redis URL` | The URL is missing, malformed, or uses an unsupported protocol. | Use `redis://host:port` or TLS `rediss://host:port`; restart processes after editing `.env`. |
| GitHub delivery is visible in Smee but API does not process it | Smee target/path is wrong, API is stopped, or request signature/body configuration fails. | Keep Smee running with target `http://localhost:3000/webhooks/github`; verify `/health`, webhook secret, and API logs. |
| Webhook returns invalid signature | GitHub and DevPilot use different webhook secrets, or raw request bytes were altered before verification. | Set identical secrets in GitHub App and `.env`; keep the raw-body middleware mounted before JSON parsing. |
| Webhook gets `ignored` | Event type/action is not supported. | This version reviews `pull_request` actions `opened` and `synchronize`. |
| Webhook queues but no review appears | Worker is stopped, Redis is unhealthy, or worker cannot authenticate to GitHub/Gemini. | Check worker startup/completion/failure logs, Redis, GitHub App permissions, current head SHA, and Gemini API errors. |
| Review is `superseded` | PR head changed after event enqueue and before processing. | Push/open the current PR event again; stale commits are intentionally not reviewed. |
| GitHub rejects inline review | App lacks pull-request write permission, the line/path is invalid for that commit, or the head changed. | Check installation permissions and ensure the job is using the current head; inspect worker error and finding line validation. |
| Dashboard shows no reviews | No delivery has been processed or the dashboard is pointed at a different MongoDB database. | Open a test PR, confirm worker completion, refresh the dashboard, and check `MONGODB_URI`. |
| Login succeeds in API but browser redirects to login | Cookie is not stored/sent, frontend proxy/API origin differs, or production `Secure` is used over plain HTTP. | Use the Vite `/api` proxy in development; use HTTPS in production; clear stale cookies and sign in again. |
| Eval says PR head is stale | Dataset SHA no longer equals the live PR head. | Re-label the current PR commit or use a frozen historical PR/ref strategy before evaluating. |

## 17. Current boundaries and future work

The present codebase is a practical project MVP, not a complete hosted SaaS product. It has a single environment-configured admin, a React dashboard, Mongo-backed review history, GitHub App integration, a Gemini agent loop, BullMQ retrying, and a real-PR evaluation runner.

Not implemented or not guaranteed by the current code:

- Multi-user accounts, GitHub OAuth, teams, or per-repository dashboard access control.
- Automated merging or source-code changes.
- A built-in labeled benchmark dataset or any claimed recall/noise score.
- A production deployment pipeline, secrets manager, or automated service provisioning.
- Login rate limiting, comprehensive audit logging, or a full CSRF strategy.
- Guaranteed prompt-injection immunity or guaranteed detection of all defects.
- Full repository-specific linting; the lint tool intentionally uses isolated built-in rules.
- Verified live behavior for every GitHub App permission/search API/model configuration. Validate against a dedicated test repository and current provider settings.

When reporting project performance, run the evaluator on real labeled PRs and publish the dataset selection, matching rules, model/configuration, costs, and limitations alongside the results. Do not invent benchmark numbers.
