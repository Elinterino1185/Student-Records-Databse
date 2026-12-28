import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Eye, Pencil, Printer, Search, X } from 'lucide-react';
import { StudentRecord } from '../types';
import { formatDisplayDate } from '../utils/studentHelpers';
import {
  matchesStudentSearch,
  SEARCH_FIELD_OPTIONS,
  SearchFieldOption,
} from '../utils/searchHelpers';

interface QuickSearchModalProps {
  open: boolean;
  students: StudentRecord[];
  initialQuery?: string;
  initialField?: SearchFieldOption;
  onClose: () => void;
  onViewDossier: (student: StudentRecord) => void;
  onEdit: (student: StudentRecord) => void;
  onPrint: (student: StudentRecord) => void;
  onApplyToDirectory: (query: string, field: SearchFieldOption) => void;
}

export function QuickSearchModal({
  open,
  students,
  initialQuery = '',
  initialField = 'all',
  onClose,
  onViewDossier,
  onEdit,
  onPrint,
  onApplyToDirectory,
}: QuickSearchModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [field, setField] = useState<SearchFieldOption>(initialField);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery);
    setField(initialField);
    const id = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [open, initialQuery, initialField]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const results = useMemo(() => {
    const trimmed = query.trim();
    const list = trimmed
      ? students.filter((s) => matchesStudentSearch(s, trimmed, field))
      : [...students].sort(
          (a, b) =>
            (b.updatedAt?.seconds ?? 0) - (a.updatedAt?.seconds ?? 0) ||
            a.lastName.localeCompare(b.lastName)
        );
    return list;
  }, [students, query, field]);

  if (!open) return null;

  const activeFieldMeta =
    SEARCH_FIELD_OPTIONS.find((opt) => opt.value === field) || SEARCH_FIELD_OPTIONS[0];
  const visibleResults = results.slice(0, 15);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (results.length === 1 && query.trim()) {
      onClose();
      onViewDossier(results[0]);
      return;
    }
    onApplyToDirectory(query, field);
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-school-950/50 backdrop-blur-[1px] pt-12 sm:pt-20 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Search student records"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        {/* Search Input Header */}
        <form onSubmit={handleSubmit} className="border-b border-slate-200">
          <div className="flex items-center gap-2.5 px-4 py-3">
            <Search className="w-5 h-5 text-school-900 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={activeFieldMeta.placeholder}
              className="flex-1 min-w-0 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-1 text-[11px] font-mono text-slate-500 bg-slate-100 border border-slate-200 rounded hover:bg-slate-200 cursor-pointer shrink-0"
            >
              Esc
            </button>
          </div>

          {/* Search Field Options */}
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 mr-1">Search in:</span>
              {SEARCH_FIELD_OPTIONS.map((opt) => {
                const active = field === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setField(opt.value);
                      inputRef.current?.focus();
                    }}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-school-900 text-white'
                        : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              {results.length.toLocaleString()} {results.length === 1 ? 'match' : 'matches'}
            </span>
          </div>
        </form>

        {/* Results List */}
        <div className="max-h-[55vh] overflow-y-auto archive-scroll divide-y divide-slate-100">
          {students.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-slate-900">No student records yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Import student files or add a record to search the archive.
              </p>
            </div>
          ) : visibleResults.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-slate-900">No matching learners found</p>
              <p className="text-xs text-slate-500 mt-1">
                Try switching &ldquo;Search in&rdquo; to All Fields or checking the LRN/spelling.
              </p>
            </div>
          ) : (
            visibleResults.map((student) => (
              <div
                key={student.id}
                onClick={() => {
                  onClose();
                  onViewDossier(student);
                }}
                className="px-4 py-3 hover:bg-school-50/70 transition-colors cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {student.lastName.toUpperCase()}, {student.firstName}
                      {student.middleName ? ` ${student.middleName}` : ''}
                      {student.nameExtension ? ` ${student.nameExtension}` : ''}
                    </p>
                    <span className="font-mono text-[11px] text-school-900 bg-school-50 border border-school-200 px-1.5 py-0.5 rounded tabular-nums shrink-0">
                      {student.lrn}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                    {student.gradeLevel} · {student.sectionAttended} · SY {student.lastSchoolYear}
                    {student.dateOfBirth ? ` · DOB ${formatDisplayDate(student.dateOfBirth)}` : ''}
                    {` · ${student.status}`}
                  </p>
                </div>

                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onViewDossier(student);
                    }}
                    className="p-1.5 text-slate-500 hover:text-school-900 hover:bg-school-100 rounded transition-colors cursor-pointer"
                    title="Open student dossier"
                    aria-label={`View ${student.lastName}, ${student.firstName}`}
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEdit(student);
                    }}
                    className="p-1.5 text-slate-500 hover:text-school-900 hover:bg-school-100 rounded transition-colors cursor-pointer"
                    title="Edit record"
                    aria-label={`Edit ${student.lastName}, ${student.firstName}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onPrint(student);
                    }}
                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                    title="Print individual record sheet"
                    aria-label={`Print ${student.lastName}, ${student.firstName}`}
                  >
                    <Printer className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Action */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 text-xs">
          <span className="text-slate-500 truncate">
            {results.length > visibleResults.length
              ? `Showing top ${visibleResults.length} of ${results.length.toLocaleString()} matches`
              : 'Click a learner to open their permanent dossier'}
          </span>
          <button
            type="button"
            onClick={() => {
              onApplyToDirectory(query, field);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-school-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Show in Directory
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
