import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminPage } from './pages/AdminPage';
import { AllocationsPage, RoutesPage } from './pages/AllocationsRoutesPage';
import { DeliveriesPage, DriverTodayPage } from './pages/DeliveriesPage';
import { LiveMapPage } from './pages/LiveMapPage';
import { LoginPage } from './pages/LoginPage';
import { MaintenancePage, ReportsPage } from './pages/MaintenanceFuelReportsPage';
import { DriversPage, VehiclesPage } from './pages/VehiclesDriversPage';

function ProtectedRoutes() {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading FleetFlow...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <Layout />;
}

export function AppRoutes() {
  const { user } = useAuth();
  const defaultHome = user?.role === 'driver' ? '/driver/today' : user?.role === 'customer_service' ? '/deliveries' : '/map';

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoutes />}>
        <Route path="/" element={<Navigate to={defaultHome} replace />} />
        <Route path="/map" element={<LiveMapPage />} />
        <Route path="/vehicles" element={<VehiclesPage />} />
        <Route path="/drivers" element={<DriversPage />} />
        <Route path="/allocations" element={<AllocationsPage />} />
        <Route path="/routes" element={<RoutesPage />} />
        <Route path="/deliveries" element={<DeliveriesPage />} />
        <Route path="/driver/today" element={<DriverTodayPage />} />
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/admin" element={<AdminPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
