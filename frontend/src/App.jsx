import { useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes, useNavigate } from "react-router-dom";
import { getCurrentAdmin, logoutAdmin } from "./api/auth.js";
import Header from "./components/Header.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import ReviewDetailPage from "./pages/ReviewDetailPage.jsx";

function ProtectedLayout() {
  const [admin, setAdmin] = useState(null);
  const [authStatus, setAuthStatus] = useState("checking");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    getCurrentAdmin()
      .then((response) => {
        setAdmin(response.data.admin);
        setAuthStatus("signed-in");
      })
      .catch((requestError) => {
        if (requestError.response?.status === 401) {
          setAuthStatus("signed-out");
          return;
        }
        setError("Could not connect to DevPilot. Check that the backend is running.");
        setAuthStatus("error");
      });
  }, []);

  async function handleLogout() {
    try {
      await logoutAdmin();
      navigate("/login", { replace: true });
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        navigate("/login", { replace: true });
        return;
      }
      setError("Could not sign out. Try again.");
      setAuthStatus("error");
    }
  }

  if (authStatus === "checking") {
    return <main className="page-state">Checking your session…</main>;
  }
  if (authStatus === "error") {
    return <main className="page-state error-state">{error}</main>;
  }
  if (authStatus === "signed-out") {
    return <Navigate to="/login" replace />;
  }

  return (
    <>
      <Header username={admin.username} onLogout={handleLogout} />
      <Outlet />
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedLayout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/reviews/:reviewId" element={<ReviewDetailPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
