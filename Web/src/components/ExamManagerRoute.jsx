import { Navigate, Outlet } from "react-router-dom";
import { getSession } from "../services/session";

function ExamManagerRoute() {
  const session = getSession();
  if (!session?.user?.can_manage_company_exam) {
    return <Navigate to="/trainers" replace />;
  }
  return <Outlet />;
}

export default ExamManagerRoute;
