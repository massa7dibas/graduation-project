import { Navigate, Route, Routes } from "react-router-dom";
import MainLayout from "./layouts/MainLayout";
import HomePage from "./pages/home/HomePage";
import HrDashboardPage from "./pages/hr/HrDashboardPage";
import HrAssignmentsPage from "./pages/hr/HrAssignmentsPage";
import HrRecommendationsPage from "./pages/hr/HrRecommendationsPage";
import HrProgressPage from "./pages/hr/HrProgressPage";
import HrExamInvitationsPage from "./pages/hr/HrExamInvitationsPage";
import TrainersPage from "./pages/trainers/TrainersPage";
import TrainerExamManagerPage from "./pages/trainers/TrainerExamManagerPage";
import TrainerQuestionFormPage from "./pages/trainers/TrainerQuestionFormPage";
import TrainerExamPreviewPage from "./pages/trainers/TrainerExamPreviewPage";
import TrainerExamReviewsPage from "./pages/trainers/TrainerExamReviewsPage";
import TrainerExamReviewDetailsPage from "./pages/trainers/TrainerExamReviewDetailsPage";
import CompaniesPage from "./pages/companies/CompaniesPage";
import CompanyApplicationPage from "./pages/companies/CompanyApplicationPage";
import LoginPage from "./pages/auth/LoginPage";
import SignupPage from "./pages/auth/SignupPage";
import ForgotPasswordPage from "./pages/auth/ForgotPasswordPage";
import ProtectedRoute from "./components/ProtectedRoute";
import ExamManagerRoute from "./components/ExamManagerRoute";
import TraineePage from "./pages/trainee/TraineePage";
import SettingsPage from "./pages/settings/SettingsPage";
import TraineeExamPage from "./pages/trainee/TraineeExamPage";
import HrInterviewInvitationsPage from "./pages/hr/HrInterviewInvitationsPage";
import InterviewsPage from "./pages/interviews/InterviewsPage";
import InterviewRoomPage from "./pages/interviews/InterviewRoomPage";
import MainLandingPage from "./pages/home/MainLandingPage";
import AdminDashboardPage from "./pages/admin/AdminDashboardPage";
import AdminCompaniesPage from "./pages/admin/AdminCompaniesPage";
import AdminUniversitiesPage from "./pages/admin/AdminUniversitiesPage";
import UniversityDashboardPage from "./pages/university/UniversityDashboardPage";
import UniversityStudentsPage from "./pages/university/UniversityStudentsPage";
import UniversityContractsPage from "./pages/university/UniversityContractsPage";
import MessagesPage from "./pages/messages/MessagesPage";

function App() {
  return (
    <Routes>
      <Route path="/main" element={<MainLandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />

      <Route element={<ProtectedRoute roles={["trainer", "trainee"]} />}>
        <Route path="/interviews/:roomName" element={<InterviewRoomPage />} />
      </Route>

      <Route element={<ProtectedRoute roles={["trainee"]} />}>
        <Route path="/my-exams/:examId" element={<TraineeExamPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<MainLayout />}>
          <Route index element={<HomePage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route element={<ProtectedRoute roles={["hr"]} />}>
            <Route path="hr" element={<HrDashboardPage />} />
            <Route path="hr/assignments" element={<HrAssignmentsPage />} />
            <Route path="hr/exam-invitations" element={<HrExamInvitationsPage />} />
            <Route path="hr/interview-invitations" element={<HrInterviewInvitationsPage />} />
            <Route path="hr/recommendations" element={<HrRecommendationsPage />} />
            <Route path="hr/progress" element={<HrProgressPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={["admin"]} />}>
            <Route path="admin" element={<AdminDashboardPage />} />
            <Route path="admin/companies" element={<AdminCompaniesPage />} />
            <Route path="admin/universities" element={<AdminUniversitiesPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={["admin", "hr", "university", "trainer", "trainee"]} />}>
            <Route path="messages" element={<MessagesPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={["university"]} />}>
            <Route path="university" element={<UniversityDashboardPage />} />
            <Route path="university/students" element={<UniversityStudentsPage />} />
            <Route path="university/contracts" element={<UniversityContractsPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={["hr", "trainer"]} />}>
            <Route path="trainers" element={<TrainersPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={["trainer", "trainee"]} />}>
            <Route path="interviews" element={<InterviewsPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={["trainer"]} />}>
            <Route element={<ExamManagerRoute />}>
              <Route path="trainer-exams" element={<TrainerExamManagerPage />} />
              <Route path="trainer-exams/questions/new" element={<TrainerQuestionFormPage />} />
            </Route>
            <Route path="trainer-exam-preview/:examId" element={<TrainerExamPreviewPage />} />
            <Route path="trainer-reviews" element={<TrainerExamReviewsPage />} />
            <Route path="trainer-reviews/:attemptId" element={<TrainerExamReviewDetailsPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={["trainee"]} />}>
            <Route path="my-training" element={<TraineePage />} />
            <Route path="my-exams" element={<TraineePage />} />
            <Route path="companies" element={<CompaniesPage />} />
            <Route path="companies/apply/:companyId" element={<CompanyApplicationPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export default App;
