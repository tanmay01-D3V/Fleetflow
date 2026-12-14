import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface AuditItem {
  id: string;
  userId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  ts: string;
}

interface UserItem {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  lockedUntil: string | null;
}

export function AdminPage() {
  const { user } = useAuth();
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);

  useEffect(() => {
    apiFetch<{ auditLogs: AuditItem[] }>('/admin/audit-logs').then((r) => setAuditLogs(r.auditLogs)).catch(() => {});
    if (user?.role === 'system_admin') {
      apiFetch<{ users: UserItem[] }>('/admin/users').then((r) => setUsers(r.users)).catch(() => {});
    }
  }, [user?.role]);

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold text-slate-800">Administration & Audit Trail</h2>

      {user?.role === 'system_admin' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
          <h3 className="text-sm font-semibold text-slate-700 mb-3">System Users ({users.length})</h3>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2.5 font-medium">{u.fullName}</td>
                  <td className="px-4 py-2.5 text-slate-600">{u.email}</td>
                  <td className="px-4 py-2.5 uppercase text-xs font-semibold text-blue-700">{u.role}</td>
                  <td className="px-4 py-2.5 text-xs">{u.lockedUntil ? 'Locked' : u.isActive ? 'Active' : 'Inactive'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
        <h3 className="text-sm font-semibold text-slate-700 mb-3">Recent Audit Logs (Append-Only)</h3>
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Timestamp</th>
              <th className="px-4 py-2.5">Action</th>
              <th className="px-4 py-2.5">Entity</th>
              <th className="px-4 py-2.5">User</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {auditLogs.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-2 text-xs text-slate-500">{new Date(a.ts).toLocaleString()}</td>
                <td className="px-4 py-2 font-mono text-xs font-medium">{a.action}</td>
                <td className="px-4 py-2 text-xs">{a.entity}</td>
                <td className="px-4 py-2 text-xs text-slate-600">{a.userId ?? 'system'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
