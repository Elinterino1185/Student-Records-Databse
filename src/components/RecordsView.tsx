import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppPreferences,
  SchoolConfig,
  SortDir,
  SortField,
  STATUS_OPTIONS,
  StudentRecord,
} from '../types';
import {
  exportStudentsToCSV,
  exportStudentsToXLSX,
  formatDisplayDate,
  gradeSortValue,
} from '../utils/studentHelpers';
import {
  matchesStudentSearch,
  SEARCH_FIELD_OPTIONS,
  SearchFieldOption,
} from '../utils/searchHelpers';
import { ArchiveInsights } from './ArchiveInsights';

interface RecordsViewProps {
  students: StudentRecord[];
  schoolConfig: SchoolConfig;
  preferences: AppPreferences;
  loading: boolean;
  externalSearch?: { key: number; query: string; field: SearchFieldOption } | null;
  onAddNew: () => void;
  onOpenWorkspace: (record: StudentRecord) => void;
  onEdit: (record: StudentRecord) => void;
  onDeleteOne: (record: StudentRecord) => Promise<void>;
  onDeleteBatch: (ids: string[]) => Promise<void>;
  onPrintSingle: (record: StudentRecord) => void;
  onPrintFiltered: (filtered: StudentRecord[], filterLabel: string) => void;
  onGoToImport: () => void;
}

const PAGE_SIZES = [25, 50, 100];

function getInitials(lastName: string, firstName: string): string {
  return `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase() || 'S';
}

export function RecordsView({
  students,
  schoolConfig,
  preferences,
  loading,
  externalSearch,
  onAddNew,
  onOpenWorkspace,
  onEdit,
  onDeleteOne,
  onDeleteBatch,
  onPrintSingle,
  onPrintFiltered,
  onGoToImport,
}: RecordsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [searchField, setSearchField] = useState<SearchFieldOption>('all');
  const [filterSchoolYear, setFilterSchoolYear] = useState('all');
  const [filterGrade, setFilterGrade] = useState('all');
  const [filterSection, setFilterSection] = useState('all');
  const [filterSex, setFilterSex] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [sortField, setSortField] = useState<SortField>('lastName');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(preferences.defaultPageSize);
  const [compactRows, setCompactRows] = useState(preferences.compactTable);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmDeleteBatch, setConfirmDeleteBatch] = useState(false);
  const [deletingRecord, setDeletingRecord] = useState<StudentRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!externalSearch) return;
    setSearchTerm(externalSearch.query);
    setSearchField(externalSearch.field);
    setPage(1);
  }, [externalSearch]);

  const schoolYears = useMemo(
    () => Array.from(new Set(students.map((s) => s.lastSchoolYear).filter(Boolean))).sort().reverse(),
    [students]
  );

  const grades = useMemo(
    () =>
      Array.from(new Set(students.map((s) => s.gradeLevel).filter(Boolean))).sort(
        (a, b) => gradeSortValue(a) - gradeSortValue(b) || a.localeCompare(b)
      ),
    [students]
  );

  const sections = useMemo(() => {
    const base =
      filterGrade === 'all' ? students : students.filter((s) => s.gradeLevel === filterGrade);
    return Array.from(new Set(base.map((s) => s.sectionAttended).filter(Boolean))).sort();
  }, [students, filterGrade]);

  const filtered = useMemo(() => {
    const matched = students.filter((s) => {
      if (filterSchoolYear !== 'all' && s.lastSchoolYear !== filterSchoolYear) return false;
      if (filterGrade !== 'all' && s.gradeLevel !== filterGrade) return false;
      if (filterSection !== 'all' && s.sectionAttended !== filterSection) return false;
      if (filterSex !== 'all' && s.sex !== filterSex) return false;
      if (filterStatus !== 'all' && s.status !== filterStatus) return false;
      return matchesStudentSearch(s, searchTerm, searchField);
    });

    return [...matched].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'lrn':
          cmp = a.lrn.localeCompare(b.lrn);
          break;
        case 'lastName':
          cmp = a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName);
          break;
        case 'lastSchoolYear':
          cmp = a.lastSchoolYear.localeCompare(b.lastSchoolYear) || a.lastName.localeCompare(b.lastName);
          break;
        case 'gradeLevel':
          cmp = gradeSortValue(a.gradeLevel) - gradeSortValue(b.gradeLevel) || a.lastName.localeCompare(b.lastName);
          break;
        case 'sectionAttended':
          cmp = a.sectionAttended.localeCompare(b.sectionAttended) || a.lastName.localeCompare(b.lastName);
          break;
        case 'dateOfBirth':
          cmp = (a.dateOfBirth || '').localeCompare(b.dateOfBirth || '');
          break;
        case 'updatedAt':
          cmp = (a.updatedAt?.seconds ?? 0) - (b.updatedAt?.seconds ?? 0);
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    students,
    searchTerm,
    searchField,
    filterSchoolYear,
    filterGrade,
    filterSection,
    filterSex,
    filterStatus,
    sortField,
    sortDir,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  const hasDropdownFilters =
    filterSchoolYear !== 'all' ||
    filterGrade !== 'all' ||
    filterSection !== 'all' ||
    filterSex !== 'all' ||
    filterStatus !== 'all';

  const hiddenMatchesCount = useMemo(() => {
    if (!searchTerm.trim() || !hasDropdownFilters || filtered.length > 0) return 0;
    return students.filter((s) => matchesStudentSearch(s, searchTerm, searchField)).length;
  }, [students, searchTerm, searchField, hasDropdownFilters, filtered.length]);

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    searchField !== 'all' ||
    hasDropdownFilters;

  const maleCount = useMemo(() => filtered.filter((s) => s.sex === 'Male').length, [filtered]);
  const femaleCount = useMemo(() => filtered.filter((s) => s.sex === 'Female').length, [filtered]);

  const clearDropdownFiltersOnly = () => {
    setFilterSchoolYear('all');
    setFilterGrade('all');
    setFilterSection('all');
    setFilterSex('all');
    setFilterStatus('all');
    setPage(1);
  };

  const resetFilters = () => {
    setSearchTerm('');
    setSearchField('all');
    clearDropdownFiltersOnly();
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-cyan-400" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-cyan-400" />
    );
  };

  const allOnPageSelected =
    pageRows.length > 0 && pageRows.every((row) => selectedIds.has(row.id));

  const toggleSelectAllOnPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) for (const r of pageRows) next.delete(r.id);
      else for (const r of pageRows) next.add(r.id);
      return next;
    });
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmSingleDelete = async () => {
    if (!deletingRecord) return;
    setIsDeleting(true);
    try {
      await onDeleteOne(deletingRecord);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deletingRecord.id);
        return next;
      });
      setDeletingRecord(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmBatchDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setIsDeleting(true);
    try {
      await onDeleteBatch(ids);
      setSelectedIds(new Set());
      setConfirmDeleteBatch(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const buildFilterSummary = () => {
    const parts: string[] = [];
    if (filterSchoolYear !== 'all') parts.push(`SY ${filterSchoolYear}`);
    if (filterGrade !== 'all') parts.push(filterGrade);
    if (filterSection !== 'all') parts.push(`Section ${filterSection}`);
    if (filterSex !== 'all') parts.push(filterSex);
    if (filterStatus !== 'all') parts.push(filterStatus);
    if (searchTerm.trim()) parts.push(`Search: "${searchTerm.trim()}"`);
    return parts.length > 0 ? parts.join(' · ') : 'All Permanent Records';
  };

  const activeSearchMeta =
    SEARCH_FIELD_OPTIONS.find((opt) => opt.value === searchField) || SEARCH_FIELD_OPTIONS[0];
  const rowPadding = compactRows ? 'py-1.5' : 'py-2.5';

  return (
    <div className="space-y-4">
      {/* Compact Navy Header Banner */}
      <div className="workspace-card rounded-xl px-5 py-5 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="min-w-0">
          <p className="text-[11px] font-mono text-cyan-400 tracking-wide uppercase">
            {schoolConfig.division || 'Camarines Sur'} · School ID {schoolConfig.schoolId || '302029'} · Permanent Archive
          </p>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight mt-0.5">
            {schoolConfig.schoolName} Directory
          </h1>
          <p className="text-xs text-slate-400 mt-1 max-w-xl">
            Click any learner row to open the full Permanent Record Workspace with grades, SHA-256 documents, and print actions.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-6 sm:gap-8 border-t lg:border-t-0 lg:border-l border-navy-700 pt-3 lg:pt-0 lg:pl-7 shrink-0">
          <div>
            <p className="text-[11px] text-slate-400">Active</p>
            <p className="font-mono text-xl font-bold text-white mt-0.5 tabular-nums">
              {students.length.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Male / Female</p>
            <p className="font-mono text-xl font-bold text-white mt-0.5 tabular-nums">
              {maleCount}
              <span className="text-slate-500 font-normal mx-1">/</span>
              {femaleCount}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">School Years</p>
            <p className="font-mono text-xl font-bold text-white mt-0.5 tabular-nums">
              {schoolYears.length}
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Insights Strip */}
      {preferences.showInsightsCharts && (
        <ArchiveInsights
          students={students}
          activeGrade={filterGrade}
          activeSchoolYear={filterSchoolYear}
          activeStatus={filterStatus}
          onToggleGrade={(g) => {
            setFilterGrade((prev) => (prev === g ? 'all' : g));
            setFilterSection('all');
            setPage(1);
          }}
          onToggleSchoolYear={(sy) => {
            setFilterSchoolYear((prev) => (prev === sy ? 'all' : sy));
            setPage(1);
          }}
          onToggleStatus={(st) => {
            setFilterStatus((prev) => (prev === st && st !== 'all' ? 'all' : st));
            setPage(1);
          }}
          onGoToImport={onGoToImport}
        />
      )}

      {/* Main Directory Table Surface */}
      <div className="workspace-card rounded-xl overflow-hidden">
        <div className="p-4 border-b border-navy-700 space-y-3">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
            <div className="flex flex-1 max-w-2xl items-stretch gap-2">
              <select
                aria-label="Search field option"
                value={searchField}
                onChange={(e) => {
                  setSearchField(e.target.value as SearchFieldOption);
                  setPage(1);
                }}
                className="px-2.5 py-2 text-xs font-medium bg-navy-900 border border-navy-600 rounded-md text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500/40 shrink-0 cursor-pointer"
              >
                {SEARCH_FIELD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setPage(1);
                  }}
                  placeholder={activeSearchMeta.placeholder}
                  className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm bg-navy-900 border border-navy-600 rounded-md text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/40 transition-colors"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white rounded cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden sm:inline-flex items-center p-0.5 bg-navy-900 rounded-md border border-navy-700 text-xs">
                <button
                  type="button"
                  onClick={() => setCompactRows(false)}
                  className={`px-2 py-1 rounded font-medium cursor-pointer transition-colors ${
                    !compactRows ? 'bg-navy-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Normal
                </button>
                <button
                  type="button"
                  onClick={() => setCompactRows(true)}
                  className={`px-2 py-1 rounded font-medium cursor-pointer transition-colors ${
                    compactRows ? 'bg-navy-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Compact
                </button>
              </div>
              <button
                type="button"
                onClick={() => exportStudentsToCSV(filtered, 'TNHS_Filtered_Records.csv')}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-navy-900 border border-navy-600 rounded-md hover:bg-navy-750 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => exportStudentsToXLSX(filtered, 'TNHS_Filtered_Records.xlsx')}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-navy-900 border border-navy-600 rounded-md hover:bg-navy-750 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Excel
              </button>
              <button
                type="button"
                onClick={() => onPrintFiltered(filtered, buildFilterSummary())}
                disabled={filtered.length === 0}
                className="action-btn-amber inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-950 rounded-md disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Print List
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={filterSchoolYear}
              onChange={(e) => {
                setFilterSchoolYear(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200"
            >
              <option value="all">All School Years</option>
              {schoolYears.map((sy) => (
                <option key={sy} value={sy}>
                  SY {sy}
                </option>
              ))}
            </select>

            <select
              value={filterGrade}
              onChange={(e) => {
                setFilterGrade(e.target.value);
                setFilterSection('all');
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200"
            >
              <option value="all">All Grades</option>
              {grades.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              value={filterSection}
              onChange={(e) => {
                setFilterSection(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200"
            >
              <option value="all">All Sections</option>
              {sections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>

            <select
              value={filterSex}
              onChange={(e) => {
                setFilterSex(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200"
            >
              <option value="all">All Sex</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200"
            >
              <option value="all">All Statuses</option>
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/10 rounded-md cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filters
              </button>
            )}

            {selectedIds.size > 0 && (
              <div className="ml-auto flex items-center gap-2 text-xs">
                <span className="text-slate-300 font-medium tabular-nums">
                  {selectedIds.size} selected
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBatch(true)}
                  className="action-btn-crimson inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white rounded-md cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Soft Delete Selected
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-slate-400 hover:text-white px-1.5 py-1 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto archive-scroll">
          <table className="w-full text-left border-collapse min-w-[1040px]">
            <thead>
              <tr className="bg-navy-900/90 border-b border-navy-700 text-xs font-semibold text-slate-300">
                <th className="w-10 px-4 py-2.5">
                  <input
                    type="checkbox"
                    checked={allOnPageSelected}
                    onChange={toggleSelectAllOnPage}
                    className="rounded border-navy-500 bg-navy-800 text-cyan-500 focus:ring-cyan-500 cursor-pointer"
                  />
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('lrn')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    LIS / LRN {renderSortIcon('lrn')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('lastName')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    Learner Name {renderSortIcon('lastName')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('dateOfBirth')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    Date of Birth {renderSortIcon('dateOfBirth')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">Sex</th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('lastSchoolYear')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    Last SY {renderSortIcon('lastSchoolYear')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('gradeLevel')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    Grade {renderSortIcon('gradeLevel')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('sectionAttended')} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                    Section {renderSortIcon('sectionAttended')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-700/60 text-[13px]">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={10} className="px-4 py-3">
                      <div className="h-4 bg-navy-750 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-16 text-center">
                    <p className="font-display text-base font-semibold text-white mb-1">
                      {students.length === 0
                        ? 'No student records uploaded yet'
                        : 'No records match your current search'}
                    </p>
                    <p className="text-xs text-slate-400 max-w-md mx-auto mb-6">
                      {students.length === 0
                        ? 'Upload your existing CSV, Excel, or PDF files to populate the archive, or add an individual learner.'
                        : hiddenMatchesCount > 0
                        ? `${hiddenMatchesCount.toLocaleString()} matching ${hiddenMatchesCount === 1 ? 'record is' : 'records are'} hidden by your active dropdown filters.`
                        : 'Try adjusting your search keywords or resetting active filters.'}
                    </p>
                    {students.length === 0 ? (
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={onGoToImport}
                          className="action-btn-emerald inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-md cursor-pointer"
                        >
                          <Upload className="w-4 h-4" />
                          Import CSV / Excel / PDF
                        </button>
                        <button
                          type="button"
                          onClick={onAddNew}
                          className="action-btn-teal inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-md cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          Add Single Record
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        {hiddenMatchesCount > 0 && (
                          <button
                            type="button"
                            onClick={clearDropdownFiltersOnly}
                            className="action-btn-teal inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-md cursor-pointer"
                          >
                            Show {hiddenMatchesCount.toLocaleString()} Match{hiddenMatchesCount === 1 ? '' : 'es'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-navy-800 border border-navy-600 rounded-md hover:bg-navy-750 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          Reset Filters
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                pageRows.map((record) => {
                  const isSelected = selectedIds.has(record.id);
                  const isFemale = record.sex === 'Female';
                  return (
                    <tr
                      key={record.id}
                      onClick={() => onOpenWorkspace(record)}
                      className={`hover:bg-navy-750/70 transition-colors cursor-pointer ${
                        isSelected ? 'bg-cyan-500/10' : ''
                      }`}
                    >
                      <td className={`px-4 ${rowPadding}`} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(record.id)}
                          className="rounded border-navy-500 bg-navy-800 text-cyan-500 focus:ring-cyan-500 cursor-pointer"
                        />
                      </td>
                      <td className={`px-3 ${rowPadding} font-mono text-xs text-cyan-300 tabular-nums whitespace-nowrap`}>
                        {record.lrn}
                      </td>
                      <td className={`px-3 ${rowPadding} whitespace-nowrap`}>
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-7 h-7 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 border ${
                              isFemale
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                            }`}
                          >
                            {getInitials(record.lastName, record.firstName)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-white leading-tight">
                              {record.lastName.toUpperCase()}, {record.firstName}
                              {record.nameExtension ? ` ${record.nameExtension}` : ''}
                            </p>
                            {!compactRows && (
                              <p className="text-[11px] text-slate-400 leading-tight mt-0.5 truncate max-w-[260px]">
                                {record.middleName || '—'}
                                {record.remarks ? ` · ${record.remarks}` : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className={`px-3 ${rowPadding} font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap`}>
                        {formatDisplayDate(record.dateOfBirth)}
                      </td>
                      <td className={`px-3 ${rowPadding} text-slate-300 whitespace-nowrap`}>
                        {record.sex}
                      </td>
                      <td className={`px-3 ${rowPadding} font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap`}>
                        {record.lastSchoolYear}
                      </td>
                      <td className={`px-3 ${rowPadding} text-slate-200 whitespace-nowrap`}>
                        {record.gradeLevel}
                      </td>
                      <td className={`px-3 ${rowPadding} text-slate-300 whitespace-nowrap max-w-[180px] truncate`}>
                        {record.sectionAttended}
                      </td>
                      <td className={`px-3 ${rowPadding} whitespace-nowrap`}>
                        <span
                          className={`text-xs font-semibold ${
                            record.status === 'Enrolled'
                              ? 'text-emerald-400'
                              : record.status === 'Completed'
                              ? 'text-cyan-400'
                              : record.status === 'Graduated'
                              ? 'text-amber-300'
                              : record.status === 'Transferred Out'
                              ? 'text-slate-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {record.status}
                        </span>
                      </td>
                      <td className={`px-4 ${rowPadding} text-right whitespace-nowrap`} onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenWorkspace(record)}
                            className="p-1.5 text-slate-400 hover:text-cyan-300 hover:bg-navy-800 rounded cursor-pointer"
                            title="Open workspace"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEdit(record)}
                            className="p-1.5 text-slate-400 hover:text-blue-300 hover:bg-navy-800 rounded cursor-pointer"
                            title="Edit record"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onPrintSingle(record)}
                            className="p-1.5 text-slate-400 hover:text-amber-300 hover:bg-navy-800 rounded cursor-pointer"
                            title="Print record"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingRecord(record)}
                            className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-navy-800 rounded cursor-pointer"
                            title="Soft delete record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filtered.length > 0 && (
          <div className="px-4 py-3 border-t border-navy-700 bg-navy-900/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <div className="flex items-center gap-3 tabular-nums">
              <span>
                Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length.toLocaleString()}
              </span>
              <span aria-hidden="true">·</span>
              <label className="inline-flex items-center gap-1.5">
                Rows:
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5 text-xs text-slate-200"
                >
                  {PAGE_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center gap-1.5 tabular-nums">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-navy-800 border border-navy-600 rounded hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <span className="px-2 text-slate-200 font-medium">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-navy-800 border border-navy-600 rounded hover:text-white disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Soft Delete Modal (Single) */}
      {deletingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="workspace-card rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold text-white mb-2">
              Move record to Soft-Deleted?
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              <span className="font-semibold text-white">
                {deletingRecord.lastName.toUpperCase()}, {deletingRecord.firstName}
              </span>{' '}
              (<span className="font-mono text-xs text-cyan-300">{deletingRecord.lrn}</span>) will be moved to Soft-Deleted Records in the Audit Log and can be restored anytime.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingRecord(null)}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-medium text-slate-300 bg-navy-800 border border-navy-600 rounded-md hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSingleDelete}
                disabled={isDeleting}
                className="action-btn-crimson px-4 py-2 text-xs font-semibold text-white rounded-md disabled:opacity-60 cursor-pointer"
              >
                {isDeleting ? 'Moving…' : 'Soft Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Soft Delete Modal (Batch) */}
      {confirmDeleteBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="workspace-card rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold text-white mb-2">
              Soft delete {selectedIds.size} selected records?
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              All {selectedIds.size} selected learner records will be moved to Soft-Deleted Records in the Audit Log. You can restore them anytime.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteBatch(false)}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-medium text-slate-300 bg-navy-800 border border-navy-600 rounded-md hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBatchDelete}
                disabled={isDeleting}
                className="action-btn-crimson px-4 py-2 text-xs font-semibold text-white rounded-md disabled:opacity-60 cursor-pointer"
              >
                {isDeleting ? 'Moving…' : `Soft Delete ${selectedIds.size}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
