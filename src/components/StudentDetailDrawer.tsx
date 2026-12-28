import { useState } from 'react';
import { Check, Copy, Pencil, Printer, Trash2, X } from 'lucide-react';
import { StudentRecord } from '../types';
import { formatDisplayDate, formatTimestamp } from '../utils/studentHelpers';
import { SchoolSeal } from './SchoolSeal';

interface StudentDetailDrawerProps {
  record: StudentRecord | null;
  schoolName: string;
  schoolId: string;
  logoUrl?: string;
  onClose: () => void;
  onEdit: (record: StudentRecord) => void;
  onPrint: (record: StudentRecord) => void;
  onDelete: (record: StudentRecord) => void;
}

function computeAgeLabel(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const birth = new Date(y, m - 1, d);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const mDiff = today.getMonth() - birth.getMonth();
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age >= 5 && age <= 100 ? `${age} yrs old` : '';
}

function getInitials(lastName: string, firstName: string): string {
  const l = lastName.trim().charAt(0).toUpperCase();
  const f = firstName.trim().charAt(0).toUpperCase();
  return `${f}${l}` || 'S';
}

export function StudentDetailDrawer({
  record,
  schoolName,
  schoolId,
  logoUrl,
  onClose,
  onEdit,
  onPrint,
  onDelete,
}: StudentDetailDrawerProps) {
  const [copiedLrn, setCopiedLrn] = useState(false);

  if (!record) return null;

  const ageLabel = computeAgeLabel(record.dateOfBirth);

  const handleCopyLrn = async () => {
    try {
      await navigator.clipboard.writeText(record.lrn);
      setCopiedLrn(true);
      setTimeout(() => setCopiedLrn(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-school-950/40 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
      />

      <aside className="drawer-enter relative z-10 w-full max-w-md bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col">
        {/* Emerald Archival Dossier Header */}
        <div className="bg-school-950 text-white px-6 py-5 shrink-0">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div className="flex items-center gap-2.5">
              <SchoolSeal size="sm" logoUrl={logoUrl} className="ring-1 ring-white/25" />
              <div className="min-w-0">
                <p className="text-[11px] text-gold-300 font-medium tracking-wide uppercase">
                  Permanent Student Folio
                </p>
                <p className="text-xs text-slate-300 truncate">
                  {schoolName} {schoolId ? `· ${schoolId}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-md transition-colors cursor-pointer"
              aria-label="Close student dossier"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-4">
            <div className="w-13 h-13 rounded-full bg-gold-500/20 border border-gold-300/40 text-gold-100 font-display text-lg font-semibold flex items-center justify-center shrink-0">
              {getInitials(record.lastName, record.firstName)}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold leading-snug text-white truncate">
                {record.lastName.toUpperCase()}, {record.firstName}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 truncate">
                {record.middleName || 'No middle name'}
                {record.nameExtension ? ` · ${record.nameExtension}` : ''}
              </p>
              <button
                type="button"
                onClick={handleCopyLrn}
                className="inline-flex items-center gap-1.5 mt-2 text-xs font-mono text-gold-300 hover:text-gold-100 transition-colors cursor-pointer tabular-nums"
                title="Copy LRN to clipboard"
              >
                <span>LRN {record.lrn}</span>
                {copiedLrn ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Copy className="w-3 h-3 opacity-80" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Dossier Body */}
        <div className="flex-1 overflow-y-auto archive-scroll p-6 space-y-6">
          <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
            <div>
              <p className="text-[11px] font-medium text-slate-500">Last School Year</p>
              <p className="font-mono text-sm font-semibold text-slate-900 mt-0.5 tabular-nums">
                {record.lastSchoolYear}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Archive Status</p>
              <p
                className={`text-sm font-semibold mt-0.5 ${
                  record.status === 'Graduated' || record.status === 'Completed'
                    ? 'text-school-900'
                    : record.status === 'Transferred Out'
                    ? 'text-amber-700'
                    : record.status === 'Dropped'
                    ? 'text-red-700'
                    : 'text-slate-900'
                }`}
              >
                {record.status}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Grade Level</p>
              <p className="text-sm font-semibold text-slate-900 mt-0.5">{record.gradeLevel}</p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Section Attended</p>
              <p className="text-sm font-semibold text-slate-900 mt-0.5 truncate" title={record.sectionAttended}>
                {record.sectionAttended}
              </p>
            </div>
          </div>

          <div className="space-y-3.5 text-sm">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-2">
              Personal Details
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <span className="text-slate-500 text-xs">Date of Birth</span>
              <span className="col-span-2 text-slate-900 font-medium font-mono text-xs tabular-nums">
                {formatDisplayDate(record.dateOfBirth)}
                {ageLabel && <span className="font-sans text-slate-500 font-normal ml-2">({ageLabel})</span>}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <span className="text-slate-500 text-xs">Sex</span>
              <span className="col-span-2 text-slate-900 text-xs font-medium">{record.sex}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <span className="text-slate-500 text-xs">Name Extension</span>
              <span className="col-span-2 text-slate-900 text-xs font-medium">
                {record.nameExtension || 'None'}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-2">
              Filing Reference &amp; Remarks
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
              {record.remarks || 'No filing notes or archive cabinet reference recorded yet.'}
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 text-[11px] text-slate-500 space-y-1 font-mono tabular-nums">
            <p>Created: {formatTimestamp(record.createdAt)}</p>
            <p>Last updated: {formatTimestamp(record.updatedAt)}</p>
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(record);
            }}
            className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 transition-colors cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            Edit Record
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onPrint(record);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
            title="Print Individual Record Sheet"
          >
            <Printer className="w-4 h-4" />
            Print
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onDelete(record);
            }}
            className="p-2 text-slate-500 hover:text-red-700 bg-white border border-slate-300 hover:border-red-300 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
            title="Delete record"
            aria-label="Delete record"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </aside>
    </div>
  );
}
