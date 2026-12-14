import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface MaintenanceTask {
  id: string;
  vehicleId: string;
  type: string;
  dueKm: number | null;
  dueDate: string | null;
  cost: number | null;
  status: string;
}

export function MaintenancePage() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<MaintenanceTask[]>([]);
  const [vehicles, setVehicles] = useState<{ id: string; plate: string }[]>([]);
  const [vehicleId, setVehicleId] = useState('');
  const [type, setType] = useState('Oil & Brake Service');
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10));
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const [mRes, vRes] = await Promise.all([
      apiFetch<{ tasks: MaintenanceTask[] }>('/maintenance/tasks'),
      apiFetch<{ vehicles: { id: string; plate: string }[] }>('/vehicles'),
    ]);
    setTasks(mRes.tasks);
    setVehicles(vRes.vehicles);
    if (!vehicleId && vRes.vehicles[0]) setVehicleId(vRes.vehicles[0].id);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const canWrite = user?.role === 'system_admin' || user?.role === 'maintenance_officer';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/maintenance/tasks', {
        method: 'POST',
        body: JSON.stringify({ vehicleId, type, dueDate }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create work order');
    }
  };

  const handleComplete = async (id: string) => {
    await apiFetch(`/maintenance/tasks/${id}/complete`, {
      method: 'POST',
      body: JSON.stringify({ cost: 4500 }),
    });
    await load();
  };

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold text-slate-800">Maintenance & Work Orders</h2>

      {canWrite && (
        <form onSubmit={handleCreate} className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Vehicle</label>
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Service Type</label>
            <input required value={type} onChange={(e) => setType(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Due Date</label>
            <input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
            Schedule Work Order
          </button>
          {error && <div className="md:col-span-4 text-xs text-red-600">{error}</div>}
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Vehicle</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Due</th>
              <th className="px-4 py-3">Cost</th>
              <th className="px-4 py-3">Status</th>
              {canWrite && <th className="px-4 py-3">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tasks.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-3 font-medium">{vehicles.find((v) => v.id === t.vehicleId)?.plate ?? t.vehicleId}</td>
                <td className="px-4 py-3">{t.type}</td>
                <td className="px-4 py-3 text-xs">{t.dueDate ?? '-'} {t.dueKm ? `/ ${t.dueKm} km` : ''}</td>
                <td className="px-4 py-3">{t.cost !== null ? `₹${t.cost}` : '—'}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    t.status === 'overdue' ? 'bg-red-100 text-red-700' : t.status === 'completed' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {t.status}
                  </span>
                </td>
                {canWrite && (
                  <td className="px-4 py-3">
                    {t.status !== 'completed' && (
                      <button type="button" onClick={() => handleComplete(t.id)} className="text-xs text-blue-600 hover:underline">
                        Mark Complete
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ReportsPage() {
  const [reportType, setReportType] = useState('fuel-efficiency');
  const [title, setTitle] = useState('');
  const [rows, setRows] = useState<Record<string, string | number>[]>([]);

  const loadReport = async (type = reportType) => {
    const res = await apiFetch<{ title: string; rows: Record<string, string | number>[] }>(`/reports/${type}`);
    setTitle(res.title);
    setRows(res.rows);
  };

  useEffect(() => {
    loadReport(reportType).catch(() => {});
  }, [reportType]);

  const handleDownload = async (format: 'csv' | 'pdf') => {
    const blob = await apiFetch<Blob>(`/reports/${reportType}?format=${format}`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${reportType}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-800">Operational Reports & Fuel</h2>
        <div className="flex flex-wrap items-center gap-2">
          <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
            <option value="fuel-efficiency">Fuel Efficiency</option>
            <option value="vehicle-utilisation">Vehicle Utilisation</option>
            <option value="on-time-delivery">On-Time Delivery</option>
            <option value="driver-performance">Driver Performance</option>
            <option value="maintenance-cost">Maintenance Cost</option>
          </select>
          <button type="button" onClick={() => handleDownload('csv')} className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium hover:bg-slate-50">
            Export CSV
          </button>
          <button type="button" onClick={() => handleDownload('pdf')} className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700">
            Export PDF
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
        <h3 className="text-sm font-semibold text-slate-700 mb-3">{title}</h3>
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500">No data available for this report.</p>
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                {columns.map((col) => <th key={col} className="px-4 py-2.5">{col}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, i) => (
                <tr key={i}>
                  {columns.map((col) => <td key={col} className="px-4 py-2.5">{String(r[col])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
