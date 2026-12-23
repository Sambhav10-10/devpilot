import { Router } from "express";
import {
  getReviewDetail,
  getReviewHistory,
  updateReviewFeedback
} from "../controllers/reviewController.js";

const router = Router();

router.get("/", getReviewHistory);
router.get("/:reviewId", getReviewDetail);
router.patch("/:reviewId/comments/:findingId/feedback", updateReviewFeedback);

export default router;
