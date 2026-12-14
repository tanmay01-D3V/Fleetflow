import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface Allocation {
  id: string;
  vehicleId: string;
  driverId: string;
  startTs: string;
  endTs: string;
  status: string;
}

interface StopItem {
  id?: string;
  seq: number;
  address: string;
  lat: number;
  lon: number;
  plannedEta?: string;
  status?: string;
}

interface RouteItem {
  id: string;
  allocationId: string;
  status: string;
  plannedEta: string | null;
  version: number;
  stops: StopItem[];
}

export function AllocationsPage() {
  const { user } = useAuth();
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [vehicles, setVehicles] = useState<{ id: string; plate: string }[]>([]);
  const [drivers, setDrivers] = useState<{ id: string; name: string }[]>([]);
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [startTs, setStartTs] = useState(() => new Date(Date.now() + 3600_000).toISOString().slice(0, 16));
  const [endTs, setEndTs] = useState(() => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 16));
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const [aRes, vRes, dRes] = await Promise.all([
      apiFetch<{ allocations: Allocation[] }>('/allocations'),
      apiFetch<{ vehicles: { id: string; plate: string }[] }>('/vehicles'),
      apiFetch<{ drivers: { id: string; name: string }[] }>('/drivers'),
    ]);
    setAllocations(aRes.allocations);
    setVehicles(vRes.vehicles);
    setDrivers(dRes.drivers);
    if (!vehicleId && vRes.vehicles[0]) setVehicleId(vRes.vehicles[0].id);
    if (!driverId && dRes.drivers[0]) setDriverId(dRes.drivers[0].id);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const canAllocate = user?.role === 'system_admin' || user?.role === 'dispatcher';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/allocations', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId,
          driverId,
          startTs: new Date(startTs).toISOString(),
          endTs: new Date(endTs).toISOString(),
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Allocation failed');
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold text-slate-800">Vehicle & Driver Allocations</h2>

      {canAllocate && (
        <form onSubmit={handleCreate} className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Vehicle</label>
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Driver</label>
            <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Start</label>
            <input type="datetime-local" value={startTs} onChange={(e) => setStartTs(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">End</label>
            <input type="datetime-local" value={endTs} onChange={(e) => setEndTs(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
            Allocate
          </button>
          {error && <div className="md:col-span-5 text-xs text-red-600 font-medium">{error}</div>}
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Trip ID</th>
              <th className="px-4 py-3">Vehicle</th>
              <th className="px-4 py-3">Driver</th>
              <th className="px-4 py-3">Window</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {allocations.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 font-mono text-xs">{a.id.slice(0, 8)}</td>
                <td className="px-4 py-3">{vehicles.find((v) => v.id === a.vehicleId)?.plate ?? a.vehicleId}</td>
                <td className="px-4 py-3">{drivers.find((d) => d.id === a.driverId)?.name ?? a.driverId}</td>
                <td className="px-4 py-3 text-xs">{new Date(a.startTs).toLocaleString()} → {new Date(a.endTs).toLocaleString()}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700 capitalize">{a.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RoutesPage() {
  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [newAddress, setNewAddress] = useState('Dadar Logistics Park, Mumbai');
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const res = await apiFetch<{ routes: RouteItem[] }>('/routes');
    setRoutes(res.routes);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const handleAddStop = async (route: RouteItem) => {
    setError(null);
    try {
      const nextStops = [
        ...route.stops.map((s) => ({ id: s.id, seq: s.seq, address: s.address, lat: s.lat, lon: s.lon, status: s.status })),
        { seq: route.stops.length + 1, address: newAddress, lat: 19.0178, lon: 72.8478 },
      ];
      await apiFetch(`/routes/${route.id}`, {
        method: 'PUT',
        body: JSON.stringify({ version: route.version, stops: nextStops }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update route');
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold text-slate-800">Routes & Stops (Optimistic Locking)</h2>
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      <div className="bg-white p-4 rounded-xl border border-slate-200 flex gap-3 items-center">
        <input
          value={newAddress}
          onChange={(e) => setNewAddress(e.target.value)}
          placeholder="New stop address"
          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
        />
      </div>

      <div className="space-y-4">
        {routes.map((r) => (
          <div key={r.id} className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-slate-800">
                Route {r.id.slice(0, 8)} <span className="text-xs text-slate-500">(v{r.version})</span>
              </div>
              <button
                type="button"
                onClick={() => handleAddStop(r)}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
              >
                + Add Stop & Recalculate ETA
              </button>
            </div>
            <div className="space-y-2">
              {r.stops.map((s) => (
                <div key={s.id ?? s.seq} className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 text-xs">
                  <span><strong className="mr-2">#{s.seq}</strong>{s.address}</span>
                  <span className="text-slate-500 capitalize">{s.status ?? 'pending'}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
