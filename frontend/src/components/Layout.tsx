import { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  ClipboardCheck,
  FileBarChart2,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  Route as RouteIcon,
  Shield,
  Truck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth, type UserRole } from '../context/AuthContext';
import type { Lang } from '../i18n/translations';

interface NavItem {
  to: string;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/map', labelKey: 'liveMap', icon: MapPin, roles: ['system_admin', 'fleet_manager', 'dispatcher', 'maintenance_officer'] },
  { to: '/vehicles', labelKey: 'vehicles', icon: Truck, roles: ['system_admin', 'fleet_manager', 'dispatcher', 'maintenance_officer'] },
  { to: '/drivers', labelKey: 'drivers', icon: Users, roles: ['system_admin', 'fleet_manager', 'dispatcher'] },
  { to: '/allocations', labelKey: 'allocations', icon: CalendarClock, roles: ['system_admin', 'fleet_manager', 'dispatcher'] },
  { to: '/routes', labelKey: 'routes', icon: RouteIcon, roles: ['system_admin', 'fleet_manager', 'dispatcher'] },
  { to: '/deliveries', labelKey: 'deliveries', icon: PackageCheck, roles: ['system_admin', 'fleet_manager', 'dispatcher', 'customer_service'] },
  { to: '/driver/today', labelKey: 'driverToday', icon: ClipboardCheck, roles: ['driver'] },
  { to: '/maintenance', labelKey: 'maintenance', icon: Wrench, roles: ['system_admin', 'fleet_manager', 'maintenance_officer', 'dispatcher'] },
  { to: '/reports', labelKey: 'fuelReports', icon: FileBarChart2, roles: ['system_admin', 'fleet_manager'] },
  { to: '/admin', labelKey: 'admin', icon: Shield, roles: ['system_admin', 'fleet_manager'] },
];

export function Layout() {
  const { user, lang, setLang, t, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!user) return null;

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-slate-900 text-slate-100 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
              <Truck className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-sm tracking-wide">{t('appTitle')}</div>
              <div className="text-[11px] text-slate-400">v1.0 Operations</div>
            </div>
          </div>
          <button
            type="button"
            className="lg:hidden text-slate-400 hover:text-white"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t(item.labelKey)}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-400 space-y-2">
          <div className="font-medium text-slate-200 truncate">{user.fullName}</div>
          <div className="uppercase tracking-wider text-[10px] text-blue-400">{user.role.replace('_', ' ')}</div>
          <button
            type="button"
            onClick={() => logout()}
            className="w-full mt-2 flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-800 hidden sm:block">{t('appSubtitle')}</h1>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1 text-xs font-medium">
              {(['en', 'hi', 'mr'] as Lang[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    lang === code ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>
            <Link
              to="/map"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-amber-600"
              title={t('activeAlerts')}
            >
              <AlertTriangle className="w-5 h-5" />
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
