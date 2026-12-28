import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  History,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AuditAction, AuditLogEntry, StudentRecord } from '../types';
import { formatShortTimestamp } from '../utils/documentStore';
import { matchesStudentSearch, matchesTextTokens } from '../utils/searchHelpers';
import { formatFullName } from '../utils/studentHelpers';

interface AuditLogViewProps {
  auditLogs: AuditLogEntry[];
  deletedStudents: StudentRecord[];
  isAdmin: boolean;
  loadingLogs: boolean;
  externalNav?: { key: number; tab: 'logs' | 'deleted'; query?: string } | null;
  onRefreshLogs: () => void;
  onRestoreStudent: (student: StudentRecord) => Promise<void>;
  onPurgeStudent: (student: StudentRecord) => Promise<void>;
}

const ACTION_LABELS: Record<AuditAction, string> = {
  record_created: 'Created',
  record_updated: 'Updated',
  record_soft_deleted: 'Soft Deleted',
  record_restored: 'Restored',
  record_purged: 'Purged',
  transcript_saved: 'Grade Saved',
  transcript_deleted: 'Grade Deleted',
  document_uploaded: 'Doc Uploaded',
  document_deleted: 'Doc Deleted',
  batch_import: 'Batch Import',
  config_updated: 'Config Updated',
};

const ACTION_DOT: Record<AuditAction, string> = {
  record_created: 'bg-cyan-400',
  record_updated: 'bg-blue-400',
  record_soft_deleted: 'bg-rose-400',
  record_restored: 'bg-emerald-400',
  record_purged: 'bg-rose-600',
  transcript_saved: 'bg-amber-400',
  transcript_deleted: 'bg-rose-400',
  document_uploaded: 'bg-emerald-400',
  document_deleted: 'bg-rose-400',
  batch_import: 'bg-cyan-400',
  config_updated: 'bg-slate-400',
};

export function AuditLogView({
  auditLogs,
  deletedStudents,
  isAdmin,
  loadingLogs,
  externalNav,
  onRefreshLogs,
  onRestoreStudent,
  onPurgeStudent,
}: AuditLogViewProps) {
  const [tab, setTab] = useState<'logs' | 'deleted'>('logs');
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!externalNav) return;
    setTab(externalNav.tab);
    if (externalNav.query !== undefined) {
      setSearch(externalNav.query);
    }
  }, [externalNav]);

  const filteredLogs = useMemo(() => {
    const q = search.trim();
    return auditLogs.filter((entry) => {
      if (actionFilter !== 'all' && entry.action !== actionFilter) return false;
      if (!q) return true;
      return matchesTextTokens(
        `${entry.action.replace(/_/g, ' ')} ${entry.entityLabel} ${entry.summary} ${entry.actorName} ${entry.entityId}`,
        q
      );
    });
  }, [auditLogs, search, actionFilter]);

  const filteredDeleted = useMemo(() => {
    const q = search.trim();
    if (!q) return deletedStudents;
    return deletedStudents.filter((s) => matchesStudentSearch(s, q, 'all'));
  }, [deletedStudents, search]);

  const handleRestore = async (s: StudentRecord) => {
    setBusyId(s.id);
    try {
      await onRestoreStudent(s);
    } finally {
      setBusyId(null);
    }
  };

  const handlePurge = async (s: StudentRecord) => {
    setBusyId(s.id);
    try {
      await onPurgeStudent(s);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="workspace-card rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-bold text-white">Audit Log</h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300 bg-emerald-500/15 border border-emerald-500/35 rounded">
              <ShieldCheck className="w-3 h-3" />
              Immutable
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Append-only activity history and safe recovery for soft-deleted student records.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-navy-900 border border-navy-700 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'logs' ? 'bg-navy-700 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Activity Trail
          </button>
          <button
            type="button"
            onClick={() => setTab('deleted')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'deleted' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            Soft-Deleted ({deletedStudents.length})
          </button>
        </div>
      </div>

      {tab === 'logs' ? (
        <div className="workspace-card rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-navy-700 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search actor, learner, or action..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                />
              </div>
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200"
              >
                <option value="all">All Actions</option>
                {Object.entries(ACTION_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={onRefreshLogs}
              disabled={loadingLogs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-navy-800 border border-navy-600 rounded-md hover:text-white cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          <div className="overflow-x-auto archive-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-navy-800/80 border-b border-navy-700 text-slate-300 font-semibold">
                  <th className="px-4 py-2.5 whitespace-nowrap">Timestamp</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Action</th>
                  <th className="px-4 py-2.5">Record / Entity</th>
                  <th className="px-4 py-2.5">Summary</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-700/60">
                {loadingLogs && filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      Loading audit log…
                    </td>
                  </tr>
                ) : filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      No matching audit entries found.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-navy-800/40">
                      <td className="px-4 py-2.5 font-mono text-slate-400 whitespace-nowrap tabular-nums">
                        {formatShortTimestamp(log.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-slate-200 font-medium">
                          <span className={`w-2 h-2 rounded-full ${ACTION_DOT[log.action] || 'bg-slate-400'}`} />
                          {ACTION_LABELS[log.action] || log.action}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-200 font-medium max-w-[200px] truncate">
                        {log.entityLabel}
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">{log.summary}</td>
                      <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap">
                        {log.actorName}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="workspace-card rounded-xl overflow-hidden">
          {deletedStudents.length === 0 ? (
            <div className="p-12 text-center">
              <Archive className="w-9 h-9 text-slate-600 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-white">No soft-deleted records</p>
              <p className="text-xs text-slate-400 mt-1">
                Deleted learner records appear here first so you can restore them anytime.
              </p>
            </div>
          ) : (
            <div>
              <div className="px-5 py-3 border-b border-navy-700 flex items-center gap-2.5">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter soft-deleted records..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  />
                </div>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums ml-auto">
                  {filteredDeleted.length} of {deletedStudents.length}
                </span>
              </div>
              <div className="overflow-x-auto archive-scroll">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-navy-800/80 border-b border-navy-700 text-slate-300 font-semibold">
                      <th className="px-4 py-2.5">LRN</th>
                      <th className="px-4 py-2.5">Learner Name</th>
                      <th className="px-4 py-2.5">Last Grade &amp; Section</th>
                      <th className="px-4 py-2.5">Deleted By</th>
                      <th className="px-4 py-2.5">Deleted At</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-700/60">
                    {filteredDeleted.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                          No soft-deleted records match your search.
                        </td>
                      </tr>
                    ) : (
                      filteredDeleted.map((s) => (
                        <tr key={s.id} className="hover:bg-navy-800/40">
                          <td className="px-4 py-2.5 font-mono text-slate-300">{s.lrn}</td>
                          <td className="px-4 py-2.5 text-white font-semibold">{formatFullName(s)}</td>
                          <td className="px-4 py-2.5 text-slate-300">
                        {s.gradeLevel} · {s.sectionAttended}
                      </td>
                      <td className="px-4 py-2.5 text-slate-400">{s.deletedByName || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-400 whitespace-nowrap">
                        {formatShortTimestamp(s.deletedAt)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => handleRestore(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 rounded cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restore
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              disabled={busyId === s.id}
                              onClick={() => handlePurge(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 rounded cursor-pointer disabled:opacity-50"
                              title="Admin only: permanently erase from Firestore"
                            >
                              <Trash2 className="w-3 h-3" />
                              Purge
                            </button>
                          )}
                        </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
