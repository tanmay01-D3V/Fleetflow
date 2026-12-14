import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface DeliveryItem {
  id: string;
  stopId: string;
  trackingCode: string;
  status: 'Assigned' | 'PickedUp' | 'InTransit' | 'Delivered' | 'Failed';
  statusTs: string;
  address: string | null;
  proofType: string | null;
  proofRef: string | null;
}

export function DeliveriesPage() {
  const [deliveries, setDeliveries] = useState<DeliveryItem[]>([]);
  const [search, setSearch] = useState('');

  const load = async (q = '') => {
    const params = q ? `?trackingCode=${encodeURIComponent(q)}` : '';
    const res = await apiFetch<{ deliveries: DeliveryItem[] }>(`/deliveries${params}`);
    setDeliveries(res.deliveries);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-800">Deliveries & POD Lookup</h2>
        <div className="flex gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tracking code (e.g. FF-TRK-1001)"
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm w-64"
          />
          <button type="button" onClick={() => load(search)} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium">
            Search
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Tracking Code</th>
              <th className="px-4 py-3">Destination</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3">Proof</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {deliveries.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-3 font-mono font-medium text-slate-900">{d.trackingCode}</td>
                <td className="px-4 py-3">{d.address ?? '-'}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">{d.status}</span>
                </td>
                <td className="px-4 py-3 text-xs text-slate-500">{new Date(d.statusTs).toLocaleString()}</td>
                <td className="px-4 py-3 text-xs">{d.proofType ? `${d.proofType}: ${d.proofRef}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DriverTodayPage() {
  const { t } = useAuth();
  const [deliveries, setDeliveries] = useState<DeliveryItem[]>([]);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [otpInput, setOtpInput] = useState('OTP-4821');
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const res = await apiFetch<{ deliveries: DeliveryItem[] }>('/deliveries');
    setDeliveries(res.deliveries);
  };

  useEffect(() => {
    load().catch(() => {});
    const onOnline = async () => {
      setOffline(false);
      const queued = JSON.parse(localStorage.getItem('ff_offline_deliveries') ?? '[]') as {
        stopId: string;
        body: Record<string, unknown>;
      }[];
      if (queued.length > 0) {
        for (const item of queued) {
          await apiFetch(`/deliveries/${item.stopId}/status`, {
            method: 'POST',
            body: JSON.stringify(item.body),
          }).catch(() => {});
        }
        localStorage.removeItem('ff_offline_deliveries');
        load().catch(() => {});
      }
    };
    const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const nextAction = (status: DeliveryItem['status']): DeliveryItem['status'] | null => {
    if (status === 'Assigned') return 'PickedUp';
    if (status === 'PickedUp') return 'InTransit';
    if (status === 'InTransit') return 'Delivered';
    if (status === 'Failed') return 'Assigned';
    return null;
  };

  const handleAdvance = async (d: DeliveryItem, targetStatus: DeliveryItem['status']) => {
    setError(null);
    const body = {
      status: targetStatus,
      deviceTs: new Date().toISOString(),
      ...(targetStatus === 'Delivered' ? { proofType: 'otp', proofRef: otpInput } : {}),
    };

    if (offline) {
      const q = JSON.parse(localStorage.getItem('ff_offline_deliveries') ?? '[]');
      q.push({ stopId: d.stopId, body });
      localStorage.setItem('ff_offline_deliveries', JSON.stringify(q));
      setDeliveries((prev) => prev.map((x) => (x.id === d.id ? { ...x, status: targetStatus } : x)));
      return;
    }

    try {
      await apiFetch(`/deliveries/${d.stopId}/status`, { method: 'POST', body: JSON.stringify(body) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    }
  };

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <h2 className="text-lg font-bold text-slate-800">{t('driverToday')}</h2>
      {offline && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-xs font-medium">
          {t('offlineBanner')}
        </div>
      )}
      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>}

      <div className="bg-white p-3 rounded-xl border border-slate-200">
        <label className="block text-xs font-medium text-slate-600 mb-1">Delivery OTP / Photo Ref</label>
        <input value={otpInput} onChange={(e) => setOtpInput(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
      </div>

      <div className="space-y-3">
        {deliveries.map((d) => {
          const next = nextAction(d.status);
          return (
            <div key={d.id} className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-900">{d.trackingCode}</span>
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">{d.status}</span>
              </div>
              <div className="text-sm text-slate-700">{d.address}</div>
              {next && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleAdvance(d, next)}
                    className="flex-1 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
                  >
                    Mark {next}
                  </button>
                  {d.status === 'InTransit' && (
                    <button
                      type="button"
                      onClick={() => handleAdvance(d, 'Failed')}
                      className="px-4 py-2.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-sm font-medium border border-red-200"
                    >
                      Failed
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
