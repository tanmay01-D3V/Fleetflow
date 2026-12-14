import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface Vehicle {
  id: string;
  plate: string;
  vin: string;
  type: string;
  capacity: number;
  cityId: string;
  status: string;
  odometerKm: number;
  maintenanceBlocked: boolean;
}

interface Driver {
  id: string;
  name: string;
  licenceNo: string;
  licenceClass: string;
  licenceExpiry: string;
  contact: string;
  cityId: string;
  status: string;
  licenceExpired?: boolean;
  licenceExpiringSoon?: boolean;
}

interface City {
  id: string;
  name: string;
}

export function VehiclesPage() {
  const { user } = useAuth();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [plate, setPlate] = useState('');
  const [vin, setVin] = useState('');
  const [type, setType] = useState('Light Truck');
  const [capacity, setCapacity] = useState(2000);
  const [cityId, setCityId] = useState(user?.cityId ?? '11111111-1111-1111-1111-111111111101');
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const [vRes, cRes] = await Promise.all([
      apiFetch<{ vehicles: Vehicle[] }>('/vehicles'),
      apiFetch<{ cities: City[] }>('/cities'),
    ]);
    setVehicles(vRes.vehicles);
    setCities(cRes.cities);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const canEdit = user?.role === 'system_admin' || user?.role === 'fleet_manager';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/vehicles', {
        method: 'POST',
        body: JSON.stringify({ plate, vin, type, capacity: Number(capacity), cityId }),
      });
      setPlate('');
      setVin('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register vehicle');
    }
  };

  const handleRetire = async (id: string) => {
    await apiFetch(`/vehicles/${id}/retire`, { method: 'POST' });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-800">Vehicle Fleet</h2>
      </div>

      {canEdit && (
        <form onSubmit={handleCreate} className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Plate</label>
            <input required value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="MH-01-XY-1234" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">VIN</label>
            <input required value={vin} onChange={(e) => setVin(e.target.value)} placeholder="VIN000000000099" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
            <input required value={type} onChange={(e) => setType(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Capacity (kg)</label>
            <input type="number" required value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">City</label>
            <select value={cityId} onChange={(e) => setCityId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
            Register
          </button>
          {error && <div className="md:col-span-6 text-xs text-red-600">{error}</div>}
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Plate</th>
              <th className="px-4 py-3">VIN</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Capacity</th>
              <th className="px-4 py-3">Odometer</th>
              <th className="px-4 py-3">Status</th>
              {canEdit && <th className="px-4 py-3">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {vehicles.map((v) => (
              <tr key={v.id}>
                <td className="px-4 py-3 font-medium text-slate-900">{v.plate}</td>
                <td className="px-4 py-3 text-slate-600 font-mono text-xs">{v.vin}</td>
                <td className="px-4 py-3">{v.type}</td>
                <td className="px-4 py-3">{v.capacity} kg</td>
                <td className="px-4 py-3">{v.odometerKm} km</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    v.maintenanceBlocked ? 'bg-red-100 text-red-700' : v.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'
                  }`}>
                    {v.maintenanceBlocked ? 'Blocked (Maint)' : v.status}
                  </span>
                </td>
                {canEdit && (
                  <td className="px-4 py-3">
                    {v.status !== 'retired' && (
                      <button type="button" onClick={() => handleRetire(v.id)} className="text-xs text-red-600 hover:underline">
                        Retire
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

export function DriversPage() {
  const { user } = useAuth();
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [name, setName] = useState('');
  const [licenceNo, setLicenceNo] = useState('');
  const [licenceClass, setLicenceClass] = useState('HMV');
  const [licenceExpiry, setLicenceExpiry] = useState('2028-12-31');
  const [contact, setContact] = useState('+91-9800000000');
  const [cityId, setCityId] = useState(user?.cityId ?? '11111111-1111-1111-1111-111111111101');
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const [dRes, cRes] = await Promise.all([
      apiFetch<{ drivers: Driver[] }>('/drivers'),
      apiFetch<{ cities: City[] }>('/cities'),
    ]);
    setDrivers(dRes.drivers);
    setCities(cRes.cities);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const canEdit = user?.role === 'system_admin' || user?.role === 'fleet_manager';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/drivers', {
        method: 'POST',
        body: JSON.stringify({ name, licenceNo, licenceClass, licenceExpiry, contact, cityId }),
      });
      setName('');
      setLicenceNo('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register driver');
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold text-slate-800">Drivers & Licence Compliance</h2>

      {canEdit && (
        <form onSubmit={handleCreate} className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Licence No</label>
            <input required value={licenceNo} onChange={(e) => setLicenceNo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Class</label>
            <input required value={licenceClass} onChange={(e) => setLicenceClass(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Expiry</label>
            <input type="date" required value={licenceExpiry} onChange={(e) => setLicenceExpiry(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">City</label>
            <select value={cityId} onChange={(e) => setCityId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
            Register
          </button>
          {error && <div className="md:col-span-6 text-xs text-red-600">{error}</div>}
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Licence No</th>
              <th className="px-4 py-3">Class</th>
              <th className="px-4 py-3">Expiry</th>
              <th className="px-4 py-3">Compliance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {drivers.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-3 font-medium text-slate-900">{d.name}</td>
                <td className="px-4 py-3 font-mono text-xs">{d.licenceNo}</td>
                <td className="px-4 py-3">{d.licenceClass}</td>
                <td className="px-4 py-3">{d.licenceExpiry}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    d.licenceExpired ? 'bg-red-100 text-red-700' : d.licenceExpiringSoon ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                  }`}>
                    {d.licenceExpired ? 'Expired' : d.licenceExpiringSoon ? 'Expiring ≤ 30d' : 'Valid'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
