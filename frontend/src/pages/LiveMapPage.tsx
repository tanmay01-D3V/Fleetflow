import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { AlertTriangle, Play, Radio, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface LivePosition {
  vehicleId: string;
  cityId: string;
  plate: string;
  lat: number;
  lon: number;
  speed: number;
  heading: number;
  deviceTs: string;
  status: 'moving' | 'idle' | 'offline' | 'maintenance';
}

interface City {
  id: string;
  name: string;
  code: string;
}

interface AlertItem {
  id: string;
  vehicleId: string;
  type: string;
  severity: string;
  message: string;
  raisedAt: string;
  clearedAt: string | null;
}

const STATUS_COLORS: Record<LivePosition['status'], string> = {
  moving: '#16a34a',
  idle: '#eab308',
  offline: '#dc2626',
  maintenance: '#64748b',
};

export function LiveMapPage() {
  const { t } = useAuth();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Map<string, L.CircleMarker>>(new Map());

  const [positions, setPositions] = useState<LivePosition[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [cityFilter, setCityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<LivePosition | null>(null);
  const [autoSim, setAutoSim] = useState(false);

  const loadData = useCallback(async () => {
    const params = new URLSearchParams();
    if (cityFilter) params.set('city', cityFilter);
    if (statusFilter) params.set('status', statusFilter);

    const [liveRes, alertRes] = await Promise.all([
      apiFetch<{ positions: LivePosition[] }>(`/tracking/live?${params.toString()}`),
      apiFetch<{ alerts: AlertItem[] }>('/alerts?active=true'),
    ]);
    setPositions(liveRes.positions);
    setAlerts(alertRes.alerts);
  }, [cityFilter, statusFilter]);

  useEffect(() => {
    apiFetch<{ cities: City[] }>('/cities').then((r) => setCities(r.cities)).catch(() => {});
  }, []);

  useEffect(() => {
    loadData().catch(() => {});
    const timer = setInterval(() => {
      loadData().catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [loadData]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current).setView([19.076, 72.8777], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  // Update markers whenever positions change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeIds = new Set(positions.map((p) => p.vehicleId));
    for (const [vid, marker] of markersRef.current.entries()) {
      if (!activeIds.has(vid)) {
        marker.remove();
        markersRef.current.delete(vid);
      }
    }

    for (const p of positions) {
      const color = STATUS_COLORS[p.status] ?? '#2563eb';
      let marker = markersRef.current.get(p.vehicleId);
      if (!marker) {
        marker = L.circleMarker([p.lat, p.lon], {
          radius: 9,
          color: '#ffffff',
          weight: 2,
          fillColor: color,
          fillOpacity: 0.95,
        }).addTo(map);
        marker.on('click', () => setSelected(p));
        markersRef.current.set(p.vehicleId, marker);
      } else {
        marker.setLatLng([p.lat, p.lon]);
        marker.setStyle({ fillColor: color });
      }
      marker.bindTooltip(`${p.plate} (${p.status}, ${p.speed} km/h)`);
    }
  }, [positions]);

  const handleSimStep = async () => {
    await apiFetch('/simulator/step', { method: 'POST', body: JSON.stringify({}) });
    await loadData();
  };

  const handleCheckOutage = async () => {
    await apiFetch('/simulator/step', { method: 'POST', body: JSON.stringify({ fault: 'SILENCE_CHECK' }) });
    await loadData();
  };

  useEffect(() => {
    if (!autoSim) return;
    const id = setInterval(() => {
      handleSimStep().catch(() => {});
    }, 3000);
    return () => clearInterval(id);
  });

  return (
    <div className="space-y-4">
      {/* Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">{t('allCities')}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">{t('allStatuses')}</option>
            <option value="moving">{t('moving')}</option>
            <option value="idle">{t('idle')}</option>
            <option value="offline">{t('offline')}</option>
            <option value="maintenance">{t('maintenanceStatus')}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSimStep()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{t('simulateStep')}</span>
          </button>
          <button
            type="button"
            onClick={() => setAutoSim((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border ${
              autoSim ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-white border-slate-300 text-slate-700'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>{autoSim ? 'Auto Sim: ON' : 'Auto Sim: OFF'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleCheckOutage()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-xs font-medium"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{t('simulateOutage')}</span>
          </button>
          <button
            type="button"
            onClick={() => loadData()}
            className="p-2 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Map + Side Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="lg:col-span-3 h-[520px] rounded-xl overflow-hidden border border-slate-200 bg-slate-200 shadow-xs">
          <div ref={mapContainerRef} className="w-full h-full" />
        </div>

        <div className="space-y-4">
          {/* Active Alerts */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-800">{t('activeAlerts')}</h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                {alerts.length}
              </span>
            </div>
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-500">All on-duty vehicles reporting normally.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {alerts.map((a) => (
                  <div key={a.id} className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs">
                    <div className="font-semibold text-red-800">{a.type}</div>
                    <div className="text-red-700 mt-0.5">{a.message}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Vehicle List / Selected Drawer */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-800 mb-3">
              Tracked Vehicles ({positions.length})
            </h2>
            {selected && (
              <div className="mb-3 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs space-y-1">
                <div className="font-bold text-blue-900">{selected.plate}</div>
                <div>Status: <span className="font-medium capitalize">{selected.status}</span></div>
                <div>Speed: {selected.speed} km/h | Heading: {selected.heading}°</div>
                <div className="text-slate-600">{selected.lat.toFixed(4)}, {selected.lon.toFixed(4)}</div>
              </div>
            )}
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {positions.map((p) => (
                <button
                  key={p.vehicleId}
                  type="button"
                  onClick={() => {
                    setSelected(p);
                    mapRef.current?.setView([p.lat, p.lon], 13);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-slate-50 border border-slate-100 text-left text-xs"
                >
                  <span className="font-medium text-slate-800">{p.plate}</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-medium text-white capitalize"
                    style={{ backgroundColor: STATUS_COLORS[p.status] }}
                  >
                    {p.status}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
