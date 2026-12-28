import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer, Search } from 'lucide-react';
import { SchoolConfig, StudentRecord } from '../types';
import {
  exportStudentsToCSV,
  exportStudentsToXLSX,
  formatDisplayDate,
  formatFullName,
  gradeSortValue,
} from '../utils/studentHelpers';
import { SchoolSeal } from './SchoolSeal';

export type ReportMode = 'masterlist' | 'individual' | 'summary';

interface ReportsViewProps {
  students: StudentRecord[];
  schoolConfig: SchoolConfig;
  initialMode?: ReportMode;
  initialStudent?: StudentRecord | null;
  initialFilteredList?: StudentRecord[] | null;
  initialFilterLabel?: string;
}

export function ReportsView({
  students,
  schoolConfig,
  initialMode = 'masterlist',
  initialStudent = null,
  initialFilteredList = null,
  initialFilterLabel = '',
}: ReportsViewProps) {
  const [mode, setMode] = useState<ReportMode>(initialMode);
  const [selectedSchoolYear, setSelectedSchoolYear] = useState('all');
  const [selectedGrade, setSelectedGrade] = useState('all');
  const [selectedSection, setSelectedSection] = useState('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    initialStudent?.id || students[0]?.id || ''
  );
  const [usePresetFilter, setUsePresetFilter] = useState(Boolean(initialFilteredList));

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
      selectedGrade === 'all' ? students : students.filter((s) => s.gradeLevel === selectedGrade);
    return Array.from(new Set(base.map((s) => s.sectionAttended).filter(Boolean))).sort();
  }, [students, selectedGrade]);

  const masterlistRows = useMemo(() => {
    if (usePresetFilter && initialFilteredList) return initialFilteredList;
    return students
      .filter((s) => {
        if (selectedSchoolYear !== 'all' && s.lastSchoolYear !== selectedSchoolYear) return false;
        if (selectedGrade !== 'all' && s.gradeLevel !== selectedGrade) return false;
        if (selectedSection !== 'all' && s.sectionAttended !== selectedSection) return false;
        return true;
      })
      .sort(
        (a, b) =>
          a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName)
      );
  }, [students, usePresetFilter, initialFilteredList, selectedSchoolYear, selectedGrade, selectedSection]);

  const masterlistLabel = useMemo(() => {
    if (usePresetFilter && initialFilterLabel) return initialFilterLabel;
    const parts: string[] = [];
    if (selectedSchoolYear !== 'all') parts.push(`SY ${selectedSchoolYear}`);
    if (selectedGrade !== 'all') parts.push(selectedGrade);
    if (selectedSection !== 'all') parts.push(`Section ${selectedSection}`);
    return parts.length > 0 ? parts.join(' · ') : 'All Permanent Records';
  }, [usePresetFilter, initialFilterLabel, selectedSchoolYear, selectedGrade, selectedSection]);

  const matchingStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students.slice(0, 60);
    return students
      .filter((s) =>
        `${s.lrn} ${s.lastName} ${s.firstName} ${s.sectionAttended}`.toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [students, studentSearch]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || initialStudent || students[0] || null,
    [students, selectedStudentId, initialStudent]
  );

  const summaryGroups = useMemo(() => {
    const map = new Map<string, { schoolYear: string; gradeLevel: string; section: string; male: number; female: number }>();
    for (const s of students) {
      if (selectedSchoolYear !== 'all' && s.lastSchoolYear !== selectedSchoolYear) continue;
      const key = `${s.lastSchoolYear}||${s.gradeLevel}||${s.sectionAttended}`;
      const existing = map.get(key) || {
        schoolYear: s.lastSchoolYear,
        gradeLevel: s.gradeLevel,
        section: s.sectionAttended,
        male: 0,
        female: 0,
      };
      if (s.sex === 'Female') existing.female++;
      else existing.male++;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        b.schoolYear.localeCompare(a.schoolYear) ||
        gradeSortValue(a.gradeLevel) - gradeSortValue(b.gradeLevel) ||
        a.section.localeCompare(b.section)
    );
  }, [students, selectedSchoolYear]);

  const totalSummaryMale = summaryGroups.reduce((sum, g) => sum + g.male, 0);
  const totalSummaryFemale = summaryGroups.reduce((sum, g) => sum + g.female, 0);
  const todayFormatted = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      {/* Controls Bar (hidden when printing) */}
      <div className="no-print workspace-card rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 p-1 bg-navy-900 rounded-lg border border-navy-700 self-start">
            {(
              [
                ['masterlist', 'Masterlist Report'],
                ['individual', 'Individual Record Sheet'],
                ['summary', 'Enrollment Summary'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setMode(value)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === value
                    ? 'bg-navy-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode !== 'individual' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    exportStudentsToCSV(masterlistRows, `TNHS_${mode}_report.csv`)
                  }
                  disabled={students.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-navy-900 border border-navy-600 rounded-md hover:bg-navy-750 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportStudentsToXLSX(masterlistRows, `TNHS_${mode}_report.xlsx`)
                  }
                  disabled={students.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-navy-900 border border-navy-600 rounded-md hover:bg-navy-750 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handlePrint}
              disabled={students.length === 0}
              className="action-btn-amber inline-flex items-center gap-2 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-950 rounded-md disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </button>
          </div>
        </div>

        {/* Mode-specific filters */}
        {mode === 'masterlist' && (
          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-navy-700/70">
            <select
              value={selectedSchoolYear}
              onChange={(e) => {
                setUsePresetFilter(false);
                setSelectedSchoolYear(e.target.value);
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
              value={selectedGrade}
              onChange={(e) => {
                setUsePresetFilter(false);
                setSelectedGrade(e.target.value);
                setSelectedSection('all');
              }}
              className="px-2.5 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200"
            >
              <option value="all">All Grade Levels</option>
              {grades.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              value={selectedSection}
              onChange={(e) => {
                setUsePresetFilter(false);
                setSelectedSection(e.target.value);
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

            {usePresetFilter && (
              <button
                type="button"
                onClick={() => setUsePresetFilter(false)}
                className="text-xs text-cyan-400 font-medium hover:underline cursor-pointer"
              >
                Clear directory filter ({initialFilterLabel})
              </button>
            )}
          </div>
        )}

        {mode === 'individual' && (
          <div className="flex flex-col sm:flex-row gap-3 pt-3 border-t border-navy-700/70">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search learner name or LRN..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
            </div>
            <select
              aria-label="Select learner"
              value={selectedStudent?.id || ''}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="flex-1 max-w-md px-3 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200"
            >
              {matchingStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {formatFullName(s)} — {s.lrn} ({s.gradeLevel} · {s.sectionAttended})
                </option>
              ))}
            </select>
          </div>
        )}

        {mode === 'summary' && (
          <div className="flex items-center gap-3 pt-3 border-t border-navy-700/70">
            <select
              value={selectedSchoolYear}
              onChange={(e) => setSelectedSchoolYear(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200"
            >
              <option value="all">All School Years</option>
              {schoolYears.map((sy) => (
                <option key={sy} value={sy}>
                  SY {sy}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Printable Official Document Sheet (ALWAYS crisp white paper) */}
      <div className="print-sheet bg-white text-slate-900 border border-navy-600 rounded-xl shadow-2xl p-8 sm:p-10 max-w-5xl mx-auto">
        {/* DepEd-aligned Official Letterhead */}
        <div className="flex items-center justify-between gap-4 border-b-2 border-school-900 pb-5 mb-6">
          <SchoolSeal size="lg" logoUrl={schoolConfig.logoUrl} />
          <div className="text-center flex-1">
            <p className="text-[11px] uppercase tracking-wider text-slate-600">
              Republic of the Philippines · Department of Education
            </p>
            <p className="text-xs text-slate-700 mt-0.5">
              {schoolConfig.region}
              {schoolConfig.division ? ` · Schools Division of ${schoolConfig.division}` : ''}
              {schoolConfig.district ? ` · District of ${schoolConfig.district}` : ''}
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight mt-1">
              {schoolConfig.schoolName}
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              {schoolConfig.address}
              {schoolConfig.schoolId ? ` · School ID: ${schoolConfig.schoolId}` : ''}
            </p>
          </div>
          <div className="w-16 shrink-0 hidden sm:block" />
        </div>

        {/* Mode 1: Masterlist Report */}
        {mode === 'masterlist' && (
          <div>
            <div className="text-center mb-6">
              <h2 className="font-display text-base font-bold text-slate-900 uppercase tracking-wide">
                Permanent Scholastic Records Masterlist
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                {masterlistLabel} · Generated {todayFormatted} · {masterlistRows.length.toLocaleString()} learner{masterlistRows.length === 1 ? '' : 's'}
              </p>
            </div>

            {masterlistRows.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-12">
                No student records available for this report filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="print-table w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border border-slate-300 text-slate-800">
                      <th className="border border-slate-300 px-2 py-2 text-center w-9">#</th>
                      <th className="border border-slate-300 px-2 py-2">LRN</th>
                      <th className="border border-slate-300 px-2 py-2">Last Name</th>
                      <th className="border border-slate-300 px-2 py-2">First Name</th>
                      <th className="border border-slate-300 px-2 py-2">Middle Name</th>
                      <th className="border border-slate-300 px-2 py-2">Ext.</th>
                      <th className="border border-slate-300 px-2 py-2">Date of Birth</th>
                      <th className="border border-slate-300 px-2 py-2">Sex</th>
                      <th className="border border-slate-300 px-2 py-2">Last SY</th>
                      <th className="border border-slate-300 px-2 py-2">Grade</th>
                      <th className="border border-slate-300 px-2 py-2">Section</th>
                    </tr>
                  </thead>
                  <tbody>
                    {masterlistRows.map((s, idx) => (
                      <tr key={s.id} className="even:bg-slate-50/50">
                        <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums font-mono">{idx + 1}</td>
                        <td className="border border-slate-300 px-2 py-1.5 font-mono tabular-nums">{s.lrn}</td>
                        <td className="border border-slate-300 px-2 py-1.5 font-semibold">{s.lastName.toUpperCase()}</td>
                        <td className="border border-slate-300 px-2 py-1.5">{s.firstName}</td>
                        <td className="border border-slate-300 px-2 py-1.5">{s.middleName || '—'}</td>
                        <td className="border border-slate-300 px-2 py-1.5">{s.nameExtension || ''}</td>
                        <td className="border border-slate-300 px-2 py-1.5 font-mono tabular-nums whitespace-nowrap">{formatDisplayDate(s.dateOfBirth)}</td>
                        <td className="border border-slate-300 px-2 py-1.5">{s.sex}</td>
                        <td className="border border-slate-300 px-2 py-1.5 font-mono tabular-nums whitespace-nowrap">{s.lastSchoolYear}</td>
                        <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap">{s.gradeLevel}</td>
                        <td className="border border-slate-300 px-2 py-1.5">{s.sectionAttended}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Mode 2: Individual Learner Permanent Record Summary */}
        {mode === 'individual' && (
          <div>
            <div className="text-center mb-6">
              <h2 className="font-display text-base font-bold text-slate-900 uppercase tracking-wide">
                Learner Permanent Scholastic Record Summary
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Office of the School Registrar · Date Issued: {todayFormatted}
              </p>
            </div>

            {!selectedStudent ? (
              <p className="text-sm text-slate-500 text-center py-12">
                Select a student record to preview and print.
              </p>
            ) : (
              <div className="space-y-6">
                <table className="print-table w-full border-collapse text-sm">
                  <tbody>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5 w-1/3">
                        Learner Information System (LRN)
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 font-mono tabular-nums font-semibold text-slate-900">
                        {selectedStudent.lrn}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5">
                        Last Name
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 font-semibold text-slate-900 uppercase">
                        {selectedStudent.lastName}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5">
                        First Name
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 text-slate-900">
                        {selectedStudent.firstName}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5">
                        Middle Name / Initial
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 text-slate-900">
                        {selectedStudent.middleName || 'N/A'}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5">
                        Name Extension
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 text-slate-900">
                        {selectedStudent.nameExtension || 'None'}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5">
                        Date of Birth
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 font-mono tabular-nums text-slate-900">
                        {formatDisplayDate(selectedStudent.dateOfBirth)}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5">
                        Sex
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 text-slate-900">
                        {selectedStudent.sex}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5">
                        Last School Year Attended
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 font-mono tabular-nums text-slate-900">
                        {selectedStudent.lastSchoolYear}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5">
                        Grade Level &amp; Section Attended
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 text-slate-900">
                        {selectedStudent.gradeLevel} — {selectedStudent.sectionAttended}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5">
                        Archive Status
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 text-slate-900">
                        {selectedStudent.status}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 font-semibold text-slate-700 px-4 py-2.5">
                        Remarks / Filing Reference
                      </td>
                      <td className="border border-slate-300 px-4 py-2.5 text-slate-900">
                        {selectedStudent.remarks || '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700 leading-relaxed">
                  <p className="font-semibold text-slate-900 mb-1">Certification</p>
                  <p>
                    This is to certify that the information above reflects the permanent scholastic archive record of{' '}
                    <span className="font-semibold">{formatFullName(selectedStudent)}</span> (LRN:{' '}
                    <span className="font-mono">{selectedStudent.lrn}</span>) on file at {schoolConfig.schoolName} as of {todayFormatted}.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mode 3: Enrollment Summary by Section */}
        {mode === 'summary' && (
          <div>
            <div className="text-center mb-6">
              <h2 className="font-display text-base font-bold text-slate-900 uppercase tracking-wide">
                Summary of Archived Records by Grade &amp; Section
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                {selectedSchoolYear === 'all' ? 'All School Years' : `SY ${selectedSchoolYear}`} · Generated {todayFormatted}
              </p>
            </div>

            <table className="print-table w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 border border-slate-300 text-slate-800">
                  <th className="border border-slate-300 px-3 py-2">School Year</th>
                  <th className="border border-slate-300 px-3 py-2">Grade Level</th>
                  <th className="border border-slate-300 px-3 py-2">Section Attended</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">Male</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">Female</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {summaryGroups.map((g) => (
                  <tr key={`${g.schoolYear}-${g.gradeLevel}-${g.section}`}>
                    <td className="border border-slate-300 px-3 py-2 font-mono tabular-nums">{g.schoolYear}</td>
                    <td className="border border-slate-300 px-3 py-2">{g.gradeLevel}</td>
                    <td className="border border-slate-300 px-3 py-2">{g.section}</td>
                    <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">{g.male}</td>
                    <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">{g.female}</td>
                    <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums font-semibold">{g.male + g.female}</td>
                  </tr>
                ))}
                <tr className="bg-slate-100 font-semibold">
                  <td colSpan={3} className="border border-slate-300 px-3 py-2 text-right">
                    Grand Total
                  </td>
                  <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">{totalSummaryMale}</td>
                  <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">{totalSummaryFemale}</td>
                  <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">{totalSummaryMale + totalSummaryFemale}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* Official Signatories Footer */}
        <div className="grid grid-cols-2 gap-12 mt-14 pt-6 text-center text-xs">
          <div>
            <p className="text-slate-600 mb-10">Prepared &amp; Certified Correct by:</p>
            <p className="font-semibold text-slate-900 border-b border-slate-400 pb-1 mx-4">
              {schoolConfig.registrarName || '\u00A0'}
            </p>
            <p className="text-slate-600 mt-1">{schoolConfig.registrarTitle}</p>
          </div>
          <div>
            <p className="text-slate-600 mb-10">Noted by:</p>
            <p className="font-semibold text-slate-900 border-b border-slate-400 pb-1 mx-4">
              {schoolConfig.principalName || '\u00A0'}
            </p>
            <p className="text-slate-600 mt-1">{schoolConfig.principalTitle}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
