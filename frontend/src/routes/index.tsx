import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Navbar } from '../features/navigation';
import { RequireAuth } from '../features/auth';
import { HomePage, DashboardPage, LoginPage, RegisterPage } from '../pages';

export function AppRoutes() {
  return (
    <BrowserRouter>
      <div className="appLayout">
        <Navbar />
        <main className="mainContent">
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/" element={<RequireAuth><HomePage /></RequireAuth>} />
            <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
