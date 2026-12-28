import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileText,
  GraduationCap,
  MapPin,
  Pencil,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  DOCUMENT_CATEGORIES,
  DocumentCategory,
  GRADE_LEVEL_OPTIONS,
  GRADE_REMARK_OPTIONS,
  GradeEntry,
  GradeEntryInput,
  GradeRemark,
  StudentRecord,
  SupportingDocument,
} from '../types';
import {
  createSupportingDocument,
  deleteGradeEntry,
  deleteSupportingDocument,
  fetchStudentDocuments,
  fetchStudentGrades,
  saveGradeEntry,
} from '../services/recordsService';
import {
  computeNextVersion,
  computeSha256Hex,
  deleteLocalDocumentBlob,
  formatBytes,
  getLocalDocumentBlob,
  guessDocumentCategory,
  saveLocalDocumentBlob,
} from '../utils/documentStore';
import { formatDisplayDate, formatFullName } from '../utils/studentHelpers';

interface StudentWorkspaceViewProps {
  student: StudentRecord;
  allStudents: StudentRecord[];
  defaultSchoolYear: string;
  onSelectStudent: (student: StudentRecord) => void;
  onBackToDirectory: () => void;
  onAddRecord: () => void;
  onEditStudent: (student: StudentRecord) => void;
  onSoftDeleteStudent: (student: StudentRecord) => void;
  onPrintStudent: (student: StudentRecord) => void;
  onOpenDocumentsTab: (student: StudentRecord) => void;
  onNotify: (tone: 'success' | 'error' | 'info', message: string) => void;
  onAuditChanged: () => void;
}

function computeAgeLabel(dob: string): string {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return 'DOB not set';
  const [y, m, d] = dob.split('-').map(Number);
  const birth = new Date(y, m - 1, d);
  if (Number.isNaN(birth.getTime())) return dob;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const monthDiff = now.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < birth.getDate())) {
    age--;
  }
  return age >= 0 && age < 120 ? `${age} Years` : formatDisplayDate(dob);
}

const STATUS_TEXT_CLASS: Record<StudentRecord['status'], string> = {
  Enrolled: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/15',
  Completed: 'text-cyan-300 border-cyan-500/40 bg-cyan-500/15',
  Graduated: 'text-amber-300 border-amber-500/40 bg-amber-500/15',
  'Transferred Out': 'text-slate-300 border-slate-500/40 bg-slate-500/15',
  Dropped: 'text-rose-300 border-rose-500/40 bg-rose-500/15',
};

const REMARK_BADGE_CLASS: Record<GradeRemark, string> = {
  Excellent: 'bg-sky-500/20 text-sky-300 border border-sky-400/35',
  Passed: 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35',
  'Needs Improvement': 'bg-amber-500/20 text-amber-300 border border-amber-400/35',
  Failed: 'bg-rose-500/20 text-rose-300 border border-rose-400/35',
  Dropped: 'bg-slate-500/20 text-slate-300 border border-slate-400/35',
};

function deriveRemark(finalGrade: number): GradeRemark {
  if (finalGrade >= 90) return 'Excellent';
  if (finalGrade >= 75) return 'Passed';
  if (finalGrade >= 70) return 'Needs Improvement';
  return 'Failed';
}

export function StudentWorkspaceView({
  student,
  allStudents,
  defaultSchoolYear,
  onSelectStudent,
  onBackToDirectory,
  onAddRecord,
  onEditStudent,
  onSoftDeleteStudent,
  onPrintStudent,
  onOpenDocumentsTab,
  onNotify,
  onAuditChanged,
}: StudentWorkspaceViewProps) {
  const [grades, setGrades] = useState<GradeEntry[]>([]);
  const [documents, setDocuments] = useState<SupportingDocument[]>([]);
  const [loadingGrades, setLoadingGrades] = useState(true);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [copiedLrn, setCopiedLrn] = useState(false);

  // Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<DocumentCategory>('Form 137');

  // Preview state
  const [previewDoc, setPreviewDoc] = useState<{
    doc: SupportingDocument;
    url: string;
  } | null>(null);

  // Inline Add/Edit Grade modal
  const [gradeModalOpen, setGradeModalOpen] = useState(false);
  const [editingGrade, setEditingGrade] = useState<GradeEntry | null>(null);
  const [gradeForm, setGradeForm] = useState<GradeEntryInput>({
    courseCode: '',
    courseTitle: '',
    schoolYear: student.lastSchoolYear || defaultSchoolYear,
    gradeLevel: student.gradeLevel || 'Grade 11',
    credits: 3,
    finalGrade: 85,
    remarks: 'Passed',
  });
  const [savingGrade, setSavingGrade] = useState(false);

  const studentLabel = formatFullName(student);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingGrades(true);
    setLoadingDocs(true);
    try {
      const [gList, dList] = await Promise.all([
        fetchStudentGrades(student.id),
        fetchStudentDocuments(student.id),
      ]);
      setGrades(gList);
      setDocuments(dList);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Unable to load learner workspace details.'
      );
    } finally {
      setLoadingGrades(false);
      setLoadingDocs(false);
    }
  }, [student.id, onNotify]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    return () => {
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
    };
  }, [previewDoc]);

  const handleCopyLrn = async () => {
    try {
      await navigator.clipboard.writeText(student.lrn);
      setCopiedLrn(true);
      setTimeout(() => setCopiedLrn(false), 1600);
    } catch {
      onNotify('info', `LRN: ${student.lrn}`);
    }
  };

  const openNewGradeModal = () => {
    setEditingGrade(null);
    setGradeForm({
      courseCode: '',
      courseTitle: '',
      schoolYear: student.lastSchoolYear || defaultSchoolYear,
      gradeLevel: student.gradeLevel || 'Grade 11',
      credits: 3,
      finalGrade: 85,
      remarks: 'Passed',
    });
    setGradeModalOpen(true);
  };

  const openEditGradeModal = (entry: GradeEntry) => {
    setEditingGrade(entry);
    setGradeForm({
      courseCode: entry.courseCode,
      courseTitle: entry.courseTitle,
      schoolYear: entry.schoolYear,
      gradeLevel: entry.gradeLevel,
      credits: entry.credits,
      finalGrade: entry.finalGrade,
      remarks: entry.remarks,
    });
    setGradeModalOpen(true);
  };

  const handleGradeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!gradeForm.courseCode.trim() || !gradeForm.courseTitle.trim()) {
      onNotify('error', 'Enter both a subject/course code and title.');
      return;
    }
    setSavingGrade(true);
    try {
      await saveGradeEntry(student.id, studentLabel, gradeForm, editingGrade?.id);
      onNotify('success', editingGrade ? 'Transcript grade updated.' : 'Subject added to transcript.');
      setGradeModalOpen(false);
      await loadWorkspaceData();
      onAuditChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save grade entry.');
    } finally {
      setSavingGrade(false);
    }
  };

  const handleDeleteGrade = async (entry: GradeEntry) => {
    try {
      await deleteGradeEntry(student.id, studentLabel, entry.id, `${entry.courseCode} ${entry.courseTitle}`);
      setGrades((prev) => prev.filter((g) => g.id !== entry.id));
      onNotify('success', `Removed ${entry.courseCode} from transcript.`);
      onAuditChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete grade entry.');
    }
  };

  const handleFileUploadChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      onNotify('error', 'File exceeds the 50 MB maximum upload limit.');
      return;
    }

    setUploading(true);
    try {
      const checksumSha256 = await computeSha256Hex(file);
      const { version, versionNumber } = computeNextVersion(documents, file.name);
      const category = guessDocumentCategory(file.name) !== 'Other'
        ? guessDocumentCategory(file.name)
        : uploadCategory;
      const docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      await saveLocalDocumentBlob(student.id, docId, file);
      await createSupportingDocument(student.id, studentLabel, {
        id: docId,
        fileName: file.name,
        fileSizeBytes: file.size,
        mimeType: file.type || 'application/octet-stream',
        category,
        checksumSha256,
        version,
        versionNumber,
        notes: '',
      });
      onNotify('success', `Uploaded ${file.name} (${version}) with SHA-256 checksum.`);
      await loadWorkspaceData();
      onAuditChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handlePreviewDoc = async (docMeta: SupportingDocument) => {
    const blob = await getLocalDocumentBlob(student.id, docMeta.id);
    if (!blob) {
      onNotify(
        'info',
        'File metadata is verified in Firestore, but the local binary is only cached on the device where it was uploaded.'
      );
      return;
    }
    const url = URL.createObjectURL(blob);
    if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
    setPreviewDoc({ doc: docMeta, url });
  };

  const handleDownloadDoc = async (docMeta: SupportingDocument) => {
    const blob = await getLocalDocumentBlob(student.id, docMeta.id);
    if (!blob) {
      onNotify('info', 'Local file copy is not cached on this device.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docMeta.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteDoc = async (docMeta: SupportingDocument) => {
    try {
      await deleteSupportingDocument(student.id, studentLabel, docMeta.id, docMeta.fileName);
      await deleteLocalDocumentBlob(student.id, docMeta.id);
      setDocuments((prev) => prev.filter((d) => d.id !== docMeta.id));
      onNotify('success', `Removed ${docMeta.fileName}.`);
      onAuditChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete document.');
    }
  };

  const weightedAverage = useMemo(() => {
    if (grades.length === 0) return null;
    const totalCredits = grades.reduce((s, g) => s + (g.credits || 1), 0);
    if (totalCredits === 0) return null;
    const weightedSum = grades.reduce((s, g) => s + g.finalGrade * (g.credits || 1), 0);
    return (weightedSum / totalCredits).toFixed(2);
  }, [grades]);

  return (
    <div className="space-y-4">
      {/* Top breadcrumb bar + learner switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToDirectory}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer self-start"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Student Directory
        </button>

        <div className="flex items-center gap-2">
          <label htmlFor="workspace-learner-switch" className="text-[11px] text-slate-400 whitespace-nowrap">
            Switch Learner:
          </label>
          <select
            id="workspace-learner-switch"
            value={student.id}
            onChange={(e) => {
              const found = allStudents.find((s) => s.id === e.target.value);
              if (found) onSelectStudent(found);
            }}
            className="px-2.5 py-1.5 text-xs bg-navy-800 border border-navy-600 rounded-md text-slate-200 max-w-xs focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
          >
            {allStudents.slice(0, 150).map((s) => (
              <option key={s.id} value={s.id}>
                {formatFullName(s)} ({s.lrn})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Centerpiece Learner Workspace Card */}
      <div className="workspace-card rounded-xl overflow-hidden shadow-xl shadow-black/25">
        {/* Learner Identity Header */}
        <div className="p-5 sm:p-6 border-b border-navy-700/80">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-navy-700 border border-navy-600 flex items-center justify-center shrink-0">
                <User className="w-9 h-9 text-slate-300" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
                  <span className="tabular-nums">LRN {student.lrn}</span>
                  <button
                    type="button"
                    onClick={handleCopyLrn}
                    title="Copy LRN"
                    className="p-0.5 text-slate-500 hover:text-cyan-400 transition-colors cursor-pointer"
                  >
                    {copiedLrn ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight mt-0.5 truncate uppercase">
                  {studentLabel}
                </h1>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5 text-cyan-400" />
                    {student.gradeLevel}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {student.sectionAttended}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    {student.sex} · {computeAgeLabel(student.dateOfBirth)}
                  </span>
                  <span className="font-mono text-slate-300 tabular-nums">
                    SY {student.lastSchoolYear}
                  </span>
                </div>
                {student.remarks && (
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Filing Note: <span className="text-slate-300">{student.remarks}</span>
                  </p>
                )}
              </div>
            </div>

            <span
              className={`self-start px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide rounded border ${STATUS_TEXT_CLASS[student.status]}`}
            >
              {student.status}
            </span>
          </div>

          {/* 5-Button Semantic Action Bar (matches reference mockup) */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mt-6">
            <button
              type="button"
              onClick={onAddRecord}
              className="action-btn-teal inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white rounded-md cursor-pointer whitespace-nowrap transition-all"
            >
              <Plus className="w-4 h-4" />
              Add Record
            </button>
            <button
              type="button"
              onClick={() => onEditStudent(student)}
              className="action-btn-blue inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white rounded-md cursor-pointer whitespace-nowrap transition-all"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="action-btn-emerald inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white rounded-md cursor-pointer whitespace-nowrap transition-all disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Uploading…' : 'Upload File'}
            </button>
            <button
              type="button"
              onClick={() => onSoftDeleteStudent(student)}
              className="action-btn-crimson inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white rounded-md cursor-pointer whitespace-nowrap transition-all"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
            <button
              type="button"
              onClick={() => onPrintStudent(student)}
              className="action-btn-amber col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-950 rounded-md cursor-pointer whitespace-nowrap transition-all"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Record
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={handleFileUploadChange}
            accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv"
          />
        </div>

        {/* Transcript & Grades Table Section */}
        <div className="p-5 sm:p-6 border-b border-navy-700/80">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                School Year {student.lastSchoolYear} · {student.gradeLevel}
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Permanent subject transcript &amp; final grades
                {weightedAverage && (
                  <>
                    {' '}· Weighted Average:{' '}
                    <span className="font-mono font-semibold text-cyan-300 tabular-nums">
                      {weightedAverage}
                    </span>
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={openNewGradeModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/35 rounded-md cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Subject Grade
            </button>
          </div>

          <div className="workspace-subcard rounded-lg overflow-hidden">
            <div className="overflow-x-auto archive-scroll">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-navy-800/80 border-b border-navy-700 text-slate-300 font-semibold">
                    <th className="px-4 py-2.5 whitespace-nowrap">Course Code</th>
                    <th className="px-4 py-2.5">Course Title</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Credits</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">Final Grade</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Remarks</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-700/60">
                  {loadingGrades ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        Loading transcript records…
                      </td>
                    </tr>
                  ) : grades.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center">
                        <p className="text-slate-300 font-medium">No subject grades recorded yet.</p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Click &ldquo;Add Subject Grade&rdquo; to populate this learner&apos;s permanent transcript.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    grades.map((g) => (
                      <tr key={g.id} className="hover:bg-navy-800/50 transition-colors">
                        <td className="px-4 py-2.5 font-mono text-slate-200 whitespace-nowrap">
                          {g.courseCode}
                        </td>
                        <td className="px-4 py-2.5 text-slate-100">{g.courseTitle}</td>
                        <td className="px-4 py-2.5 text-center font-mono text-slate-300 tabular-nums">
                          {g.credits}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-white tabular-nums">
                          {g.finalGrade}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded ${
                              REMARK_BADGE_CLASS[g.remarks] || REMARK_BADGE_CLASS.Passed
                            }`}
                          >
                            {g.remarks}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditGradeModal(g)}
                              title="Edit grade"
                              className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteGrade(g)}
                              title="Remove grade"
                              className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Supporting Documents (Uploaded) Section */}
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-300">
                Supporting Documents (Uploaded)
              </h2>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                ({documents.length})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Default upload category"
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value as DocumentCategory)}
                className="px-2 py-1 text-[11px] bg-navy-900 border border-navy-600 rounded text-slate-300"
              >
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onOpenDocumentsTab(student)}
                className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer whitespace-nowrap"
              >
                Manage vault
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {loadingDocs ? (
            <p className="text-xs text-slate-400 py-4">Loading documents…</p>
          ) : documents.length === 0 ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full workspace-subcard rounded-lg border-dashed border-navy-500 hover:border-emerald-400/60 p-5 text-center transition-colors cursor-pointer"
            >
              <Upload className="w-5 h-5 text-emerald-400 mx-auto mb-1.5" />
              <p className="text-xs font-medium text-slate-200">
                No supporting documents uploaded yet
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Click to attach Birth Certificate, Form 137, or Transfer Credentials (automatic SHA-256 checksum &amp; versioning)
              </p>
            </button>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {documents.map((docMeta) => {
                const isPdf = docMeta.fileName.toLowerCase().endsWith('.pdf');
                return (
                  <div
                    key={docMeta.id}
                    className="workspace-subcard rounded-lg p-3.5 flex items-start justify-between gap-3 hover:border-navy-500 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                          isPdf
                            ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                            : 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                        }`}
                      >
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-100 truncate" title={docMeta.fileName}>
                          {docMeta.fileName}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                          {formatBytes(docMeta.fileSizeBytes)} · {docMeta.version}
                        </p>
                        <p
                          className="text-[10px] text-emerald-400/90 mt-1 font-mono inline-flex items-center gap-1"
                          title={`SHA-256: ${docMeta.checksumSha256}`}
                        >
                          <ShieldCheck className="w-3 h-3 shrink-0" />
                          {docMeta.checksumSha256.slice(0, 12)}…
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePreviewDoc(docMeta)}
                        title="Preview document"
                        className="p-1.5 text-slate-400 hover:text-cyan-300 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadDoc(docMeta)}
                        title="Download"
                        className="p-1.5 text-slate-400 hover:text-emerald-300 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDoc(docMeta)}
                        title="Delete document record"
                        className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Grade Modal */}
      {gradeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
          role="dialog"
          aria-modal="true"
        >
          <div className="workspace-card rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-navy-700">
              <h3 className="font-display text-sm font-semibold text-white">
                {editingGrade ? 'Edit Transcript Grade' : 'Add Subject Grade'}
              </h3>
              <button
                type="button"
                onClick={() => setGradeModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGradeSubmit} className="p-5 space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Course Code *
                  </label>
                  <input
                    type="text"
                    value={gradeForm.courseCode}
                    onChange={(e) => setGradeForm((p) => ({ ...p, courseCode: e.target.value }))}
                    placeholder="MATH11"
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                    required
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Course Title *
                  </label>
                  <input
                    type="text"
                    value={gradeForm.courseTitle}
                    onChange={(e) => setGradeForm((p) => ({ ...p, courseTitle: e.target.value }))}
                    placeholder="General Mathematics"
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    School Year
                  </label>
                  <input
                    type="text"
                    value={gradeForm.schoolYear}
                    onChange={(e) => setGradeForm((p) => ({ ...p, schoolYear: e.target.value }))}
                    placeholder="2025-2026"
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Grade Level
                  </label>
                  <select
                    value={gradeForm.gradeLevel}
                    onChange={(e) => setGradeForm((p) => ({ ...p, gradeLevel: e.target.value }))}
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
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Credits
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={0.5}
                    value={gradeForm.credits}
                    onChange={(e) =>
                      setGradeForm((p) => ({ ...p, credits: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Final Grade
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={gradeForm.finalGrade}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setGradeForm((p) => ({
                        ...p,
                        finalGrade: val,
                        remarks: deriveRemark(val),
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Remarks
                  </label>
                  <select
                    value={gradeForm.remarks}
                    onChange={(e) =>
                      setGradeForm((p) => ({ ...p, remarks: e.target.value as GradeRemark }))
                    }
                    className="w-full px-2.5 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white"
                  >
                    {GRADE_REMARK_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-navy-700">
                <button
                  type="button"
                  onClick={() => setGradeModalOpen(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGrade}
                  className="action-btn-teal px-4 py-2 text-xs font-semibold text-white rounded-md cursor-pointer disabled:opacity-60"
                >
                  {savingGrade ? 'Saving…' : editingGrade ? 'Save Changes' : 'Add Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Local Document Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          role="dialog"
          aria-modal="true"
        >
          <div className="workspace-card rounded-xl w-full max-w-4xl h-[82vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-navy-700 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {previewDoc.doc.fileName}
                </p>
                <p className="text-[11px] font-mono text-slate-400">
                  {previewDoc.doc.version} · SHA-256: {previewDoc.doc.checksumSha256}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadDoc(previewDoc.doc)}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-navy-750 hover:bg-navy-700 border border-navy-600 rounded-md cursor-pointer"
                >
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewDoc.url);
                    setPreviewDoc(null);
                  }}
                  className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-navy-950 overflow-auto flex items-center justify-center p-3">
              {previewDoc.doc.mimeType.startsWith('image/') ? (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.doc.fileName}
                  className="max-w-full max-h-full object-contain rounded"
                />
              ) : (
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.doc.fileName}
                  className="w-full h-full bg-white rounded"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
