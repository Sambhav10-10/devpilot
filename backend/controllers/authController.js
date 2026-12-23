import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import {
  dashboardCookieName,
  dashboardCookieOptions
} from "../utils/requireDashboardAuth.js";

const sessionDurationMs = 8 * 60 * 60 * 1000;

export async function loginAdmin(request, response) {
  const { username, password } = request.body || {};
  if (typeof username !== "string" || typeof password !== "string") {
    return response.status(400).json({ error: "Username and password are required." });
  }

  let passwordMatches;
  try {
    passwordMatches = await bcrypt.compare(password, env.adminPasswordHash);
  } catch (error) {
    console.error(`Could not verify admin password: ${error.message}`);
    return response.status(500).json({ error: "Could not verify login." });
  }

  if (username !== env.adminUsername || !passwordMatches) {
    return response.status(401).json({ error: "Invalid username or password." });
  }

  const token = jwt.sign(
    { sub: env.adminUsername },
    env.jwtSecret,
    { algorithm: "HS256", expiresIn: "8h", issuer: "devpilot" }
  );
  response.cookie(dashboardCookieName, token, {
    ...dashboardCookieOptions,
    maxAge: sessionDurationMs
  });
  return response.status(200).json({ admin: { username: env.adminUsername } });
}

export function logoutAdmin(request, response) {
  response.clearCookie(dashboardCookieName, dashboardCookieOptions);
  return response.status(200).json({ status: "logged_out" });
}

export function getCurrentAdmin(request, response) {
  return response.status(200).json({ admin: request.admin });
}
