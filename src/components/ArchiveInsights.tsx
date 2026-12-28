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
      <div className="workspace-card rounded-xl p-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="flex items-start gap-3.5">
            <span className="font-mono text-xs font-semibold text-cyan-300 bg-cyan-500/15 border border-cyan-500/30 w-7 h-7 rounded-md flex items-center justify-center shrink-0">
              01
            </span>
            <div>
              <p className="font-display text-sm font-semibold text-white">Upload Your Rosters</p>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Drop in existing CSV, Excel (.xlsx, .xls), or PDF files from LIS or school records.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3.5">
            <span className="font-mono text-xs font-semibold text-blue-300 bg-blue-500/15 border border-blue-500/30 w-7 h-7 rounded-md flex items-center justify-center shrink-0">
              02
            </span>
            <div>
              <p className="font-display text-sm font-semibold text-white">Review Auto-Mapping</p>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Columns like LRN, Name, Birthdate, Sex, Grade &amp; Section match automatically with duplicate protection.
              </p>
            </div>
          </div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <span className="font-mono text-xs font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 w-7 h-7 rounded-md flex items-center justify-center shrink-0">
                03
              </span>
              <div>
                <p className="font-display text-sm font-semibold text-white">Manage &amp; Print</p>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Open any learner workspace for grades, SHA-256 document uploads, and official letterhead reports.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onGoToImport}
              className="action-btn-teal hidden xl:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white rounded-md cursor-pointer whitespace-nowrap shrink-0 self-center"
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
      <div className="lg:col-span-6 workspace-card rounded-xl p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-cyan-400" />
            <h2 className="font-display text-sm font-semibold text-white">
              Learners by Grade Level
            </h2>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-cyan-500 inline-block" />
              Male
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block" />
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
                    ? 'bg-cyan-500/10 ring-1 ring-cyan-500/35'
                    : 'hover:bg-navy-750/60'
                } ${isDimmed ? 'opacity-40 hover:opacity-80' : ''}`}
              >
                <span className="col-span-3 text-xs font-medium text-slate-200 truncate">
                  {b.grade}
                </span>
                <div className="col-span-7 h-5 bg-navy-900 rounded overflow-hidden flex border border-navy-700/60">
                  {b.male > 0 && (
                    <div
                      className="h-full bg-cyan-500 transition-all duration-300"
                      style={{ width: `${Math.max(malePct, 2)}%` }}
                    />
                  )}
                  {b.female > 0 && (
                    <div
                      className="h-full bg-amber-400 transition-all duration-300"
                      style={{ width: `${Math.max(femalePct, 2)}%` }}
                    />
                  )}
                </div>
                <span className="col-span-2 text-right font-mono text-xs font-semibold text-white tabular-nums">
                  {b.total.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-6 workspace-card rounded-xl p-5 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-400" />
              <h2 className="font-display text-sm font-semibold text-white">
                Records by School Year
              </h2>
            </div>
            <span className="text-[11px] text-slate-400">Click bar to filter</span>
          </div>

          <div className="flex items-end gap-2 sm:gap-3 h-28 pt-2 px-1 border-b border-navy-700">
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
                  <span className="font-mono text-[10px] font-medium text-slate-400 mb-1 tabular-nums group-hover:text-white">
                    {item.count}
                  </span>
                  <div
                    className={`w-full max-w-[44px] rounded-t transition-all duration-200 ${
                      isSelected
                        ? 'bg-amber-400'
                        : 'bg-cyan-500/75 group-hover:bg-cyan-400'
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
                    ? 'text-amber-300 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.year.replace(/^20(\d{2})-20(\d{2})$/, '$1-$2')}
              </button>
            ))}
          </div>
        </div>

        {statusBuckets.length > 0 && (
          <div className="mt-5 pt-4 border-t border-navy-700/70">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleStatus('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeStatus === 'all'
                    ? 'bg-cyan-600 text-white'
                    : 'bg-navy-900 text-slate-300 border border-navy-700 hover:text-white'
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
                        ? 'bg-cyan-600 text-white'
                        : 'bg-navy-900 text-slate-300 border border-navy-700 hover:text-white'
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
  );
}
