import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export const dashboardCookieName = "devpilot_session";
export const dashboardCookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "strict",
  path: "/api"
};

function getDashboardToken(request) {
  const prefix = `${dashboardCookieName}=`;
  const cookies = (request.get("cookie") || "").split(";");
  const cookie = cookies.map((item) => item.trim()).find((item) => item.startsWith(prefix));
  return cookie ? cookie.slice(prefix.length) : null;
}

export function requireDashboardAuth(request, response, next) {
  response.set("Cache-Control", "no-store");
  const token = getDashboardToken(request);
  if (!token) {
    return response.status(401).json({ error: "Authentication required." });
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret, {
      algorithms: ["HS256"],
      issuer: "devpilot"
    });
    if (!payload || typeof payload !== "object" || payload.sub !== env.adminUsername) {
      return response.status(401).json({ error: "Authentication required." });
    }

    request.admin = { username: payload.sub };
    return next();
  } catch {
    response.clearCookie(dashboardCookieName, dashboardCookieOptions);
    return response.status(401).json({ error: "Authentication required." });
  }
}
