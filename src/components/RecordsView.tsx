import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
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
  CAMPUS_BANNER_URL,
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
import { StudentDetailDrawer } from './StudentDetailDrawer';

interface RecordsViewProps {
  students: StudentRecord[];
  schoolConfig: SchoolConfig;
  preferences: AppPreferences;
  loading: boolean;
  externalSearch?: { key: number; query: string; field: SearchFieldOption } | null;
  onAddNew: () => void;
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
  onEdit,
  onDeleteOne,
  onDeleteBatch,
  onPrintSingle,
  onPrintFiltered,
  onGoToImport,
}: RecordsViewProps) {
  const [bannerFailed, setBannerFailed] = useState(false);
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
  const [viewingRecord, setViewingRecord] = useState<StudentRecord | null>(null);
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

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    searchField !== 'all' ||
    filterSchoolYear !== 'all' ||
    filterGrade !== 'all' ||
    filterSection !== 'all' ||
    filterSex !== 'all' ||
    filterStatus !== 'all';

  const maleCount = useMemo(() => filtered.filter((s) => s.sex === 'Male').length, [filtered]);
  const femaleCount = useMemo(() => filtered.filter((s) => s.sex === 'Female').length, [filtered]);

  const resetFilters = () => {
    setSearchTerm('');
    setSearchField('all');
    setFilterSchoolYear('all');
    setFilterGrade('all');
    setFilterSection('all');
    setFilterSex('all');
    setFilterStatus('all');
    setPage(1);
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-school-900" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-school-900" />
    );
  };

  const allOnPageSelected =
    pageRows.length > 0 && pageRows.every((row) => selectedIds.has(row.id));

  const toggleSelectAllOnPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        for (const r of pageRows) next.delete(r.id);
      } else {
        for (const r of pageRows) next.add(r.id);
      }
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
    if (searchTerm.trim()) {
      const fieldLabel =
        SEARCH_FIELD_OPTIONS.find((opt) => opt.value === searchField)?.label || 'All Fields';
      parts.push(`Search (${fieldLabel}): "${searchTerm.trim()}"`);
    }
    return parts.length > 0 ? parts.join(' · ') : 'All Permanent Records';
  };

  const activeSearchMeta =
    SEARCH_FIELD_OPTIONS.find((opt) => opt.value === searchField) || SEARCH_FIELD_OPTIONS[0];
  const rowPadding = compactRows ? 'py-1.5' : 'py-2.5';

  return (
    <div className="space-y-5">
      {/* Archival Campus Hero Banner */}
      <div className="relative overflow-hidden rounded-xl bg-school-950 text-white border border-school-900">
        {!bannerFailed ? (
          <img
            src={CAMPUS_BANNER_URL}
            alt="Tinawagan National High School courtyard"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-45"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-school-950/95 via-school-950/85 to-school-900/55" />

        <div className="relative z-10 px-6 py-7 sm:px-8 sm:py-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-gold-300 tracking-wide mb-2">
              {schoolConfig.division || 'Camarines Sur'} · School ID {schoolConfig.schoolId || '302029'} · Permanent Archive
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white text-balance">
              {schoolConfig.schoolName} Records
            </h1>
            <p className="text-sm text-slate-200 mt-2 leading-relaxed max-w-xl">
              Search learner tenure histories, inspect permanent dossiers, import DepEd rosters in bulk, and print official letterhead certifications.
            </p>
          </div>

          {/* Live Inline Archive Figures */}
          <div className="grid grid-cols-3 gap-6 sm:gap-8 border-t lg:border-t-0 lg:border-l border-white/15 pt-4 lg:pt-0 lg:pl-8 shrink-0">
            <div>
              <p className="text-[11px] text-slate-300">Total Learners</p>
              <p className="font-display text-2xl font-semibold text-white mt-0.5 tabular-nums">
                {students.length.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-300">Male / Female</p>
              <p className="font-display text-2xl font-semibold text-white mt-0.5 tabular-nums">
                {maleCount}<span className="text-gold-300 font-normal text-lg mx-1">/</span>{femaleCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-300">School Years</p>
              <p className="font-display text-2xl font-semibold text-white mt-0.5 tabular-nums">
                {schoolYears.length}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Insights Strip (Real Data Charts / Onboarding Steps) */}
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

      {/* Main Directory Surface */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Search & Filter Toolbar */}
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
            <div className="flex flex-1 max-w-2xl items-stretch gap-2">
              <select
                aria-label="Search field option"
                value={searchField}
                onChange={(e) => {
                  setSearchField(e.target.value as SearchFieldOption);
                  setPage(1);
                }}
                className="px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-300 rounded-md text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-school-900/20 focus:border-school-900 shrink-0 cursor-pointer"
                title="Choose which field to search"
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
                  className="w-full pl-9 pr-8 py-2 text-sm bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-school-900/20 focus:border-school-900 transition-colors"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                    aria-label="Clear search text"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden sm:inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => setCompactRows(false)}
                  className={`px-2 py-1 rounded font-medium cursor-pointer transition-colors ${
                    !compactRows ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Normal
                </button>
                <button
                  type="button"
                  onClick={() => setCompactRows(true)}
                  className={`px-2 py-1 rounded font-medium cursor-pointer transition-colors ${
                    compactRows ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Compact
                </button>
              </div>
              <button
                type="button"
                onClick={() => exportStudentsToCSV(filtered, 'TNHS_Filtered_Records.csv')}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => exportStudentsToXLSX(filtered, 'TNHS_Filtered_Records.xlsx')}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Excel
              </button>
              <button
                type="button"
                onClick={() => onPrintFiltered(filtered, buildFilterSummary())}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                Print List
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by last school year"
              value={filterSchoolYear}
              onChange={(e) => {
                setFilterSchoolYear(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-school-900/20 focus:border-school-900"
            >
              <option value="all">All School Years</option>
              {schoolYears.map((sy) => (
                <option key={sy} value={sy}>
                  SY {sy}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by grade level"
              value={filterGrade}
              onChange={(e) => {
                setFilterGrade(e.target.value);
                setFilterSection('all');
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-school-900/20 focus:border-school-900"
            >
              <option value="all">All Grades</option>
              {grades.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by section"
              value={filterSection}
              onChange={(e) => {
                setFilterSection(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-school-900/20 focus:border-school-900"
            >
              <option value="all">All Sections</option>
              {sections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by sex"
              value={filterSex}
              onChange={(e) => {
                setFilterSex(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-school-900/20 focus:border-school-900"
            >
              <option value="all">All Sex</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>

            <select
              aria-label="Filter by archive status"
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-school-900/20 focus:border-school-900"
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
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-school-900 hover:bg-school-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filters
              </button>
            )}

            {selectedIds.size > 0 && (
              <div className="ml-auto flex items-center gap-2 text-xs">
                <span className="text-slate-600 font-medium tabular-nums">
                  {selectedIds.size} selected
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBatch(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Selected
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-slate-500 hover:text-slate-800 px-1.5 py-1 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto archive-scroll">
          <table className="w-full text-left border-collapse min-w-[1040px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="w-10 px-4 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all records on this page"
                    checked={allOnPageSelected}
                    onChange={toggleSelectAllOnPage}
                    className="rounded border-slate-300 text-school-900 focus:ring-school-900 cursor-pointer"
                  />
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('lrn')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                    LIS / LRN {renderSortIcon('lrn')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('lastName')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                    Learner Name {renderSortIcon('lastName')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('dateOfBirth')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                    Date of Birth {renderSortIcon('dateOfBirth')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">Sex</th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('lastSchoolYear')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                    Last SY {renderSortIcon('lastSchoolYear')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('gradeLevel')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                    Grade {renderSortIcon('gradeLevel')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('sectionAttended')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                    Section {renderSortIcon('sectionAttended')}
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {loading ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={10} className="px-4 py-3">
                      <div className="h-4 bg-slate-100 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-16 text-center">
                    <p className="font-display text-base font-semibold text-slate-900 mb-1">
                      {students.length === 0
                        ? 'No student records uploaded yet'
                        : 'No records match your current search'}
                    </p>
                    <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
                      {students.length === 0
                        ? 'Upload your existing CSV or Excel roster files to populate the Tinawagan National High School permanent archive, or add an individual learner.'
                        : 'Try adjusting your search keywords or resetting active filters.'}
                    </p>
                    {students.length === 0 ? (
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={onGoToImport}
                          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 transition-colors cursor-pointer"
                        >
                          <Upload className="w-4 h-4" />
                          Import CSV / Excel Files
                        </button>
                        <button
                          type="button"
                          onClick={onAddNew}
                          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          Add Single Record
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Reset Filters
                      </button>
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
                      onClick={() => setViewingRecord(record)}
                      className={`hover:bg-school-50/60 transition-colors cursor-pointer ${
                        isSelected ? 'bg-school-50' : ''
                      }`}
                    >
                      <td
                        className={`px-4 ${rowPadding}`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${record.lastName}, ${record.firstName}`}
                          checked={isSelected}
                          onChange={() => toggleSelectOne(record.id)}
                          className="rounded border-slate-300 text-school-900 focus:ring-school-900 cursor-pointer"
                        />
                      </td>
                      <td className={`px-3 ${rowPadding} font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap`}>
                        {record.lrn}
                      </td>
                      <td className={`px-3 ${rowPadding} whitespace-nowrap`}>
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-7 h-7 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 ${
                              isFemale
                                ? 'bg-gold-100 text-gold-700'
                                : 'bg-school-100 text-school-900'
                            }`}
                          >
                            {getInitials(record.lastName, record.firstName)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 leading-tight">
                              {record.lastName.toUpperCase()}, {record.firstName}
                              {record.nameExtension ? ` ${record.nameExtension}` : ''}
                            </p>
                            {!compactRows && (
                              <p className="text-[11px] text-slate-500 leading-tight mt-0.5 truncate max-w-[260px]">
                                {record.middleName || '—'}
                                {record.remarks ? ` · ${record.remarks}` : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className={`px-3 ${rowPadding} font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap`}>
                        {formatDisplayDate(record.dateOfBirth)}
                      </td>
                      <td className={`px-3 ${rowPadding} text-slate-700 whitespace-nowrap`}>
                        {record.sex}
                      </td>
                      <td className={`px-3 ${rowPadding} font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap`}>
                        {record.lastSchoolYear}
                      </td>
                      <td className={`px-3 ${rowPadding} text-slate-800 whitespace-nowrap`}>
                        {record.gradeLevel}
                      </td>
                      <td
                        className={`px-3 ${rowPadding} text-slate-700 whitespace-nowrap max-w-[180px] truncate`}
                        title={record.sectionAttended}
                      >
                        {record.sectionAttended}
                      </td>
                      <td className={`px-3 ${rowPadding} whitespace-nowrap`}>
                        <span
                          className={`text-xs font-medium ${
                            record.status === 'Graduated' || record.status === 'Completed'
                              ? 'text-school-900'
                              : record.status === 'Enrolled'
                              ? 'text-slate-800'
                              : record.status === 'Transferred Out'
                              ? 'text-amber-700'
                              : 'text-red-700'
                          }`}
                        >
                          {record.status}
                        </span>
                      </td>
                      <td
                        className={`px-4 ${rowPadding} text-right whitespace-nowrap`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEdit(record)}
                            className="p-1.5 text-slate-500 hover:text-school-900 hover:bg-school-100 rounded transition-colors cursor-pointer"
                            title="Edit record"
                            aria-label={`Edit ${record.lastName}, ${record.firstName}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onPrintSingle(record)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                            title="Print individual permanent record"
                            aria-label={`Print ${record.lastName}, ${record.firstName}`}
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingRecord(record)}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors cursor-pointer"
                            title="Delete record"
                            aria-label={`Delete ${record.lastName}, ${record.firstName}`}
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

        {/* Pagination Footer */}
        {filtered.length > 0 && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-3 tabular-nums">
              <span>
                Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length.toLocaleString()} records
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
                  className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs text-slate-700"
                >
                  {PAGE_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </label>
              <span aria-hidden="true" className="hidden md:inline">·</span>
              <span className="hidden md:inline text-slate-500">Click any row to open permanent dossier</span>
            </div>

            <div className="flex items-center gap-1.5 tabular-nums">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <span className="px-2 text-slate-700 font-medium">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Permanent Student Dossier Drawer */}
      <StudentDetailDrawer
        record={viewingRecord}
        schoolName={schoolConfig.schoolName}
        schoolId={schoolConfig.schoolId}
        logoUrl={schoolConfig.logoUrl}
        onClose={() => setViewingRecord(null)}
        onEdit={onEdit}
        onPrint={onPrintSingle}
        onDelete={(rec) => setDeletingRecord(rec)}
      />

      {/* Single Delete Confirmation Modal */}
      {deletingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 shadow-xl">
            <h3 className="font-display text-lg font-semibold text-slate-900 mb-2">
              Delete permanent record?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              This will permanently remove <span className="font-semibold text-slate-900">{deletingRecord.lastName.toUpperCase()}, {deletingRecord.firstName}</span> (<span className="font-mono text-xs">{deletingRecord.lrn}</span>) from the database. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingRecord(null)}
                disabled={isDeleting}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSingleDelete}
                disabled={isDeleting}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-60 cursor-pointer"
              >
                {isDeleting ? 'Deleting...' : 'Delete Record'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Delete Confirmation Modal */}
      {confirmDeleteBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 shadow-xl">
            <h3 className="font-display text-lg font-semibold text-slate-900 mb-2">
              Delete {selectedIds.size} selected records?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              All {selectedIds.size} selected student permanent scholastic records will be removed from the Tinawagan National High School database. Consider exporting a backup first.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteBatch(false)}
                disabled={isDeleting}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBatchDelete}
                disabled={isDeleting}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-60 cursor-pointer"
              >
                {isDeleting ? 'Deleting...' : `Delete ${selectedIds.size} Records`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
