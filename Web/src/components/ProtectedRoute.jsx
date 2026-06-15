import { Navigate, Outlet, useLocation } from "react-router-dom";
import { getSession } from "../services/session";

function ProtectedRoute({ roles }) {
  const session = getSession();
  const location = useLocation();

  if (!session?.token || !session?.user) {
    const params = new URLSearchParams();
    params.set("redirect", `${location.pathname}${location.search}`);
    if (location.pathname.startsWith("/my-exams/")) {
      params.set("role", "trainee");
    }
    return <Navigate to={`/login?${params.toString()}`} replace />;
  }

  if (roles && !roles.includes(session.user.role)) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}

export default ProtectedRoute;
