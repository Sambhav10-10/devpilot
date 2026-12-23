import { Router } from "express";
import { receiveGitHubWebhook } from "../controllers/githubWebhookController.js";

const router = Router();

router.post("/", receiveGitHubWebhook);

export default router;
