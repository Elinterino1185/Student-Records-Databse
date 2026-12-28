import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  History,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  AppPreferences,
  DOCUMENT_CATEGORIES,
  DocumentCategory,
  ImportLog,
  StudentRecord,
  SupportingDocument,
} from '../types';
import {
  createSupportingDocument,
  deleteSupportingDocument,
  fetchAllSupportingDocuments,
  fetchStudentDocuments,
  GlobalSupportingDocument,
} from '../services/recordsService';
import {
  computeNextVersion,
  computeSha256Hex,
  deleteLocalDocumentBlob,
  formatBytes,
  formatShortTimestamp,
  getLocalDocumentBlob,
  guessDocumentCategory,
  listLocalDocumentKeys,
  saveLocalDocumentBlob,
} from '../utils/documentStore';
import { matchesTextTokens } from '../utils/searchHelpers';
import { formatFullName, formatTimestamp } from '../utils/studentHelpers';
import { ImportView } from './ImportView';

interface DocumentsViewProps {
  students: StudentRecord[];
  selectedStudent: StudentRecord | null;
  existingLrns: Set<string>;
  importLogs: ImportLog[];
  preferences: AppPreferences;
  initialSubTab?: 'vault' | 'import';
  externalSearch?: { key: number; query: string; scope?: 'all' | 'student' } | null;
  onSelectStudent: (student: StudentRecord) => void;
  onOpenStudentWorkspace?: (student: StudentRecord) => void;
  onOpenRecords?: () => void;
  onImportComplete: () => Promise<void>;
  onNotify: (tone: 'success' | 'error' | 'info', message: string) => void;
  onAuditChanged: () => void;
}

export function DocumentsView({
  students,
  selectedStudent,
  existingLrns,
  importLogs,
  preferences,
  initialSubTab = 'vault',
  externalSearch,
  onSelectStudent,
  onOpenStudentWorkspace,
  onOpenRecords,
  onImportComplete,
  onNotify,
  onAuditChanged,
}: DocumentsViewProps) {
  const [subTab, setSubTab] = useState<'vault' | 'import'>(initialSubTab);
  const [viewScope, setViewScope] = useState<'all' | 'student'>('all');
  const [allDocs, setAllDocs] = useState<GlobalSupportingDocument[]>([]);
  const [studentDocs, setStudentDocs] = useState<SupportingDocument[]>([]);
  const [localKeys, setLocalKeys] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [learnerFilter, setLearnerFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [category, setCategory] = useState<DocumentCategory>('Form 137');
  const [notes, setNotes] = useState('');
  const [previewDoc, setPreviewDoc] = useState<{
    doc: SupportingDocument;
    studentId: string;
    url: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activeStudent = selectedStudent || students[0] || null;

  const studentMap = useMemo(() => {
    const map = new Map<string, StudentRecord>();
    for (const s of students) map.set(s.id, s);
    return map;
  }, [students]);

  const filteredLearners = useMemo(() => {
    const q = learnerFilter.trim();
    if (!q) return students;
    return students.filter((s) =>
      matchesTextTokens(`${s.lrn} ${formatFullName(s)} ${s.gradeLevel} ${s.sectionAttended}`, q)
    );
  }, [students, learnerFilter]);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (!externalSearch) return;
    setSearchQuery(externalSearch.query);
    if (externalSearch.scope) setViewScope(externalSearch.scope);
    setSubTab('vault');
  }, [externalSearch]);

  const loadVaultData = useCallback(async () => {
    setLoading(true);
    try {
      const [localSet, allList, singleList] = await Promise.all([
        listLocalDocumentKeys(),
        fetchAllSupportingDocuments(200).catch(() => [] as GlobalSupportingDocument[]),
        activeStudent
          ? fetchStudentDocuments(activeStudent.id).catch(() => [] as SupportingDocument[])
          : Promise.resolve([] as SupportingDocument[]),
      ]);
      setLocalKeys(localSet);
      setAllDocs(allList);
      setStudentDocs(singleList);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to fetch documents.');
    } finally {
      setLoading(false);
    }
  }, [activeStudent, onNotify]);

  useEffect(() => {
    if (subTab === 'vault') void loadVaultData();
  }, [subTab, loadVaultData]);

  const displayedDocs = useMemo<GlobalSupportingDocument[]>(() => {
    const source: GlobalSupportingDocument[] =
      viewScope === 'all'
        ? allDocs
        : studentDocs.map((d) => ({ ...d, studentId: activeStudent?.id || '' }));

    const q = searchQuery.trim();
    if (!q) return source;
    return source.filter((d) => {
      const stu = studentMap.get(d.studentId);
      const stuText = stu ? `${formatFullName(stu)} ${stu.lrn} ${stu.sectionAttended}` : d.studentId;
      return matchesTextTokens(
        `${d.fileName} ${d.category} ${d.notes} ${d.uploadedByName} ${d.mimeType} ${stuText}`,
        q
      );
    });
  }, [viewScope, allDocs, studentDocs, activeStudent, searchQuery, studentMap]);

  const processUploadFiles = async (fileList: FileList | File[]) => {
    if (!activeStudent) {
      onNotify('error', 'Select a learner record first.');
      return;
    }
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploading(true);
    let currentDocs = [...studentDocs];
    let uploadedCount = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadStatus(`Uploading ${i + 1} of ${files.length}: ${file.name}`);
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (file.size > 50 * 1024 * 1024) {
          onNotify('error', `Skipped ${file.name} (exceeds 50 MB limit).`);
          continue;
        }
        const checksumSha256 = await computeSha256Hex(file);
        const { version, versionNumber } = computeNextVersion(currentDocs, file.name);
        const detectedCat = guessDocumentCategory(file.name);
        const chosenCat = detectedCat !== 'Other' ? detectedCat : category;
        const docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        await saveLocalDocumentBlob(activeStudent.id, docId, file);
        await createSupportingDocument(activeStudent.id, formatFullName(activeStudent), {
          id: docId,
          fileName: file.name,
          fileSizeBytes: file.size,
          mimeType: file.type || 'application/octet-stream',
          category: chosenCat,
          checksumSha256,
          version,
          versionNumber,
          notes,
        });
        currentDocs = [
          {
            id: docId,
            fileName: file.name,
            fileSizeBytes: file.size,
            mimeType: file.type || 'application/octet-stream',
            category: chosenCat,
            checksumSha256,
            version,
            versionNumber,
            notes,
            ownerId: '',
            uploadedByName: '',
          },
          ...currentDocs,
        ];
        uploadedCount++;
      }
      if (uploadedCount > 0) {
        onNotify(
          'success',
          `Uploaded ${uploadedCount} document${uploadedCount === 1 ? '' : 's'} with SHA-256 verification.`
        );
        setNotes('');
        await loadVaultData();
        onAuditChanged();
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      setUploadStatus('');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) void processUploadFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files) void processUploadFiles(e.dataTransfer.files);
  };

  const handlePreview = async (docMeta: GlobalSupportingDocument) => {
    const targetStudentId = docMeta.studentId || activeStudent?.id;
    if (!targetStudentId) return;
    try {
      const blob = await getLocalDocumentBlob(targetStudentId, docMeta.id);
      if (!blob) {
        onNotify(
          'info',
          'File record is verified in Firestore, but the file bytes are only stored on the device where it was uploaded.'
        );
        return;
      }
      const url = URL.createObjectURL(blob);
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
      setPreviewDoc({ doc: docMeta, studentId: targetStudentId, url });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to preview document.');
    }
  };

  const handleDownload = async (docMeta: GlobalSupportingDocument) => {
    const targetStudentId = docMeta.studentId || activeStudent?.id;
    if (!targetStudentId) return;
    try {
      const blob = await getLocalDocumentBlob(targetStudentId, docMeta.id);
      if (!blob) {
        onNotify('info', 'Local file copy is not available on this device.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = docMeta.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to download document.');
    }
  };

  const handleDelete = async (docMeta: GlobalSupportingDocument) => {
    const targetStudentId = docMeta.studentId || activeStudent?.id;
    if (!targetStudentId) return;
    const stu = studentMap.get(targetStudentId);
    const label = stu ? formatFullName(stu) : targetStudentId;
    try {
      await deleteSupportingDocument(targetStudentId, label, docMeta.id, docMeta.fileName);
      await deleteLocalDocumentBlob(targetStudentId, docMeta.id);
      setAllDocs((prev) => prev.filter((d) => !(d.id === docMeta.id && d.studentId === targetStudentId)));
      setStudentDocs((prev) => prev.filter((d) => d.id !== docMeta.id));
      onNotify('success', `Removed ${docMeta.fileName}.`);
      onAuditChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const filteredImportLogs = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return importLogs;
    return importLogs.filter((log) =>
      matchesTextTokens(`${log.fileName} ${log.importedByName} ${log.duplicateMode}`, q)
    );
  }, [importLogs, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Sub-navigation tabs */}
      <div className="workspace-card rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-white">Documents &amp; Uploads</h1>
          <p className="text-xs text-slate-400 mt-1">
            Browse all uploaded learner credentials, review batch import history, or upload new files.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-navy-900 border border-navy-700 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab('vault')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'vault'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FolderArchive className="w-3.5 h-3.5" />
            Uploaded Files ({allDocs.length + importLogs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('import')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'import'
                ? 'bg-cyan-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Batch Roster Import
          </button>
        </div>
      </div>

      {subTab === 'import' ? (
        <ImportView
          existingLrns={existingLrns}
          importLogs={importLogs}
          preferences={preferences}
          onImportComplete={onImportComplete}
          onOpenRecords={onOpenRecords}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Upload Dropzone Card */}
            <div className="lg:col-span-5 workspace-card rounded-xl p-5 space-y-4">
              {students.length === 0 ? (
                <div className="py-8 text-center">
                  <FolderArchive className="w-9 h-9 text-slate-600 mx-auto mb-3" />
                  <p className="text-sm font-semibold text-white">No student records yet</p>
                  <p className="text-xs text-slate-400 mt-1 mb-4">
                    Import a roster first to attach supporting credentials to learners.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubTab('import')}
                    className="action-btn-teal px-4 py-2 text-xs font-semibold text-white rounded-md cursor-pointer"
                  >
                    Open Batch Roster Import
                  </button>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <label className="block text-[11px] font-medium text-slate-300">
                      Attach Upload to Learner Record
                    </label>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={learnerFilter}
                        onChange={(e) => setLearnerFilter(e.target.value)}
                        placeholder="Filter learners by name or LRN…"
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-navy-900 border border-navy-600 rounded-md text-white placeholder:text-slate-500"
                      />
                    </div>
                    <select
                      value={activeStudent?.id || ''}
                      onChange={(e) => {
                        const s = students.find((x) => x.id === e.target.value);
                        if (s) onSelectStudent(s);
                      }}
                      className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white"
                    >
                      {activeStudent &&
                        !filteredLearners.some((x) => x.id === activeStudent.id) && (
                          <option value={activeStudent.id}>
                            {formatFullName(activeStudent)} — {activeStudent.lrn}
                          </option>
                        )}
                      {filteredLearners.map((s) => (
                        <option key={s.id} value={s.id}>
                          {formatFullName(s)} — {s.lrn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Document Category
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                        className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white"
                      >
                        {DOCUMENT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Optional Notes
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="e.g. Certified true copy"
                        className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white"
                      />
                    </div>
                  </div>

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    onClick={() => fileRef.current?.click()}
                    className={`rounded-xl border-2 border-dashed p-7 text-center cursor-pointer transition-colors ${
                      isDragging
                        ? 'border-emerald-400 bg-emerald-500/10'
                        : 'border-navy-500 bg-navy-900/70 hover:border-emerald-400/70'
                    }`}
                  >
                    <Upload className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-white truncate max-w-full">
                      {uploading
                        ? uploadStatus || 'Hashing & Uploading…'
                        : 'Drop files here or click to browse'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      PDF, images, Word, or Excel · up to 50 MB per file
                    </p>
                    <div className="mt-3 pt-3 border-t border-navy-700/70 text-[11px] text-emerald-300/90 space-y-1">
                      <p className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Automatic SHA-256 checksum &amp; versioning
                      </p>
                    </div>
                    <input
                      ref={fileRef}
                      type="file"
                      multiple
                      className="hidden"
                      onChange={handleFileChange}
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv"
                    />
                  </div>

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    File records and SHA-256 checksums sync across all devices in Firestore. Original file bytes stay cached locally in this browser&apos;s storage.
                  </p>
                </>
              )}
            </div>

            {/* Uploaded Documents List (All Learners or Selected Learner) */}
            <div className="lg:col-span-7 workspace-card rounded-xl p-5 flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">
                    {viewScope === 'all'
                      ? 'All Supporting Documents'
                      : activeStudent
                      ? `${formatFullName(activeStudent)} — Vault`
                      : 'Document Vault'}
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                    {displayedDocs.length} file{displayedDocs.length === 1 ? '' : 's'} shown
                  </p>
                </div>

                <div className="inline-flex items-center gap-1 p-0.5 bg-navy-900 border border-navy-700 rounded-md self-start text-[11px]">
                  <button
                    type="button"
                    onClick={() => setViewScope('all')}
                    className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                      viewScope === 'all'
                        ? 'bg-[#1f3348] text-cyan-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    All ({allDocs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewScope('student')}
                    className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                      viewScope === 'student'
                        ? 'bg-[#1f3348] text-cyan-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Selected Learner ({studentDocs.length})
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search uploaded files by filename, learner name, LRN, or category…"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                />
              </div>

              {loading ? (
                <p className="text-xs text-slate-400 py-10 text-center">Loading uploaded files…</p>
              ) : displayedDocs.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
                  <FileText className="w-9 h-9 text-slate-600 mb-2" />
                  <p className="text-sm text-slate-300 font-medium">
                    {searchQuery.trim()
                      ? 'No uploaded files match your search'
                      : viewScope === 'all'
                      ? 'No supporting documents uploaded yet'
                      : 'No documents attached to this learner'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">
                    {importLogs.length > 0
                      ? 'If you uploaded Excel, CSV, or PDF roster files, see Batch Import History below.'
                      : 'Upload Birth Certificate, Form 137, or Transfer Credentials on the left, or switch to Batch Roster Import.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 overflow-y-auto archive-scroll max-h-[420px] pr-1">
                  {displayedDocs.map((docMeta) => {
                    const stu = studentMap.get(docMeta.studentId);
                    const hasLocal = localKeys.has(`${docMeta.studentId}::${docMeta.id}`);
                    return (
                      <div
                        key={`${docMeta.studentId}-${docMeta.id}`}
                        className="workspace-subcard rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/30 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">
                              {docMeta.fileName}
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {docMeta.category} · {formatBytes(docMeta.fileSizeBytes)} ·{' '}
                              <span className="font-mono text-cyan-300">{docMeta.version}</span>
                              {hasLocal && (
                                <span className="ml-2 text-emerald-400">· On this device</span>
                              )}
                            </p>
                            {viewScope === 'all' && (
                              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-300">
                                <User className="w-3 h-3 text-cyan-400 shrink-0" />
                                {stu && onOpenStudentWorkspace ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenStudentWorkspace(stu)}
                                    className="text-cyan-300 hover:underline truncate cursor-pointer text-left"
                                  >
                                    {formatFullName(stu)} ({stu.lrn})
                                  </button>
                                ) : (
                                  <span className="font-mono text-slate-400 truncate">
                                    LRN {docMeta.studentId || '—'}
                                  </span>
                                )}
                              </div>
                            )}
                            <p className="text-[10px] font-mono text-emerald-400/90 mt-1 truncate">
                              SHA-256: {docMeta.checksumSha256}
                            </p>
                            <p className="text-[10px] text-slate-500 mt-0.5">
                              {docMeta.uploadedByName} · {formatShortTimestamp(docMeta.createdAt)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                          <button
                            type="button"
                            onClick={() => void handlePreview(docMeta)}
                            className="p-2 text-slate-400 hover:text-cyan-300 rounded-md hover:bg-navy-800 cursor-pointer"
                            title="Preview"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownload(docMeta)}
                            className="p-2 text-slate-400 hover:text-emerald-300 rounded-md hover:bg-navy-800 cursor-pointer"
                            title="Download"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(docMeta)}
                            className="p-2 text-slate-400 hover:text-rose-400 rounded-md hover:bg-navy-800 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Batch Imported Files History (always visible so users find roster uploads immediately) */}
          <div className="workspace-card rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-700 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-cyan-400" />
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">
                    Batch Roster Import History
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Files imported through Batch Roster Import add learner rows directly to Student Records.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {onOpenRecords && (
                  <button
                    type="button"
                    onClick={onOpenRecords}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/35 rounded-md hover:bg-cyan-500/20 cursor-pointer whitespace-nowrap"
                  >
                    View Student Records
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSubTab('import')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-navy-750 border border-navy-600 rounded-md hover:bg-navy-700 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import More
                </button>
              </div>
            </div>

            {filteredImportLogs.length === 0 ? (
              <p className="px-5 py-8 text-xs text-slate-400 text-center">
                {searchQuery.trim()
                  ? 'No batch import logs match your search.'
                  : 'No batch roster uploads recorded yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto archive-scroll">
                <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                  <thead>
                    <tr className="bg-navy-900 border-b border-navy-700 text-slate-400 font-semibold">
                      <th className="px-5 py-2.5">File / Folder</th>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Uploaded By</th>
                      <th className="px-3 py-2.5 text-right">Added</th>
                      <th className="px-3 py-2.5 text-right">Updated</th>
                      <th className="px-3 py-2.5 text-right">Skipped</th>
                      <th className="px-5 py-2.5 text-right">Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-700/60">
                    {filteredImportLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-navy-800/40">
                        <td className="px-5 py-2.5 font-medium text-slate-100">
                          {log.fileName}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-slate-400">
                          {formatTimestamp(log.createdAt)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-300">{log.importedByName}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-300 font-medium">
                          {log.importedCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                          {log.updatedCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-400">
                          {log.skippedCount}
                        </td>
                        <td className="px-5 py-2.5 text-right font-mono tabular-nums text-rose-300">
                          {log.errorCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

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
