import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { GraduationCap, Pencil, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import {
  GRADE_LEVEL_OPTIONS,
  GRADE_REMARK_OPTIONS,
  GradeEntry,
  GradeEntryInput,
  GradeRemark,
  StudentRecord,
} from '../types';
import {
  deleteGradeEntry,
  fetchStudentGrades,
  saveGradeEntry,
} from '../services/recordsService';
import { formatFullName } from '../utils/studentHelpers';

interface TranscriptsViewProps {
  students: StudentRecord[];
  selectedStudent: StudentRecord | null;
  defaultSchoolYear: string;
  onSelectStudent: (student: StudentRecord) => void;
  onPrintStudent: (student: StudentRecord) => void;
  onNotify: (tone: 'success' | 'error' | 'info', message: string) => void;
  onAuditChanged: () => void;
}

const REMARK_BADGE: Record<GradeRemark, string> = {
  Excellent: 'bg-sky-500/20 text-sky-300 border border-sky-400/35',
  Passed: 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35',
  'Needs Improvement': 'bg-amber-500/20 text-amber-300 border border-amber-400/35',
  Failed: 'bg-rose-500/20 text-rose-300 border border-rose-400/35',
  Dropped: 'bg-slate-500/20 text-slate-300 border border-slate-400/35',
};

function autoRemark(grade: number): GradeRemark {
  if (grade >= 90) return 'Excellent';
  if (grade >= 75) return 'Passed';
  if (grade >= 70) return 'Needs Improvement';
  return 'Failed';
}

export function TranscriptsView({
  students,
  selectedStudent,
  defaultSchoolYear,
  onSelectStudent,
  onPrintStudent,
  onNotify,
  onAuditChanged,
}: TranscriptsViewProps) {
  const [search, setSearch] = useState('');
  const [grades, setGrades] = useState<GradeEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [syFilter, setSyFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<GradeEntry | null>(null);
  const [saving, setSaving] = useState(false);

  const activeStudent = selectedStudent || students[0] || null;

  const [form, setForm] = useState<GradeEntryInput>({
    courseCode: '',
    courseTitle: '',
    schoolYear: activeStudent?.lastSchoolYear || defaultSchoolYear,
    gradeLevel: activeStudent?.gradeLevel || 'Grade 11',
    credits: 3,
    finalGrade: 85,
    remarks: 'Passed',
  });

  const matchingStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students.slice(0, 80);
    return students
      .filter((s) =>
        `${s.lrn} ${s.lastName} ${s.firstName} ${s.sectionAttended}`.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [students, search]);

  const loadGrades = useCallback(async () => {
    if (!activeStudent) return;
    setLoading(true);
    try {
      const list = await fetchStudentGrades(activeStudent.id);
      setGrades(list);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load grades.');
    } finally {
      setLoading(false);
    }
  }, [activeStudent, onNotify]);

  useEffect(() => {
    loadGrades();
  }, [loadGrades]);

  const schoolYears = useMemo(
    () => Array.from(new Set(grades.map((g) => g.schoolYear))).sort().reverse(),
    [grades]
  );

  const visibleGrades = useMemo(
    () => (syFilter === 'all' ? grades : grades.filter((g) => g.schoolYear === syFilter)),
    [grades, syFilter]
  );

  const stats = useMemo(() => {
    const totalCredits = visibleGrades.reduce((s, g) => s + (g.credits || 0), 0);
    const denom = visibleGrades.reduce((s, g) => s + (g.credits || 1), 0);
    const avg =
      denom > 0
        ? visibleGrades.reduce((s, g) => s + g.finalGrade * (g.credits || 1), 0) / denom
        : 0;
    const passed = visibleGrades.filter((g) => g.remarks === 'Passed' || g.remarks === 'Excellent').length;
    return { totalCredits, avg: avg ? avg.toFixed(2) : '—', passed };
  }, [visibleGrades]);

  const openAdd = () => {
    if (!activeStudent) return;
    setEditing(null);
    setForm({
      courseCode: '',
      courseTitle: '',
      schoolYear: activeStudent.lastSchoolYear || defaultSchoolYear,
      gradeLevel: activeStudent.gradeLevel || 'Grade 11',
      credits: 3,
      finalGrade: 85,
      remarks: 'Passed',
    });
    setModalOpen(true);
  };

  const openEdit = (g: GradeEntry) => {
    setEditing(g);
    setForm({
      courseCode: g.courseCode,
      courseTitle: g.courseTitle,
      schoolYear: g.schoolYear,
      gradeLevel: g.gradeLevel,
      credits: g.credits,
      finalGrade: g.finalGrade,
      remarks: g.remarks,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeStudent) return;
    setSaving(true);
    try {
      await saveGradeEntry(activeStudent.id, formatFullName(activeStudent), form, editing?.id);
      onNotify('success', editing ? 'Grade updated.' : 'Grade added.');
      setModalOpen(false);
      await loadGrades();
      onAuditChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (g: GradeEntry) => {
    if (!activeStudent) return;
    try {
      await deleteGradeEntry(activeStudent.id, formatFullName(activeStudent), g.id, `${g.courseCode} ${g.courseTitle}`);
      setGrades((prev) => prev.filter((x) => x.id !== g.id));
      onNotify('success', `Deleted ${g.courseCode}.`);
      onAuditChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  if (students.length === 0) {
    return (
      <div className="workspace-card rounded-xl p-12 text-center">
        <GraduationCap className="w-10 h-10 text-slate-600 mx-auto mb-3" />
        <h2 className="font-display text-lg font-semibold text-white">No student records yet</h2>
        <p className="text-sm text-slate-400 mt-1">
          Add a student or import a roster first before recording transcript grades.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="workspace-card rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-white">Transcript &amp; Grades</h1>
          <p className="text-xs text-slate-400 mt-1">
            Manage permanent subject entries, credits, and weighted averages per learner.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter learners..."
              className="pl-8 pr-3 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200 w-44 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
            />
          </div>
          <select
            aria-label="Select learner"
            value={activeStudent?.id || ''}
            onChange={(e) => {
              const s = students.find((x) => x.id === e.target.value);
              if (s) onSelectStudent(s);
            }}
            className="px-3 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200 max-w-xs"
          >
            {matchingStudents.map((s) => (
              <option key={s.id} value={s.id}>
                {formatFullName(s)} — {s.lrn}
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeStudent && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="workspace-card rounded-xl p-4">
              <p className="text-xs text-slate-400">Weighted Average</p>
              <p className="font-mono text-2xl font-bold text-cyan-300 tabular-nums mt-1">
                {stats.avg}
              </p>
            </div>
            <div className="workspace-card rounded-xl p-4">
              <p className="text-xs text-slate-400">Total Credits</p>
              <p className="font-mono text-2xl font-bold text-white tabular-nums mt-1">
                {stats.totalCredits}
              </p>
            </div>
            <div className="workspace-card rounded-xl p-4">
              <p className="text-xs text-slate-400">Subjects Passed</p>
              <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums mt-1">
                {stats.passed} <span className="text-slate-500 text-base">/ {visibleGrades.length}</span>
              </p>
            </div>
          </div>

          <div className="workspace-card rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-700 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <p className="font-display text-sm font-semibold text-white">
                    {formatFullName(activeStudent)}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400">
                    LRN {activeStudent.lrn} · {activeStudent.gradeLevel} · {activeStudent.sectionAttended}
                  </p>
                </div>
                {schoolYears.length > 0 && (
                  <select
                    value={syFilter}
                    onChange={(e) => setSyFilter(e.target.value)}
                    className="px-2.5 py-1 text-xs bg-navy-900 border border-navy-600 rounded-md text-slate-200"
                  >
                    <option value="all">All School Years</option>
                    {schoolYears.map((sy) => (
                      <option key={sy} value={sy}>
                        SY {sy}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openAdd}
                  className="action-btn-teal inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Grade
                </button>
                <button
                  type="button"
                  onClick={() => onPrintStudent(activeStudent)}
                  className="action-btn-amber inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 rounded-md cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Sheet
                </button>
              </div>
            </div>

            <div className="overflow-x-auto archive-scroll">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-navy-800/80 border-b border-navy-700 text-slate-300 font-semibold">
                    <th className="px-4 py-2.5">School Year</th>
                    <th className="px-4 py-2.5">Course Code</th>
                    <th className="px-4 py-2.5">Course Title</th>
                    <th className="px-4 py-2.5 text-center">Credits</th>
                    <th className="px-4 py-2.5 text-right">Final Grade</th>
                    <th className="px-4 py-2.5">Remarks</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-700/60">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                        Loading transcript entries…
                      </td>
                    </tr>
                  ) : visibleGrades.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                        No transcript subjects found for this learner yet.
                      </td>
                    </tr>
                  ) : (
                    visibleGrades.map((g) => (
                      <tr key={g.id} className="hover:bg-navy-800/50 transition-colors">
                        <td className="px-4 py-2.5 font-mono text-slate-300 whitespace-nowrap">
                          {g.schoolYear} · {g.gradeLevel}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-200">{g.courseCode}</td>
                        <td className="px-4 py-2.5 text-slate-100">{g.courseTitle}</td>
                        <td className="px-4 py-2.5 text-center font-mono text-slate-300 tabular-nums">
                          {g.credits}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-white tabular-nums">
                          {g.finalGrade}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`inline-block px-2 py-0.5 text-[10px] font-bold uppercase rounded ${REMARK_BADGE[g.remarks]}`}>
                            {g.remarks}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEdit(g)}
                            className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                            title="Edit"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(g)}
                            className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer ml-1"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" role="dialog" aria-modal="true">
          <div className="workspace-card rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-navy-700">
              <h3 className="font-display text-sm font-semibold text-white">
                {editing ? 'Edit Subject Grade' : 'Add Subject Grade'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Course Code *</label>
                  <input
                    type="text"
                    value={form.courseCode}
                    onChange={(e) => setForm((p) => ({ ...p, courseCode: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white"
                    required
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] text-slate-300 mb-1">Course Title *</label>
                  <input
                    type="text"
                    value={form.courseTitle}
                    onChange={(e) => setForm((p) => ({ ...p, courseTitle: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">School Year</label>
                  <input
                    type="text"
                    value={form.schoolYear}
                    onChange={(e) => setForm((p) => ({ ...p, schoolYear: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Grade Level</label>
                  <select
                    value={form.gradeLevel}
                    onChange={(e) => setForm((p) => ({ ...p, gradeLevel: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white"
                  >
                    {GRADE_LEVEL_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Credits</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={0.5}
                    value={form.credits}
                    onChange={(e) => setForm((p) => ({ ...p, credits: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Final Grade</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.finalGrade}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setForm((p) => ({ ...p, finalGrade: val, remarks: autoRemark(val) }));
                    }}
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Remarks</label>
                  <select
                    value={form.remarks}
                    onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value as GradeRemark }))}
                    className="w-full px-2 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white"
                  >
                    {GRADE_REMARK_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-navy-700">
                <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-2 text-xs text-slate-300 hover:text-white cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="action-btn-teal px-4 py-2 text-xs font-semibold text-white rounded-md cursor-pointer disabled:opacity-60">
                  {saving ? 'Saving…' : 'Save Grade'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
