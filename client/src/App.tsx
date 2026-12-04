import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import LoginPage from './features/auth/LoginPage';
import Layout from './features/layout/Layout';
import DashboardPage from './features/dashboard/DashboardPage';
import PatientsPage from './features/patients/PatientsPage';
import PatientPage from './features/patients/PatientPage';
import VisitPage from './features/patients/VisitPage';
import CodesPage from './features/codes/CodesPage';
import ExercisesPage from './features/exercises/ExercisesPage';
import OutcomesPage from './features/outcomes/OutcomesPage';
import SchedulePage from './features/schedule/SchedulePage';
import MoneyPage from './features/money/MoneyPage';
import ReportsPage from './features/reports/ReportsPage';
import ConsentSignPage from './features/consent/ConsentSignPage';
import CodingPage from './features/coding/CodingPage';

function Protected() {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ padding: 40 }}>Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <Layout />;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/consent/:token" element={<ConsentSignPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route element={<Protected />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/patients" element={<PatientsPage />} />
          <Route path="/patients/:id" element={<PatientPage />} />
          <Route path="/visits/:id" element={<VisitPage />} />
          <Route path="/schedule" element={<SchedulePage />} />
          <Route path="/money" element={<MoneyPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/codes" element={<CodesPage />} />
          <Route path="/coding" element={<CodingPage />} />
          <Route path="/exercises" element={<ExercisesPage />} />
          <Route path="/outcomes" element={<OutcomesPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
