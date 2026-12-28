import { ChangeEvent, DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  ShieldCheck,
  Trash2,
  Upload,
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
  fetchStudentDocuments,
} from '../services/recordsService';
import {
  computeNextVersion,
  computeSha256Hex,
  deleteLocalDocumentBlob,
  formatBytes,
  formatShortTimestamp,
  getLocalDocumentBlob,
  guessDocumentCategory,
  saveLocalDocumentBlob,
} from '../utils/documentStore';
import { formatFullName } from '../utils/studentHelpers';
import { ImportView } from './ImportView';

interface DocumentsViewProps {
  students: StudentRecord[];
  selectedStudent: StudentRecord | null;
  existingLrns: Set<string>;
  importLogs: ImportLog[];
  preferences: AppPreferences;
  initialSubTab?: 'vault' | 'import';
  onSelectStudent: (student: StudentRecord) => void;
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
  onSelectStudent,
  onImportComplete,
  onNotify,
  onAuditChanged,
}: DocumentsViewProps) {
  const [subTab, setSubTab] = useState<'vault' | 'import'>(initialSubTab);
  const [docs, setDocs] = useState<SupportingDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [category, setCategory] = useState<DocumentCategory>('Form 137');
  const [notes, setNotes] = useState('');
  const [previewDoc, setPreviewDoc] = useState<{ doc: SupportingDocument; url: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activeStudent = selectedStudent || students[0] || null;

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const loadDocs = useCallback(async () => {
    if (!activeStudent) return;
    setLoading(true);
    try {
      const list = await fetchStudentDocuments(activeStudent.id);
      setDocs(list);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to fetch documents.');
    } finally {
      setLoading(false);
    }
  }, [activeStudent, onNotify]);

  useEffect(() => {
    if (subTab === 'vault') loadDocs();
  }, [subTab, loadDocs]);

  const processUploadFiles = async (fileList: FileList | File[]) => {
    if (!activeStudent) {
      onNotify('error', 'Select a learner record first.');
      return;
    }
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploading(true);
    let currentDocs = [...docs];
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
        await loadDocs();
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
    if (e.target.files) processUploadFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files) processUploadFiles(e.dataTransfer.files);
  };

  const handlePreview = async (docMeta: SupportingDocument) => {
    if (!activeStudent) return;
    try {
      const blob = await getLocalDocumentBlob(activeStudent.id, docMeta.id);
      if (!blob) {
        onNotify('info', 'Metadata verified in Firestore; file bytes are cached only on the uploading device.');
        return;
      }
      const url = URL.createObjectURL(blob);
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
      setPreviewDoc({ doc: docMeta, url });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to preview document.');
    }
  };

  const handleDownload = async (docMeta: SupportingDocument) => {
    if (!activeStudent) return;
    try {
      const blob = await getLocalDocumentBlob(activeStudent.id, docMeta.id);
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

  const handleDelete = async (docMeta: SupportingDocument) => {
    if (!activeStudent) return;
    try {
      await deleteSupportingDocument(activeStudent.id, formatFullName(activeStudent), docMeta.id, docMeta.fileName);
      await deleteLocalDocumentBlob(activeStudent.id, docMeta.id);
      setDocs((prev) => prev.filter((d) => d.id !== docMeta.id));
      onNotify('success', `Removed ${docMeta.fileName}.`);
      onAuditChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation tabs */}
      <div className="workspace-card rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-white">Documents &amp; Uploads</h1>
          <p className="text-xs text-slate-400 mt-1">
            Upload SHA-256 verified student credentials or batch-import DepEd roster files.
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
            Supporting Documents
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
        />
      ) : students.length === 0 ? (
        <div className="workspace-card rounded-xl p-12 text-center">
          <FolderArchive className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <p className="text-sm font-semibold text-white">No student records yet</p>
          <p className="text-xs text-slate-400 mt-1 mb-4">
            Switch to Batch Roster Import to populate the archive first.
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Upload Dropzone Card */}
          <div className="lg:col-span-5 workspace-card rounded-xl p-5 space-y-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Target Learner Record
              </label>
              <select
                value={activeStudent?.id || ''}
                onChange={(e) => {
                  const s = students.find((x) => x.id === e.target.value);
                  if (s) onSelectStudent(s);
                }}
                className="w-full px-3 py-2 text-xs bg-navy-900 border border-navy-600 rounded-md text-white"
              >
                {students.slice(0, 150).map((s) => (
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
              className={`rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-emerald-400 bg-emerald-500/10'
                  : 'border-navy-500 bg-navy-900/70 hover:border-emerald-400/70'
              }`}
            >
              <Upload className="w-8 h-8 text-emerald-400 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-white truncate max-w-full">
                {uploading ? uploadStatus || 'Hashing & Uploading…' : 'Drop files here or click to browse'}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                PDF, images, Word, or Excel · up to 50 MB per file
              </p>
              <div className="mt-4 pt-3 border-t border-navy-700/70 text-[11px] text-emerald-300/90 space-y-1">
                <p className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Automatic SHA-256 checksum
                </p>
                <p>Automatic version numbering (v1.0 → v1.1…)</p>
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
              Verified checksums and version records sync across all devices in Firestore. Original file bytes stay cached locally in this browser&apos;s IndexedDB storage.
            </p>
          </div>

          {/* Uploaded Documents List */}
          <div className="lg:col-span-7 workspace-card rounded-xl p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">
                  {activeStudent ? `${formatFullName(activeStudent)} — Document Vault` : 'Document Vault'}
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                  {docs.length} file{docs.length === 1 ? '' : 's'} attached
                </p>
              </div>
            </div>

            {loading ? (
              <p className="text-xs text-slate-400 py-10 text-center">Loading documents…</p>
            ) : docs.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
                <FileText className="w-9 h-9 text-slate-600 mb-2" />
                <p className="text-sm text-slate-300 font-medium">No documents attached yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Upload Birth Certificate, Form 137, or Transfer Credentials on the left.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 overflow-y-auto archive-scroll">
                {docs.map((docMeta) => (
                  <div
                    key={docMeta.id}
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
                        </p>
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
                        onClick={() => handlePreview(docMeta)}
                        className="p-2 text-slate-400 hover:text-cyan-300 rounded-md hover:bg-navy-800 cursor-pointer"
                        title="Preview"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(docMeta)}
                        className="p-2 text-slate-400 hover:text-emerald-300 rounded-md hover:bg-navy-800 cursor-pointer"
                        title="Download"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(docMeta)}
                        className="p-2 text-slate-400 hover:text-rose-400 rounded-md hover:bg-navy-800 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75" role="dialog" aria-modal="true">
          <div className="workspace-card rounded-xl w-full max-w-4xl h-[82vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-navy-700 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{previewDoc.doc.fileName}</p>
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
                <img src={previewDoc.url} alt={previewDoc.doc.fileName} className="max-w-full max-h-full object-contain rounded" />
              ) : (
                <iframe src={previewDoc.url} title={previewDoc.doc.fileName} className="w-full h-full bg-white rounded" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
