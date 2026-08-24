import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Navbar } from '../features/navigation';
import { HomePage, DashboardPage } from '../pages';

export function AppRoutes() {
  return (
    <BrowserRouter>
      <div className="appLayout">
        <Navbar />
        <main className="mainContent">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

