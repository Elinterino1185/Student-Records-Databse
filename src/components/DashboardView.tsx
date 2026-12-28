import { useMemo } from 'react';
import {
  Archive,
  ArrowRight,
  Calendar,
  FileText,
  FolderArchive,
  History,
  Printer,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { AuditLogEntry, SchoolConfig, StudentRecord } from '../types';
import { formatTimeOnly } from '../utils/documentStore';
import { ArchiveInsights } from './ArchiveInsights';

interface DashboardViewProps {
  students: StudentRecord[];
  deletedCount: number;
  auditLogs: AuditLogEntry[];
  schoolConfig: SchoolConfig;
  activeGrade: string;
  activeSchoolYear: string;
  activeStatus: string;
  onToggleGrade: (grade: string) => void;
  onToggleSchoolYear: (sy: string) => void;
  onToggleStatus: (status: string) => void;
  onOpenRecords: () => void;
  onOpenAddStudent: () => void;
  onOpenDocuments: () => void;
  onOpenAuditLog: () => void;
  onOpenReports: () => void;
}

const ACTION_DOT_COLOR: Record<string, string> = {
  record_created: 'bg-cyan-400',
  record_updated: 'bg-blue-400',
  record_soft_deleted: 'bg-rose-400',
  record_restored: 'bg-emerald-400',
  record_purged: 'bg-rose-500',
  transcript_saved: 'bg-amber-400',
  transcript_deleted: 'bg-rose-400',
  document_uploaded: 'bg-emerald-400',
  document_deleted: 'bg-rose-400',
  batch_import: 'bg-cyan-400',
  config_updated: 'bg-slate-400',
};

export function DashboardView({
  students,
  deletedCount,
  auditLogs,
  schoolConfig,
  activeGrade,
  activeSchoolYear,
  activeStatus,
  onToggleGrade,
  onToggleSchoolYear,
  onToggleStatus,
  onOpenRecords,
  onOpenAddStudent,
  onOpenDocuments,
  onOpenAuditLog,
  onOpenReports,
}: DashboardViewProps) {
  const stats = useMemo(() => {
    const male = students.filter((s) => s.sex === 'Male').length;
    const female = students.filter((s) => s.sex === 'Female').length;
    const schoolYears = new Set(students.map((s) => s.lastSchoolYear).filter(Boolean)).size;
    const enrolled = students.filter((s) => s.status === 'Enrolled').length;
    return { male, female, schoolYears, enrolled };
  }, [students]);

  const recentLogs = auditLogs.slice(0, 6);

  return (
    <div className="space-y-5">
      {/* Compact Institutional Hero Header */}
      <div className="workspace-card rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="min-w-0">
          <p className="text-xs text-cyan-400 font-mono tracking-wide uppercase">
            {schoolConfig.division || 'Camarines Sur'} · School ID {schoolConfig.schoolId || '302029'} · Permanent Archive
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            {schoolConfig.schoolName}
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl leading-relaxed">
            Centralized permanent student record workspace for learner profiles, grade transcripts, SHA-256 verified documents, and immutable audit tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenAddStudent}
            className="action-btn-teal inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-md cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Record
          </button>
          <button
            type="button"
            onClick={onOpenDocuments}
            className="action-btn-emerald inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-md cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload &amp; Import
          </button>
          <button
            type="button"
            onClick={onOpenReports}
            className="action-btn-amber inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Reports
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="workspace-card rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-medium">Active Learners</span>
            <Users className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-white tabular-nums mt-2">
            {students.length.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {stats.enrolled.toLocaleString()} currently enrolled
          </p>
        </div>

        <div className="workspace-card rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-medium">Male / Female</span>
            <FileText className="w-4 h-4 text-blue-400" />
          </div>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-white tabular-nums mt-2">
            {stats.male.toLocaleString()} <span className="text-slate-500">/</span>{' '}
            {stats.female.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Permanent dossier distribution
          </p>
        </div>

        <div className="workspace-card rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-medium">School Years</span>
            <Calendar className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-white tabular-nums mt-2">
            {stats.schoolYears}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Indexed academic cohorts
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAuditLog}
          className="workspace-card rounded-xl p-4 flex flex-col justify-between text-left hover:border-navy-500 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-400 w-full">
            <span className="text-xs font-medium">Soft-Deleted</span>
            <Archive className="w-4 h-4 text-rose-400" />
          </div>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-white tabular-nums mt-2">
            {deletedCount}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Restorable in Audit Log
          </p>
        </button>
      </div>

      {/* Interactive Breakdown Charts */}
      <ArchiveInsights
        students={students}
        activeGrade={activeGrade}
        activeSchoolYear={activeSchoolYear}
        activeStatus={activeStatus}
        onToggleGrade={(g) => {
          onToggleGrade(g);
          onOpenRecords();
        }}
        onToggleSchoolYear={(sy) => {
          onToggleSchoolYear(sy);
          onOpenRecords();
        }}
        onToggleStatus={(st) => {
          onToggleStatus(st);
          onOpenRecords();
        }}
        onGoToImport={onOpenDocuments}
      />

      {/* Lower Row: Recent Immutable Audit Log & Quick Navigation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 workspace-card rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-rose-400" />
              <h2 className="font-display text-sm font-semibold text-white">
                Recent Audit Trail
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenAuditLog}
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              View full log
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentLogs.length === 0 ? (
            <div className="py-8 text-center">
              <ShieldCheck className="w-7 h-7 text-slate-600 mx-auto mb-2" />
              <p className="text-sm text-slate-400">No audit events recorded yet.</p>
              <p className="text-xs text-slate-500 mt-1">
                Every create, edit, soft delete, upload, and transcript update is logged immutably here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-navy-700/70">
              {recentLogs.map((log) => (
                <li key={log.id} className="py-2.5 flex items-start gap-3">
                  <span
                    className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                      ACTION_DOT_COLOR[log.action] || 'bg-slate-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-200 leading-snug">
                      <span className="font-mono text-slate-400 mr-2 tabular-nums">
                        {formatTimeOnly(log.createdAt)}
                      </span>
                      {log.summary}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {log.actorName} · {log.entityLabel}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-5 workspace-card rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-white mb-3">
              Archive Integrity &amp; Workflows
            </h2>
            <div className="space-y-3">
              <div className="workspace-subcard rounded-lg p-3.5 flex items-start gap-3">
                <FolderArchive className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-100">
                    SHA-256 Document Versioning
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    Every uploaded credential computes a client-side SHA-256 checksum and automatically increments versions (v1.0, v1.1…).
                  </p>
                </div>
              </div>
              <div className="workspace-subcard rounded-lg p-3.5 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-100">
                    Soft Delete &amp; Immutable Logs
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    Deleting a record moves it to Soft-Deleted Records for safe recovery. Audit entries cannot be altered or erased.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenRecords}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-navy-750 hover:bg-navy-700 border border-navy-600 rounded-md transition-colors cursor-pointer"
          >
            Open Student Records Workspace
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
