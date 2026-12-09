import { useState, useEffect, useCallback } from 'react';
import {
  UserCheck,
  UserX,
  Trash2,
  Users,
  Shield,
  Clock,
  AlertTriangle,
  RefreshCw,
  Ban,
  Globe,
  Monitor,
  Activity,
  ShieldAlert,
  Server,
  Download,
  Search,
  Eye,
  Megaphone,
  Radio,
  FileText,
  Check,
  X,
  Sliders,
  Laptop,
  CheckCircle2,
  Info,
  Wrench,
  Sparkles,
} from 'lucide-react';

export interface AdminUserRecord {
  id: string;
  email: string;
  role: 'admin' | 'user';
  status: 'pending' | 'approved' | 'rejected' | 'banned';
  createdAt: string;
  plan?: 'trial' | 'pro' | 'unlimited';
  trialStartedAt?: string;
  trialExpiresAt?: string | null;
  daysRemaining?: number;
  hoursRemaining?: number;
  isTrialExpired?: boolean;
  signupIp?: string;
  lastLoginIp?: string;
  userAgent?: string;
  device?: string;
  browser?: string;
  os?: string;
  country?: string;
  city?: string;
  lastActiveAt?: string;
  loginCount?: number;
  banReason?: string;
  bannedAt?: string;
  adminNotes?: string;
}

export interface IpBanRecord {
  ip: string;
  bannedAt: string;
  reason: string;
  bannedBy: string;
  requestHits: number;
  lastHitAt?: string;
}

export interface SecurityAuditEvent {
  id: string;
  timestamp: string;
  type: string;
  actorEmail?: string;
  targetUserId?: string;
  targetEmail?: string;
  ip: string;
  deviceSummary?: string;
  country?: string;
  details: string;
}

export interface SystemStats {
  process: {
    pid: number;
    uptimeSeconds: number;
    nodeVersion: string;
    platform: string;
    arch: string;
  };
  memory: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
  };
  storage: {
    vaultItemsCount: number;
    vaultTotalBytes: number;
    vaultTotalMb: string;
    logsCount: number;
  };
  users: {
    total: number;
    pending: number;
    approved: number;
    banned: number;
  };
  firewall: {
    bannedIpsCount: number;
  };
  sockets: {
    connectedClients: number;
  };
}

interface AdminUsersTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
  refreshSignal?: number;
  onPendingCountChange?: (count: number) => void;
}

export function AdminUsersTab({
  apiFetch,
  refreshSignal = 0,
  onPendingCountChange,
}: AdminUsersTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<
    'users' | 'firewall' | 'telemetry' | 'audit' | 'broadcast' | 'export'
  >('users');

  // Users Tab state
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'banned'>('all');
  const [userSearch, setUserSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedUserDossier, setSelectedUserDossier] = useState<AdminUserRecord | null>(null);

  // Ban Modal state
  const [banModalUser, setBanModalUser] = useState<AdminUserRecord | null>(null);
  const [banReason, setBanReason] = useState('Suspicious automated activity / security violation');
  const [banIpAlso, setBanIpAlso] = useState(true);

  // Firewall Tab state
  const [ipBans, setIpBans] = useState<IpBanRecord[]>([]);
  const [manualIpToBan, setManualIpToBan] = useState('');
  const [manualIpReason, setManualIpReason] = useState('Threat detected by administrator');
  const [loadingBans, setLoadingBans] = useState(false);

  // Telemetry Tab state
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  // Audit Logs state
  const [auditLogs, setAuditLogs] = useState<SecurityAuditEvent[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');

  // Broadcast & Maintenance state
  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const [alertMessage, setAlertMessage] = useState('');
  const [alertLevel, setAlertLevel] = useState<'info' | 'warning' | 'critical'>('warning');

  // Notices / Errors
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const syncUsers = useCallback(
    (list: AdminUserRecord[]) => {
      setUsers(list);
      onPendingCountChange?.(list.filter((u) => u.status === 'pending').length);
    },
    [onPendingCountChange]
  );

  const fetchUsers = useCallback(async () => {
    setLoadingUsers(true);
    setError(null);
    try {
      const data = await apiFetch<{ users: AdminUserRecord[] }>('/api/admin/users');
      syncUsers(data.users || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoadingUsers(false);
    }
  }, [apiFetch, syncUsers]);

  const fetchIpBans = useCallback(async () => {
    setLoadingBans(true);
    try {
      const data = await apiFetch<{ bans: IpBanRecord[] }>('/api/admin/ip-bans');
      setIpBans(data.bans || []);
    } catch {
      // Ignore
    } finally {
      setLoadingBans(false);
    }
  }, [apiFetch]);

  const fetchTelemetry = useCallback(async () => {
    setLoadingStats(true);
    try {
      const data = await apiFetch<SystemStats>('/api/admin/system-stats');
      setStats(data);
    } catch {
      // Ignore
    } finally {
      setLoadingStats(false);
    }
  }, [apiFetch]);

  const fetchAuditLogs = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const data = await apiFetch<{ logs: SecurityAuditEvent[] }>('/api/admin/audit-logs');
      setAuditLogs(data.logs || []);
    } catch {
      // Ignore
    } finally {
      setLoadingAudit(false);
    }
  }, [apiFetch]);

  const fetchMaintenance = useCallback(async () => {
    try {
      const data = await apiFetch<{ enabled: boolean; message: string }>('/api/admin/maintenance');
      setMaintenanceEnabled(data.enabled);
      setMaintenanceMsg(data.message);
    } catch {
      // Ignore
    }
  }, [apiFetch]);

  useEffect(() => {
    void fetchUsers();
    void fetchIpBans();
    void fetchTelemetry();
    void fetchMaintenance();
  }, [fetchUsers, fetchIpBans, fetchTelemetry, fetchMaintenance, refreshSignal]);

  useEffect(() => {
    if (activeSubTab === 'firewall') void fetchIpBans();
    if (activeSubTab === 'telemetry') void fetchTelemetry();
    if (activeSubTab === 'audit') void fetchAuditLogs();
    if (activeSubTab === 'broadcast') void fetchMaintenance();
  }, [activeSubTab, fetchIpBans, fetchTelemetry, fetchAuditLogs, fetchMaintenance]);

  const handleAction = async (id: string, action: 'approve' | 'reject' | 'delete') => {
    setError(null);
    setNotice(null);
    setBusyId(id);
    try {
      let res: { users: AdminUserRecord[] };
      if (action === 'delete') {
        res = await apiFetch<{ users: AdminUserRecord[] }>(`/api/admin/users/${id}`, {
          method: 'DELETE',
        });
      } else {
        res = await apiFetch<{ users: AdminUserRecord[] }>(`/api/admin/users/${id}/${action}`, {
          method: 'POST',
        });
      }
      syncUsers(res.users || []);
      setNotice(
        action === 'approve'
          ? 'User approved & granted WhatsApp gateway access.'
          : action === 'reject'
            ? 'User registration rejected.'
            : 'User account removed.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} user.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmBanUser = async () => {
    if (!banModalUser) return;
    setBusyId(banModalUser.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ users: AdminUserRecord[] }>(
        `/api/admin/users/${banModalUser.id}/ban`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: banReason, banIp: banIpAlso }),
        }
      );
      syncUsers(res.users || []);
      setNotice(
        `User ${banModalUser.email} has been banned.${banIpAlso ? ` IP ${banModalUser.lastLoginIp || ''} added to firewall blocklist.` : ''}`
      );
      setBanModalUser(null);
      void fetchIpBans();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to ban user.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnbanUser = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await apiFetch<{ users: AdminUserRecord[] }>(`/api/admin/users/${id}/unban`, {
        method: 'POST',
      });
      syncUsers(res.users || []);
      setNotice('User unbanned & restored to approved status.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unban user.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRole = async (u: AdminUserRecord) => {
    const nextRole = u.role === 'admin' ? 'user' : 'admin';
    setBusyId(u.id);
    setError(null);
    try {
      const res = await apiFetch<{ users: AdminUserRecord[] }>(`/api/admin/users/${u.id}/role`, {
        method: 'POST',
        body: JSON.stringify({ role: nextRole }),
      });
      syncUsers(res.users || []);
      setNotice(`User ${u.email} role updated to ${nextRole}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualIpBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualIpToBan.trim()) return;
    setError(null);
    try {
      const res = await apiFetch<{ bans: IpBanRecord[] }>('/api/admin/ip-bans', {
        method: 'POST',
        body: JSON.stringify({ ip: manualIpToBan.trim(), reason: manualIpReason }),
      });
      setIpBans(res.bans || []);
      setManualIpToBan('');
      setNotice(`IP ${manualIpToBan.trim()} blocked immediately across all ports.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to block IP.');
    }
  };

  const handleUnbanIp = async (ip: string) => {
    setError(null);
    try {
      const res = await apiFetch<{ bans: IpBanRecord[] }>(`/api/admin/ip-bans/${encodeURIComponent(ip)}`, {
        method: 'DELETE',
      });
      setIpBans(res.bans || []);
      setNotice(`IP ${ip} removed from firewall blocklist.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unban IP.');
    }
  };

  const handleExtendTrial = async (id: string, days = 10) => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ users: AdminUserRecord[] }>(
        `/api/admin/users/${id}/extend-trial`,
        {
          method: 'POST',
          body: JSON.stringify({ days }),
        }
      );
      syncUsers(res.users || []);
      setNotice(`Extended user's free trial by +${days} days.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extend trial.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePlan = async (u: AdminUserRecord) => {
    const nextPlan = u.plan === 'pro' ? 'trial' : 'pro';
    setBusyId(u.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ users: AdminUserRecord[] }>(
        `/api/admin/users/${u.id}/plan`,
        {
          method: 'POST',
          body: JSON.stringify({ plan: nextPlan }),
        }
      );
      syncUsers(res.users || []);
      setNotice(`Updated ${u.email} to ${nextPlan.toUpperCase()} plan.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update plan.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleMaintenance = async () => {
    setError(null);
    try {
      const next = !maintenanceEnabled;
      const res = await apiFetch<{ enabled: boolean; message: string }>('/api/admin/maintenance', {
        method: 'POST',
        body: JSON.stringify({ enabled: next, message: maintenanceMsg }),
      });
      setMaintenanceEnabled(res.enabled);
      setNotice(`Maintenance mode ${res.enabled ? 'ENABLED' : 'DISABLED'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle maintenance.');
    }
  };

  const handlePublishAlert = async () => {
    setError(null);
    try {
      await apiFetch('/api/admin/broadcast-alert', {
        method: 'POST',
        body: JSON.stringify({ message: alertMessage, level: alertLevel }),
      });
      setNotice(alertMessage ? 'Emergency alert broadcast dispatched!' : 'Active alert cleared.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send alert.');
    }
  };

  const pendingCount = users.filter((u) => u.status === 'pending').length;
  const approvedCount = users.filter((u) => u.status === 'approved').length;
  const bannedCount = users.filter((u) => u.status === 'banned').length;

  const statusOrder: Record<AdminUserRecord['status'], number> = {
    pending: 0,
    approved: 1,
    rejected: 2,
    banned: 3,
  };

  const filteredUsers = users
    .filter((u) => (filter === 'all' ? true : u.status === filter))
    .filter((u) => {
      if (!userSearch.trim()) return true;
      const q = userSearch.toLowerCase();
      return (
        u.email.toLowerCase().includes(q) ||
        (u.signupIp && u.signupIp.includes(q)) ||
        (u.lastLoginIp && u.lastLoginIp.includes(q)) ||
        (u.country && u.country.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      const diff = statusOrder[a.status] - statusOrder[b.status];
      if (diff !== 0) return diff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  return (
    <div className="space-y-6">
      {/* Super Admin Command Center Banner */}
      <div className="bg-[#101622] border border-white/[0.08] rounded-2xl p-6 relative overflow-hidden shadow-2xl">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 via-purple-500 to-cyan-500" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[10px] px-2.5 py-0.5 rounded-full font-mono uppercase tracking-wider font-semibold">
                Super Admin Master Control
              </span>
              <span className="text-slate-500 text-xs">·</span>
              <span className="text-emerald-400 text-xs font-mono">marisel.ai.studio</span>
            </div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2.5 mt-1.5">
              <ShieldAlert className="w-5 h-5 text-emerald-400" />
              Multi-Tenant Governance, IP Threat Firewall & System Command Center
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Live IP address tracking, user approval gateways, brute-force & suspicious IP blocking, hardware telemetry, and global broadcast control.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleMaintenance()}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-2 transition cursor-pointer ${
                maintenanceEnabled
                  ? 'bg-rose-600 hover:bg-rose-500 border-rose-400/50 text-white shadow-lg shadow-rose-950/50'
                  : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-300'
              }`}
              title="Instantly enable or disable Portal Maintenance Mode"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                {maintenanceEnabled ? 'Maintenance: ON (Disable)' : 'Maintenance Mode: OFF'}
              </span>
            </button>
            <span
              className={`px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 ${
                pendingCount > 0
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                  : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{pendingCount} Pending</span>
            </span>
          </div>
        </div>

        {/* Sub-Tab Navigation Bar */}
        <div className="flex flex-wrap items-center gap-2 mt-6 pt-5 border-t border-white/[0.06]">
          {[
            { id: 'users', label: `Users & IP Records (${users.length})`, icon: Users },
            { id: 'firewall', label: `IP Firewall (${ipBans.length} Blocked)`, icon: Shield },
            { id: 'telemetry', label: 'Hardware Telemetry', icon: Server },
            { id: 'audit', label: 'Security Audit Trail', icon: FileText },
            { id: 'broadcast', label: 'Emergency Alerts & Maintenance', icon: Megaphone },
            { id: 'export', label: 'Export Data Center', icon: Download },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id as typeof activeSubTab)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer border ${
                  active
                    ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300 shadow'
                    : 'bg-[#151D2C] border-white/[0.06] text-slate-400 hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl p-3.5 text-rose-300 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-slate-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {notice && (
        <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3.5 text-emerald-300 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-slate-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. USERS & IP RECORDS TAB */}
      {activeSubTab === 'users' && (
        <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'all', label: `All (${users.length})` },
                { id: 'pending', label: `Pending (${pendingCount})` },
                { id: 'approved', label: `Approved (${approvedCount})` },
                { id: 'banned', label: `Banned (${bannedCount})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id as typeof filter)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                    filter === t.id
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#151D2C] border-white/[0.06] text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search email, IP, country..."
                  className="w-full bg-[#151D2C] border border-white/[0.08] rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="button"
                onClick={() => void fetchUsers()}
                className="p-2 bg-[#172033] hover:bg-[#1E293B] border border-white/[0.08] text-slate-300 rounded-lg transition"
                title="Refresh list"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {loadingUsers ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading user accounts...</div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No registered user accounts match the selected filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-4">User Account</th>
                    <th className="py-3 px-4">Client IP & Location</th>
                    <th className="py-3 px-4">Device & Browser</th>
                    <th className="py-3 px-4">Status & Role</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04] text-xs">
                  {filteredUsers.map((u) => {
                    const isSuperAdmin = u.email.toLowerCase() === 'affulnana112@gmail.com';
                    const isBusy = busyId === u.id;
                    return (
                      <tr key={u.id} className="hover:bg-white/[0.02] transition">
                        <td className="py-3 px-4">
                          <div className="font-medium text-white flex items-center gap-2">
                            <span>{u.email}</span>
                            {isSuperAdmin && (
                              <span className="bg-purple-500/15 text-purple-300 border border-purple-500/30 px-1.5 py-0.5 rounded text-[10px] font-mono">
                                Super Admin
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Joined: {new Date(u.createdAt).toLocaleDateString()} · Logins: {u.loginCount || 1}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-emerald-400 text-xs bg-[#151D2C] px-2 py-0.5 rounded border border-white/[0.06]">
                              {u.lastLoginIp || u.signupIp || '127.0.0.1'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
                            <Globe className="w-3 h-3 text-slate-500" />
                            <span>{u.country || 'Global'} {u.city ? `(${u.city})` : ''}</span>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="text-slate-300 flex items-center gap-1">
                            <Monitor className="w-3.5 h-3.5 text-slate-500" />
                            <span>{u.device || 'Desktop'} · {u.os || 'Linux'}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[160px]">
                            {u.browser || 'Web Browser'}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                                u.status === 'approved'
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                                  : u.status === 'pending'
                                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/25'
                                    : u.status === 'banned'
                                      ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                      : 'bg-slate-500/10 text-slate-400 border-slate-500/25'
                              }`}
                            >
                              {u.status}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400 capitalize">
                              ({u.role})
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] font-mono tabular-nums">
                            {u.plan === 'unlimited' || isSuperAdmin ? (
                              <span className="text-purple-300">Unlimited Plan</span>
                            ) : u.plan === 'pro' ? (
                              <span className="text-fuchsia-300">Pro Paid Plan</span>
                            ) : u.isTrialExpired ? (
                              <span className="text-rose-400 font-semibold">10d Trial Expired</span>
                            ) : (
                              <span className="text-amber-300">
                                10d Free Trial · {u.daysRemaining ?? 10}d left
                              </span>
                            )}
                          </div>
                          {u.status === 'banned' && u.banReason && (
                            <div className="text-[10px] text-rose-300/80 mt-1 max-w-[150px] truncate" title={u.banReason}>
                              {u.banReason}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedUserDossier(u)}
                              className="p-1.5 bg-[#151D2C] hover:bg-[#1C273B] text-slate-300 rounded-lg transition cursor-pointer"
                              title="Inspect Deep Security Dossier"
                            >
                              <Eye className="w-3.5 h-3.5 text-emerald-400" />
                            </button>

                            {!isSuperAdmin && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleExtendTrial(u.id, 10)}
                                  className="px-2 py-1 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 rounded-lg text-[11px] font-mono transition cursor-pointer"
                                  title="Add +10 days to free trial"
                                >
                                  +10d
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleTogglePlan(u)}
                                  className={`px-2 py-1 border rounded-lg text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                                    u.plan === 'pro'
                                      ? 'bg-fuchsia-500/20 border-fuchsia-400/40 text-fuchsia-200'
                                      : 'bg-[#151D2C] hover:bg-[#1C273B] border-white/[0.08] text-slate-300'
                                  }`}
                                  title={u.plan === 'pro' ? 'Switch back to Trial' : 'Upgrade user to Pro'}
                                >
                                  <Sparkles className="w-3 h-3" />
                                  <span>{u.plan === 'pro' ? 'Pro' : 'Set Pro'}</span>
                                </button>
                              </>
                            )}

                            {u.status !== 'approved' && u.status !== 'banned' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleAction(u.id, 'approve')}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-medium transition inline-flex items-center gap-1 cursor-pointer"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                            )}

                            {u.status === 'pending' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleAction(u.id, 'reject')}
                                className="px-2.5 py-1.5 bg-amber-600/80 hover:bg-amber-600 disabled:opacity-50 text-white rounded-lg text-xs font-medium transition inline-flex items-center gap-1 cursor-pointer"
                              >
                                <UserX className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            )}

                            {!isSuperAdmin && (
                              <>
                                {u.status === 'banned' ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleUnbanUser(u.id)}
                                    className="px-2 py-1 bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-medium transition"
                                  >
                                    Unban
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setBanModalUser(u)}
                                    className="p-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-lg transition"
                                    title="Ban user & block IP"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleToggleRole(u)}
                                  className="p-1.5 bg-[#151D2C] hover:bg-[#1C273B] text-slate-300 rounded-lg transition text-[11px]"
                                  title={`Toggle role (currently ${u.role})`}
                                >
                                  <Shield className="w-3.5 h-3.5 text-purple-400" />
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleAction(u.id, 'delete')}
                                  className="p-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-lg transition"
                                  title="Delete user record"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. IP FIREWALL TAB */}
      {activeSubTab === 'firewall' && (
        <div className="space-y-6">
          <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" />
              Manual IP Blacklist Rule Generator
            </h3>
            <p className="text-xs text-slate-400">
              Immediately blacklist any malicious, abusive, or scanner IP address across all incoming HTTP routes.
            </p>
            <form onSubmit={handleManualIpBan} className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
              <div className="sm:col-span-4">
                <input
                  type="text"
                  required
                  value={manualIpToBan}
                  onChange={(e) => setManualIpToBan(e.target.value)}
                  placeholder="e.g. 192.0.2.1 or 203.0.113.195"
                  className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl px-4 py-2.5 text-xs text-white font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="sm:col-span-6">
                <input
                  type="text"
                  value={manualIpReason}
                  onChange={(e) => setManualIpReason(e.target.value)}
                  placeholder="Reason for blocklist (e.g. Brute-force / Scraping)"
                  className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1.5 shadow"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Block IP</span>
                </button>
              </div>
            </form>
          </div>

          <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                Active IP Blacklist ({ipBans.length} Blocked Addresses)
              </h3>
              <button
                type="button"
                onClick={() => void fetchIpBans()}
                className="p-1.5 bg-[#172033] hover:bg-[#1E293B] border border-white/[0.08] text-slate-300 rounded-lg transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingBans ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {ipBans.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No IP addresses are currently blacklisted in the firewall.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                      <th className="py-2.5 px-3">Blocked IP</th>
                      <th className="py-2.5 px-3">Reason</th>
                      <th className="py-2.5 px-3">Banned By</th>
                      <th className="py-2.5 px-3">Hits Blocked</th>
                      <th className="py-2.5 px-3">Banned At</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04] text-xs">
                    {ipBans.map((ban) => (
                      <tr key={ban.ip} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-3 font-mono text-rose-400 font-semibold">{ban.ip}</td>
                        <td className="py-2.5 px-3 text-slate-300">{ban.reason}</td>
                        <td className="py-2.5 px-3 text-slate-400">{ban.bannedBy}</td>
                        <td className="py-2.5 px-3 font-mono text-amber-400">{ban.requestHits}</td>
                        <td className="py-2.5 px-3 text-slate-500 text-[11px]">
                          {new Date(ban.bannedAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleUnbanIp(ban.ip)}
                            className="px-2.5 py-1 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-medium transition cursor-pointer"
                          >
                            Unblock IP
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. HARDWARE TELEMETRY & RESOURCES TAB */}
      {activeSubTab === 'telemetry' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-5 space-y-2">
              <span className="text-xs text-slate-400 flex items-center justify-between">
                <span>Process RAM (RSS)</span>
                <Server className="w-3.5 h-3.5 text-emerald-400" />
              </span>
              <p className="text-2xl font-bold font-mono text-white">
                {stats?.memory.rssMb || 0} MB
              </p>
              <div className="w-full bg-[#151D2C] h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-500 h-full"
                  style={{ width: `${Math.min(100, ((stats?.memory.rssMb || 0) / 512) * 100)}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 font-mono">
                Heap Used: {stats?.memory.heapUsedMb} MB / {stats?.memory.heapTotalMb} MB
              </p>
            </div>

            <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-5 space-y-2">
              <span className="text-xs text-slate-400 flex items-center justify-between">
                <span>Server Uptime</span>
                <Clock className="w-3.5 h-3.5 text-teal-400" />
              </span>
              <p className="text-2xl font-bold font-mono text-white">
                {Math.floor((stats?.process.uptimeSeconds || 0) / 60)} min
              </p>
              <p className="text-[11px] text-slate-500 font-mono">
                PID: {stats?.process.pid} · Node {stats?.process.nodeVersion}
              </p>
              <p className="text-[11px] text-slate-500 font-mono capitalize">
                OS: {stats?.process.platform} ({stats?.process.arch})
              </p>
            </div>

            <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-5 space-y-2">
              <span className="text-xs text-slate-400 flex items-center justify-between">
                <span>View-Once Vault Disk</span>
                <Eye className="w-3.5 h-3.5 text-purple-400" />
              </span>
              <p className="text-2xl font-bold font-mono text-white">
                {stats?.storage.vaultTotalMb} MB
              </p>
              <p className="text-[11px] text-slate-500 font-mono">
                {stats?.storage.vaultItemsCount} media items recovered
              </p>
              <p className="text-[11px] text-slate-500 font-mono">
                {stats?.storage.logsCount} active security logs
              </p>
            </div>

            <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-5 space-y-2">
              <span className="text-xs text-slate-400 flex items-center justify-between">
                <span>Active WebSockets</span>
                <Radio className="w-3.5 h-3.5 text-cyan-400" />
              </span>
              <p className="text-2xl font-bold font-mono text-white">
                {stats?.sockets.connectedClients || 0}
              </p>
              <p className="text-[11px] text-slate-500 font-mono">
                Real-time dashboard telemetry streams
              </p>
              <p className="text-[11px] text-emerald-400 font-mono">
                Socket.IO transport: ws + polling
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4. SECURITY AUDIT TRAIL TAB */}
      {activeSubTab === 'audit' && (
        <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-400" />
                Security Audit Log Trail
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Immutable audit trail recording every signup, login, IP ban, role modification, and gateway connection attempt.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search audit trail..."
                className="bg-[#151D2C] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => void fetchAuditLogs()}
                className="p-1.5 bg-[#172033] hover:bg-[#1E293B] border border-white/[0.08] text-slate-300 rounded-lg transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="divide-y divide-white/[0.04] max-h-[460px] overflow-y-auto">
            {auditLogs
              .filter((log) => {
                if (!auditSearch.trim()) return true;
                const q = auditSearch.toLowerCase();
                return (
                  log.details.toLowerCase().includes(q) ||
                  log.ip.includes(q) ||
                  (log.actorEmail && log.actorEmail.toLowerCase().includes(q))
                );
              })
              .map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-emerald-400 font-semibold">{log.type.toUpperCase()}</span>
                      <span className="text-slate-500">·</span>
                      <span className="font-mono text-slate-400 text-[11px] bg-[#151D2C] px-1.5 py-0.5 rounded">
                        {log.ip}
                      </span>
                      {log.country && (
                        <span className="text-slate-500 text-[11px]">({log.country})</span>
                      )}
                    </div>
                    <p className="text-slate-200 mt-1">{log.details}</p>
                  </div>
                  <span className="font-mono text-slate-500 text-[11px] shrink-0">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* 5. EMERGENCY BROADCAST & MAINTENANCE TAB */}
      {activeSubTab === 'broadcast' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-emerald-400" />
              Emergency Broadcast Banner Alert
            </h3>
            <p className="text-xs text-slate-400">
              Push an immediate persistent announcement banner to every user connected to the dashboard.
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Alert Level</label>
                <div className="flex gap-2">
                  {(['info', 'warning', 'critical'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setAlertLevel(lvl)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer uppercase ${
                        alertLevel === lvl
                          ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-[#151D2C] border-white/[0.06] text-slate-400'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Broadcast Message</label>
                <textarea
                  rows={3}
                  value={alertMessage}
                  onChange={(e) => setAlertMessage(e.target.value)}
                  placeholder="e.g. System upgrade scheduled for 10:00 UTC. WhatsApp sessions will remain active."
                  className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={handlePublishAlert}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-medium cursor-pointer transition shadow"
                >
                  Publish Broadcast
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAlertMessage('');
                    handlePublishAlert();
                  }}
                  className="px-4 py-2 bg-[#151D2C] hover:bg-[#1C273B] text-slate-300 rounded-xl text-xs font-medium cursor-pointer border border-white/[0.08]"
                >
                  Clear Active Alert
                </button>
              </div>
            </div>
          </div>

          <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-amber-400" />
              Portal Maintenance Lock
            </h3>
            <p className="text-xs text-slate-400">
              When maintenance is enabled, public sign-ups and non-admin logins are gracefully held while administrators retain full access.
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Maintenance Notice</label>
                <textarea
                  rows={3}
                  value={maintenanceMsg}
                  onChange={(e) => setMaintenanceMsg(e.target.value)}
                  className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleToggleMaintenance}
                  className={`px-5 py-2.5 rounded-xl text-xs font-medium transition cursor-pointer flex items-center gap-2 ${
                    maintenanceEnabled
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-amber-600/80 hover:bg-amber-600 text-white'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>{maintenanceEnabled ? 'Deactivate Maintenance' : 'Activate Maintenance Mode'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. DATA EXPORT CENTER TAB */}
      {activeSubTab === 'export' && (
        <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-emerald-400" />
              Super Admin Data Export Center
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Export registered user accounts with IP footprints, security audit trails, and decryption keys for offline analysis.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <a
              href="/api/admin/export?type=users-csv"
              download="marisel_users.csv"
              className="p-5 bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] rounded-xl block space-y-2 transition"
            >
              <Users className="w-5 h-5 text-emerald-400" />
              <h4 className="text-sm font-semibold text-white">Users Database (CSV)</h4>
              <p className="text-xs text-slate-400">
                Includes User ID, email, role, status, signup IP, last login IP, device, and country.
              </p>
            </a>

            <a
              href="/api/admin/export?type=audit-json"
              download="marisel_audit_logs.json"
              className="p-5 bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] rounded-xl block space-y-2 transition"
            >
              <FileText className="w-5 h-5 text-teal-400" />
              <h4 className="text-sm font-semibold text-white">Security Audit Log (JSON)</h4>
              <p className="text-xs text-slate-400">
                Complete timeline of security events, timestamps, IP addresses, and administrative actions.
              </p>
            </a>

            <div className="p-5 bg-[#151D2C] border border-white/[0.08] rounded-xl space-y-2">
              <Shield className="w-5 h-5 text-purple-400" />
              <h4 className="text-sm font-semibold text-white">Firewall Rules Export</h4>
              <p className="text-xs text-slate-400">
                Active blacklisted IP addresses: <span className="font-mono text-emerald-400">{ipBans.length}</span>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* USER DOSSIER MODAL */}
      {selectedUserDossier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-[#101622] border border-white/[0.1] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-semibold text-white">Deep User Security Dossier</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserDossier(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-1 border-b border-white/[0.04]">
                <span className="text-slate-400">Account Email:</span>
                <span className="font-mono text-white font-medium">{selectedUserDossier.email}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.04]">
                <span className="text-slate-400">User ID:</span>
                <span className="font-mono text-slate-300">{selectedUserDossier.id}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.04]">
                <span className="text-slate-400">Signup IP:</span>
                <span className="font-mono text-emerald-400">{selectedUserDossier.signupIp || '127.0.0.1'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.04]">
                <span className="text-slate-400">Last Login IP:</span>
                <span className="font-mono text-emerald-400">{selectedUserDossier.lastLoginIp || '127.0.0.1'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.04]">
                <span className="text-slate-400">Location Footprint:</span>
                <span className="text-slate-200">
                  {selectedUserDossier.country || 'Global'} {selectedUserDossier.city ? `· ${selectedUserDossier.city}` : ''}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.04]">
                <span className="text-slate-400">Device & OS:</span>
                <span className="text-slate-200">{selectedUserDossier.device || 'Desktop'} · {selectedUserDossier.os || 'Linux'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.04]">
                <span className="text-slate-400">Browser:</span>
                <span className="text-slate-200">{selectedUserDossier.browser || 'Web Browser'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.04]">
                <span className="text-slate-400">Total Logins:</span>
                <span className="font-mono text-slate-200">{selectedUserDossier.loginCount || 1}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.04]">
                <span className="text-slate-400">Registered At:</span>
                <span className="text-slate-400">{new Date(selectedUserDossier.createdAt).toLocaleString()}</span>
              </div>
              {selectedUserDossier.userAgent && (
                <div className="py-1">
                  <span className="text-slate-400 block mb-1">Raw User Agent:</span>
                  <p className="font-mono text-[11px] text-slate-400 bg-[#0B1019] p-2 rounded-lg break-all">
                    {selectedUserDossier.userAgent}
                  </p>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedUserDossier(null)}
                className="px-4 py-2 bg-[#151D2C] hover:bg-[#1C273B] text-slate-200 rounded-lg text-xs font-medium"
              >
                Close Dossier
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BAN USER & IP MODAL */}
      {banModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="bg-[#101622] border border-rose-500/30 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl relative">
            <div className="flex items-center gap-2.5 pb-2 text-rose-400">
              <Ban className="w-5 h-5 shrink-0" />
              <h3 className="text-base font-bold text-white">Ban User & Blacklist IP</h3>
            </div>
            <p className="text-xs text-slate-300">
              You are applying an administrative ban to <strong className="text-white">{banModalUser.email}</strong>. This immediately revokes dashboard login and WhatsApp gateway access.
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Reason for Ban</label>
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  className="w-full bg-[#151D2C] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="p-3 bg-[#0B1019] rounded-xl border border-white/[0.06] flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-white">Block Client IP in Firewall</p>
                  <p className="text-[11px] font-mono text-emerald-400">{banModalUser.lastLoginIp || banModalUser.signupIp || '127.0.0.1'}</p>
                </div>
                <input
                  type="checkbox"
                  checked={banIpAlso}
                  onChange={(e) => setBanIpAlso(e.target.checked)}
                  className="w-4 h-4 rounded text-rose-600 focus:ring-0 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setBanModalUser(null)}
                className="px-4 py-2 bg-[#151D2C] hover:bg-[#1C273B] text-slate-300 rounded-lg text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={handleConfirmBanUser}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition shadow"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Confirm Ban & Block</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
