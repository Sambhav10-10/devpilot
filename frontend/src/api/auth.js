import api from "./client.js";

export function loginAdmin(credentials) {
  return api.post("/auth/login", credentials);
}

export function logoutAdmin() {
  return api.post("/auth/logout");
}

export function getCurrentAdmin() {
  return api.get("/auth/me");
}
