import { useMemo } from 'react';
import { BarChart3, Calendar, Upload } from 'lucide-react';
import { STATUS_OPTIONS, StudentRecord } from '../types';
import { gradeSortValue } from '../utils/studentHelpers';

interface ArchiveInsightsProps {
  students: StudentRecord[];
  activeGrade: string;
  activeSchoolYear: string;
  activeStatus: string;
  onToggleGrade: (grade: string) => void;
  onToggleSchoolYear: (sy: string) => void;
  onToggleStatus: (status: string) => void;
  onGoToImport: () => void;
}

export function ArchiveInsights({
  students,
  activeGrade,
  activeSchoolYear,
  activeStatus,
  onToggleGrade,
  onToggleSchoolYear,
  onToggleStatus,
  onGoToImport,
}: ArchiveInsightsProps) {
  const gradeBuckets = useMemo(() => {
    const map = new Map<string, { grade: string; male: number; female: number; total: number }>();
    for (const s of students) {
      const key = s.gradeLevel || 'Unspecified';
      const entry = map.get(key) || { grade: key, male: 0, female: 0, total: 0 };
      if (s.sex === 'Female') entry.female++;
      else entry.male++;
      entry.total++;
      map.set(key, entry);
    }
    return Array.from(map.values()).sort(
      (a, b) => gradeSortValue(a.grade) - gradeSortValue(b.grade) || a.grade.localeCompare(b.grade)
    );
  }, [students]);

  const yearBuckets = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of students) {
      const key = s.lastSchoolYear || 'Unknown';
      map.set(key, (map.get(key) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([year, count]) => ({ year, count }))
      .sort((a, b) => a.year.localeCompare(b.year))
      .slice(-8);
  }, [students]);

  const statusBuckets = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of students) {
      map.set(s.status, (map.get(s.status) || 0) + 1);
    }
    return STATUS_OPTIONS.map((status) => ({
      status,
      count: map.get(status) || 0,
    })).filter((item) => item.count > 0);
  }, [students]);

  if (students.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="flex items-start gap-3.5">
            <span className="font-mono text-xs font-semibold text-school-900 bg-school-100 w-7 h-7 rounded-md flex items-center justify-center shrink-0">
              01
            </span>
            <div>
              <p className="font-display text-sm font-semibold text-slate-900">Upload Your Rosters</p>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Drop in existing CSV or Excel spreadsheets (.xlsx, .xls) from LIS or school records.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3.5">
            <span className="font-mono text-xs font-semibold text-school-900 bg-school-100 w-7 h-7 rounded-md flex items-center justify-center shrink-0">
              02
            </span>
            <div>
              <p className="font-display text-sm font-semibold text-slate-900">Review Auto-Mapping</p>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Columns like LRN, Name, Birthdate, Sex, Grade &amp; Section match automatically with duplicate protection.
              </p>
            </div>
          </div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <span className="font-mono text-xs font-semibold text-school-900 bg-school-100 w-7 h-7 rounded-md flex items-center justify-center shrink-0">
                03
              </span>
              <div>
                <p className="font-display text-sm font-semibold text-slate-900">Search &amp; Print Reports</p>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Explore live charts, click any learner dossier, and print official letterhead sheets.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onGoToImport}
              className="hidden xl:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-center"
            >
              <Upload className="w-3.5 h-3.5" />
              Start Import
            </button>
          </div>
        </div>
      </div>
    );
  }

  const maxGradeTotal = Math.max(1, ...gradeBuckets.map((b) => b.total));
  const maxYearTotal = Math.max(1, ...yearBuckets.map((b) => b.count));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Grade Level Male/Female Stacked Bar Chart */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-school-900" />
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Learners by Grade Level
            </h2>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-school-900 inline-block" />
              Male
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-gold-500 inline-block" />
              Female
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          {gradeBuckets.map((b) => {
            const isSelected = activeGrade === b.grade;
            const isDimmed = activeGrade !== 'all' && !isSelected;
            const malePct = (b.male / maxGradeTotal) * 100;
            const femalePct = (b.female / maxGradeTotal) * 100;
            return (
              <button
                key={b.grade}
                type="button"
                onClick={() => onToggleGrade(b.grade)}
                title={`Click to filter by ${b.grade} (${b.male} Male, ${b.female} Female)`}
                className={`w-full grid grid-cols-12 items-center gap-3 py-1 px-2 -mx-2 rounded-md text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-school-50 ring-1 ring-school-200'
                    : 'hover:bg-slate-50'
                } ${isDimmed ? 'opacity-45 hover:opacity-80' : ''}`}
              >
                <span className="col-span-3 text-xs font-medium text-slate-800 truncate">
                  {b.grade}
                </span>
                <div className="col-span-7 h-5 bg-slate-100 rounded overflow-hidden flex">
                  {b.male > 0 && (
                    <div
                      className="h-full bg-school-900 transition-all duration-300"
                      style={{ width: `${Math.max(malePct, 2)}%` }}
                    />
                  )}
                  {b.female > 0 && (
                    <div
                      className="h-full bg-gold-500 transition-all duration-300"
                      style={{ width: `${Math.max(femalePct, 2)}%` }}
                    />
                  )}
                </div>
                <span className="col-span-2 text-right font-mono text-xs font-semibold text-slate-800 tabular-nums">
                  {b.total.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Column: School Year Trend + Quick Status Selector */}
      <div className="lg:col-span-6 grid grid-rows-1 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-school-900" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Records by School Year
                </h2>
              </div>
              <span className="text-[11px] text-slate-500">Click bar to filter</span>
            </div>

            <div className="flex items-end gap-2 sm:gap-3 h-28 pt-2 px-1 border-b border-slate-200">
              {yearBuckets.map((item) => {
                const heightPct = Math.max(10, Math.round((item.count / maxYearTotal) * 100));
                const isSelected = activeSchoolYear === item.year;
                const isDimmed = activeSchoolYear !== 'all' && !isSelected;
                return (
                  <button
                    key={item.year}
                    type="button"
                    onClick={() => onToggleSchoolYear(item.year)}
                    title={`SY ${item.year}: ${item.count.toLocaleString()} records`}
                    className={`flex-1 min-w-0 flex flex-col items-center justify-end h-full group cursor-pointer transition-opacity ${
                      isDimmed ? 'opacity-40 hover:opacity-80' : ''
                    }`}
                  >
                    <span className="font-mono text-[10px] font-medium text-slate-600 mb-1 tabular-nums opacity-80 group-hover:opacity-100">
                      {item.count}
                    </span>
                    <div
                      className={`w-full max-w-[44px] rounded-t transition-all duration-200 ${
                        isSelected
                          ? 'bg-gold-500'
                          : 'bg-school-900/85 group-hover:bg-school-900'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 sm:gap-3 px-1 pt-1.5">
              {yearBuckets.map((item) => (
                <button
                  key={item.year}
                  type="button"
                  onClick={() => onToggleSchoolYear(item.year)}
                  className={`flex-1 min-w-0 text-center font-mono text-[10px] tabular-nums truncate cursor-pointer ${
                    activeSchoolYear === item.year
                      ? 'text-gold-700 font-semibold'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.year.replace(/^20(\d{2})-20(\d{2})$/, '$1-$2')}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Archive Status Filter Row */}
          {statusBuckets.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onToggleStatus('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    activeStatus === 'all'
                      ? 'bg-school-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  All · <span className="font-mono tabular-nums">{students.length}</span>
                </button>
                {statusBuckets.map(({ status, count }) => {
                  const active = activeStatus === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => onToggleStatus(status)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-school-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                      }`}
                    >
                      {status} · <span className="font-mono tabular-nums">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
