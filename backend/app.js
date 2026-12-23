import express from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import authRoutes from "./routes/authRoutes.js";
import githubWebhookRoutes from "./routes/githubWebhookRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import { requireDashboardAuth } from "./utils/requireDashboardAuth.js";

const app = express();
const frontendDist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "frontend",
  "dist"
);

app.use(
  "/webhooks/github",
  express.raw({ type: "application/json", limit: "25mb" }),
  githubWebhookRoutes
);
app.use(express.json());
app.use("/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api", requireDashboardAuth);
app.use("/api/health", healthRoutes);
app.use("/api/reviews", reviewRoutes);

if (existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get(/.*/, (request, response, next) => {
    if (
      request.path === "/api" ||
      request.path.startsWith("/api/") ||
      request.path === "/webhooks" ||
      request.path.startsWith("/webhooks/") ||
      request.path === "/health"
    ) {
      return next();
    }

    response.sendFile(path.join(frontendDist, "index.html"), (error) => {
      if (error) {
        next(error);
      }
    });
  });
}

export default app;
