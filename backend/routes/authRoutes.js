import { Router } from "express";
import {
  getCurrentAdmin,
  loginAdmin,
  logoutAdmin
} from "../controllers/authController.js";
import { requireDashboardAuth } from "../utils/requireDashboardAuth.js";

const router = Router();

router.post("/login", loginAdmin);
router.post("/logout", requireDashboardAuth, logoutAdmin);
router.get("/me", requireDashboardAuth, getCurrentAdmin);

export default router;
