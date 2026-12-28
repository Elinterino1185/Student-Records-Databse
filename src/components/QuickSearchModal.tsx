import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowRight,
  ClipboardList,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Pencil,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { AuditLogEntry, ImportLog, StudentRecord } from '../types';
import {
  fetchAllSupportingDocuments,
  GlobalSupportingDocument,
} from '../services/recordsService';
import { formatBytes, formatShortTimestamp } from '../utils/documentStore';
import { formatDisplayDate, formatFullName } from '../utils/studentHelpers';
import {
  matchesStudentSearch,
  matchesTextTokens,
  rankStudentMatch,
  SEARCH_FIELD_OPTIONS,
  SearchFieldOption,
} from '../utils/searchHelpers';

interface QuickSearchModalProps {
  open: boolean;
  students: StudentRecord[];
  deletedStudents?: StudentRecord[];
  importLogs?: ImportLog[];
  auditLogs?: AuditLogEntry[];
  docsCacheVersion?: number;
  initialQuery?: string;
  initialField?: SearchFieldOption;
  onClose: () => void;
  onViewDossier: (student: StudentRecord) => void;
  onEdit: (student: StudentRecord) => void;
  onPrint: (student: StudentRecord) => void;
  onApplyToDirectory: (query: string, field: SearchFieldOption) => void;
  onOpenDocuments?: (opts: {
    subTab: 'vault' | 'import';
    query?: string;
    student?: StudentRecord | null;
  }) => void;
  onOpenAuditLog?: (opts: { tab: 'logs' | 'deleted'; query?: string }) => void;
}

export function QuickSearchModal({
  open,
  students,
  deletedStudents = [],
  importLogs = [],
  auditLogs = [],
  docsCacheVersion = 0,
  initialQuery = '',
  initialField = 'all',
  onClose,
  onViewDossier,
  onEdit,
  onPrint,
  onApplyToDirectory,
  onOpenDocuments,
  onOpenAuditLog,
}: QuickSearchModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [field, setField] = useState<SearchFieldOption>(initialField);
  const [allDocs, setAllDocs] = useState<GlobalSupportingDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const fetchedVersionRef = useRef<number>(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery);
    setField(initialField);
    const id = requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    });
    return () => cancelAnimationFrame(id);
  }, [open, initialQuery, initialField]);

  // Fetch supporting documents once per cache version when the modal opens (quota-friendly)
  useEffect(() => {
    if (!open) return;
    if (fetchedVersionRef.current === docsCacheVersion) return;
    let cancelled = false;
    setDocsLoading(true);
    fetchAllSupportingDocuments(200)
      .then((docs) => {
        if (!cancelled) {
          setAllDocs(docs);
          fetchedVersionRef.current = docsCacheVersion;
        }
      })
      .catch(() => {
        if (!cancelled) fetchedVersionRef.current = docsCacheVersion;
      })
      .finally(() => {
        if (!cancelled) setDocsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, docsCacheVersion]);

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

  const studentById = useMemo(() => {
    const map = new Map<string, StudentRecord>();
    for (const s of students) map.set(s.id, s);
    return map;
  }, [students]);

  const trimmed = query.trim();

  const studentResults = useMemo(() => {
    if (!trimmed) {
      return [...students].sort(
        (a, b) =>
          (b.updatedAt?.seconds ?? 0) - (a.updatedAt?.seconds ?? 0) ||
          a.lastName.localeCompare(b.lastName)
      );
    }
    return students
      .filter((s) => matchesStudentSearch(s, trimmed, field))
      .sort(
        (a, b) =>
          rankStudentMatch(b, trimmed) - rankStudentMatch(a, trimmed) ||
          a.lastName.localeCompare(b.lastName) ||
          a.firstName.localeCompare(b.firstName)
      );
  }, [students, trimmed, field]);

  const docResults = useMemo(() => {
    if (field !== 'all' || !trimmed) return [];
    return allDocs.filter((doc) => {
      const stu = studentById.get(doc.studentId);
      const ownerText = stu ? `${formatFullName(stu)} ${stu.lrn} ${stu.sectionAttended}` : doc.studentId;
      return matchesTextTokens(
        `${doc.fileName} ${doc.category} ${doc.notes} ${doc.uploadedByName} ${doc.mimeType} ${ownerText}`,
        trimmed
      );
    });
  }, [allDocs, studentById, trimmed, field]);

  const importResults = useMemo(() => {
    if (field !== 'all' || !trimmed) return [];
    return importLogs.filter((log) =>
      matchesTextTokens(
        `${log.fileName} ${log.importedByName} ${log.duplicateMode} batch import`,
        trimmed
      )
    );
  }, [importLogs, trimmed, field]);

  const deletedResults = useMemo(() => {
    if (field !== 'all' || !trimmed) return [];
    return deletedStudents.filter((s) => matchesStudentSearch(s, trimmed, 'all'));
  }, [deletedStudents, trimmed, field]);

  const auditResults = useMemo(() => {
    if (field !== 'all' || !trimmed) return [];
    return auditLogs
      .filter((entry) =>
        matchesTextTokens(
          `${entry.action.replace(/_/g, ' ')} ${entry.entityType} ${entry.entityLabel} ${entry.summary} ${entry.actorName} ${entry.entityId}`,
          trimmed
        )
      )
      .slice(0, 6);
  }, [auditLogs, trimmed, field]);

  if (!open) return null;

  const activeFieldMeta =
    SEARCH_FIELD_OPTIONS.find((opt) => opt.value === field) || SEARCH_FIELD_OPTIONS[0];
  const visibleStudents = studentResults.slice(0, trimmed ? 12 : 10);
  const visibleDocs = docResults.slice(0, 6);
  const visibleImports = importResults.slice(0, 5);
  const visibleDeleted = deletedResults.slice(0, 5);

  const totalMatches =
    studentResults.length +
    docResults.length +
    importResults.length +
    deletedResults.length +
    auditResults.length;

  const hasAnyResults =
    visibleStudents.length > 0 ||
    visibleDocs.length > 0 ||
    visibleImports.length > 0 ||
    visibleDeleted.length > 0 ||
    auditResults.length > 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) {
      onApplyToDirectory('', field);
      onClose();
      return;
    }

    if (
      studentResults.length === 1 &&
      docResults.length === 0 &&
      importResults.length === 0 &&
      deletedResults.length === 0
    ) {
      onClose();
      onViewDossier(studentResults[0]);
      return;
    }

    if (studentResults.length === 0 && docResults.length > 0 && onOpenDocuments) {
      onClose();
      onOpenDocuments({ subTab: 'vault', query: trimmed });
      return;
    }

    if (studentResults.length === 0 && importResults.length > 0 && onOpenDocuments) {
      onClose();
      onOpenDocuments({ subTab: 'vault', query: trimmed });
      return;
    }

    if (studentResults.length === 0 && deletedResults.length > 0 && onOpenAuditLog) {
      onClose();
      onOpenAuditLog({ tab: 'deleted', query: trimmed });
      return;
    }

    if (studentResults.length === 0 && auditResults.length > 0 && onOpenAuditLog) {
      onClose();
      onOpenAuditLog({ tab: 'logs', query: trimmed });
      return;
    }

    onApplyToDirectory(query, field);
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-black/70 backdrop-blur-[1px] pt-10 sm:pt-16 px-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-2xl workspace-card rounded-xl shadow-2xl overflow-hidden">
        <form onSubmit={handleSubmit} className="border-b border-navy-700">
          <div className="flex items-center gap-2.5 px-4 py-3 bg-navy-850">
            <Search className="w-5 h-5 text-cyan-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={activeFieldMeta.placeholder}
              className="flex-1 min-w-0 text-sm bg-transparent text-white placeholder:text-slate-500 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-1 text-[11px] font-mono text-slate-400 bg-navy-900 border border-navy-600 rounded hover:text-white cursor-pointer shrink-0"
            >
              Esc
            </button>
          </div>

          <div className="px-4 py-2.5 bg-navy-900 border-t border-navy-700/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-400 mr-1">Search in:</span>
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
                    className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-cyan-600 text-white'
                        : 'bg-navy-800 text-slate-300 border border-navy-700 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {totalMatches.toLocaleString()} {totalMatches === 1 ? 'match' : 'matches'}
              {docsLoading && field === 'all' ? ' · indexing files…' : ''}
            </span>
          </div>
        </form>

        <div className="max-h-[58vh] overflow-y-auto archive-scroll">
          {!hasAnyResults ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-white">
                {students.length === 0 && importLogs.length === 0 && allDocs.length === 0
                  ? 'No records or uploaded files yet'
                  : `No matches found for “${trimmed}”`}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {field !== 'all'
                  ? 'Switch "Search in" to All Fields to search learners, uploaded files, imports, and audit history.'
                  : 'Try fewer keywords, a partial LRN, a section name, or a filename.'}
              </p>
              {field !== 'all' && (
                <button
                  type="button"
                  onClick={() => setField('all')}
                  className="mt-4 px-3 py-1.5 text-xs font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 rounded-md hover:bg-cyan-500/20 cursor-pointer"
                >
                  Search All Fields &amp; Files
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-navy-700/70">
              {/* Active Students */}
              {visibleStudents.length > 0 && (
                <section>
                  <div className="px-4 py-1.5 bg-navy-900/90 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>
                      {trimmed ? 'Student Records' : 'Recent Student Records'} ({studentResults.length.toLocaleString()})
                    </span>
                    {studentResults.length > visibleStudents.length && (
                      <button
                        type="button"
                        onClick={() => {
                          onApplyToDirectory(query, field);
                          onClose();
                        }}
                        className="text-cyan-400 hover:text-cyan-300 cursor-pointer normal-case tracking-normal font-medium"
                      >
                        View all {studentResults.length.toLocaleString()}
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-navy-700/50">
                    {visibleStudents.map((student) => (
                      <div
                        key={student.id}
                        onClick={() => {
                          onClose();
                          onViewDossier(student);
                        }}
                        className="px-4 py-2.5 hover:bg-navy-750/70 transition-colors cursor-pointer flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {student.lastName.toUpperCase()}, {student.firstName}
                              {student.middleName ? ` ${student.middleName}` : ''}
                            </p>
                            <span className="font-mono text-[11px] text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-1.5 py-0.5 rounded tabular-nums shrink-0">
                              {student.lrn}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5 truncate tabular-nums">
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
                            className="p-1.5 text-slate-400 hover:text-cyan-300 hover:bg-navy-800 rounded cursor-pointer"
                            title="Open student workspace"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onEdit(student);
                            }}
                            className="p-1.5 text-slate-400 hover:text-blue-300 hover:bg-navy-800 rounded cursor-pointer"
                            title="Edit record"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onPrint(student);
                            }}
                            className="p-1.5 text-slate-400 hover:text-amber-300 hover:bg-navy-800 rounded cursor-pointer"
                            title="Print individual record sheet"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Uploaded Supporting Documents */}
              {visibleDocs.length > 0 && (
                <section>
                  <div className="px-4 py-1.5 bg-navy-900/90 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <FolderArchive className="w-3 h-3 text-emerald-400" />
                      Uploaded Supporting Documents ({docResults.length})
                    </span>
                    {onOpenDocuments && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenDocuments({ subTab: 'vault', query: trimmed });
                        }}
                        className="text-emerald-400 hover:text-emerald-300 cursor-pointer normal-case tracking-normal font-medium"
                      >
                        Open Documents
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-navy-700/50">
                    {visibleDocs.map((doc) => {
                      const stu = studentById.get(doc.studentId) || null;
                      return (
                        <button
                          key={`${doc.studentId}-${doc.id}`}
                          type="button"
                          onClick={() => {
                            onClose();
                            if (stu && onOpenDocuments) {
                              onOpenDocuments({ subTab: 'vault', query: doc.fileName, student: stu });
                            } else if (onOpenDocuments) {
                              onOpenDocuments({ subTab: 'vault', query: trimmed });
                            } else if (stu) {
                              onViewDossier(stu);
                            }
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-navy-750/70 transition-colors cursor-pointer flex items-center gap-3"
                        >
                          <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-white truncate">{doc.fileName}</p>
                            <p className="text-xs text-slate-400 truncate mt-0.5">
                              {doc.category} · {formatBytes(doc.fileSizeBytes)}
                              {stu ? ` · ${formatFullName(stu)} (${stu.lrn})` : ` · LRN ${doc.studentId}`}
                            </p>
                          </div>
                          <span className="text-[11px] font-mono text-emerald-300 shrink-0">
                            {doc.version}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Batch Imported Files */}
              {visibleImports.length > 0 && (
                <section>
                  <div className="px-4 py-1.5 bg-navy-900/90 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <FileSpreadsheet className="w-3 h-3 text-cyan-400" />
                      Batch Imported Files ({importResults.length})
                    </span>
                    {onOpenDocuments && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenDocuments({ subTab: 'vault', query: trimmed });
                        }}
                        className="text-cyan-400 hover:text-cyan-300 cursor-pointer normal-case tracking-normal font-medium"
                      >
                        View History
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-navy-700/50">
                    {visibleImports.map((log) => (
                      <button
                        key={log.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          if (onOpenDocuments) {
                            onOpenDocuments({ subTab: 'vault', query: log.fileName });
                          } else {
                            onApplyToDirectory(trimmed, 'all');
                          }
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-navy-750/70 transition-colors cursor-pointer flex items-center gap-3"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-cyan-400 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-white truncate">{log.fileName}</p>
                          <p className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                            {log.importedCount} imported · {log.updatedCount} updated · {log.skippedCount} skipped · by {log.importedByName}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0 whitespace-nowrap">
                          {formatShortTimestamp(log.createdAt)}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Soft-Deleted Records */}
              {visibleDeleted.length > 0 && (
                <section>
                  <div className="px-4 py-1.5 bg-navy-900/90 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Archive className="w-3 h-3" />
                      Soft-Deleted Records ({deletedResults.length})
                    </span>
                    {onOpenAuditLog && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAuditLog({ tab: 'deleted', query: trimmed });
                        }}
                        className="text-rose-300 hover:text-rose-200 cursor-pointer normal-case tracking-normal font-medium"
                      >
                        Open Recovery
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-navy-700/50">
                    {visibleDeleted.map((student) => (
                      <button
                        key={student.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAuditLog?.({ tab: 'deleted', query: student.lrn });
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-navy-750/70 transition-colors cursor-pointer flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-200 truncate">
                            {formatFullName(student)}
                          </p>
                          <p className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                            {student.lrn} · {student.gradeLevel} · {student.sectionAttended}
                          </p>
                        </div>
                        <span className="text-[11px] font-semibold text-rose-300 shrink-0">
                          Deleted
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Audit Activity Matches */}
              {auditResults.length > 0 && (
                <section>
                  <div className="px-4 py-1.5 bg-navy-900/90 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <ClipboardList className="w-3 h-3 text-amber-400" />
                      Audit Activity Matches ({auditResults.length})
                    </span>
                    {onOpenAuditLog && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAuditLog({ tab: 'logs', query: trimmed });
                        }}
                        className="text-amber-300 hover:text-amber-200 cursor-pointer normal-case tracking-normal font-medium"
                      >
                        View Log
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-navy-700/50">
                    {auditResults.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAuditLog?.({ tab: 'logs', query: trimmed });
                        }}
                        className="w-full text-left px-4 py-2 hover:bg-navy-750/70 transition-colors cursor-pointer flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-slate-200 truncate">
                            {entry.entityLabel} — {entry.summary}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            by {entry.actorName}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0 whitespace-nowrap">
                          {formatShortTimestamp(entry.createdAt)}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 bg-navy-900 border-t border-navy-700 flex items-center justify-between gap-3 text-xs">
          <span className="text-slate-400 truncate">
            Matches learners, uploaded files, batch imports, deleted records &amp; audit logs
          </span>
          <button
            type="button"
            onClick={() => {
              onApplyToDirectory(query, field);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-navy-750 border border-navy-600 rounded-md hover:bg-navy-700 cursor-pointer whitespace-nowrap"
          >
            Show in Directory
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
