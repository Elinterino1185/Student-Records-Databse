import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  History,
  Upload,
  X,
} from 'lucide-react';
import {
  AppPreferences,
  DuplicateMode,
  FIELD_LIMITS,
  IMPORT_TARGET_FIELDS,
  ImportLog,
  MappedImportRow,
  StudentFormInput,
} from '../types';
import {
  autoMapHeaders,
  clampStr,
  downloadImportTemplate,
  formatNamePart,
  formatTimestamp,
  normalizeDateOfBirth,
  normalizeGradeLevel,
  normalizeSchoolYear,
  normalizeSex,
  normalizeStatus,
  sanitizeLrn,
  validateStudentInput,
} from '../utils/studentHelpers';
import { parsePdfStudentRecords } from '../utils/pdfParser';
import {
  inferMetadataFromPath,
  parseCsvOrTsvSmart,
  parseWorkbookSheetSmart,
  readWorkbookSafe,
} from '../utils/fileAutoFill';
import { batchImportStudents } from '../services/recordsService';
import { FilePreviewModal } from './FilePreviewModal';

interface ImportViewProps {
  existingLrns: Set<string>;
  importLogs: ImportLog[];
  preferences: AppPreferences;
  onImportComplete: () => Promise<void>;
  onOpenRecords?: () => void;
}

interface ScannedFile {
  file: File;
  relativePath: string;
}

const SUPPORTED_EXTS = new Set(['pdf', 'csv', 'tsv', 'txt', 'xlsx', 'xls', 'ods']);
const MAX_BATCH_ROWS = 25000;
const MAX_DETECTED_HEADERS = 80;
const MAX_FILES_PER_BATCH = 500;

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function getFileExtension(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? '';
}

function isIgnoredSystemFile(name: string): boolean {
  return (
    name.startsWith('.') ||
    name.startsWith('~$') ||
    name.toLowerCase() === 'thumbs.db' ||
    name.toLowerCase() === 'desktop.ini'
  );
}

function enrichRowsWithMetadata(
  rows: Record<string, string>[],
  meta: { schoolYear?: string; gradeLevel?: string; section?: string }
): Record<string, string>[] {
  if (!meta.schoolYear && !meta.gradeLevel && !meta.section) return rows;

  return rows.map((row) => {
    const next = { ...row };
    const keys = Object.keys(next);

    if (meta.schoolYear) {
      const syKey = keys.find((k) => /school\s*year|\bsy\b/i.test(k));
      if (!syKey) {
        next['School Year'] = meta.schoolYear;
      } else if (!next[syKey]?.trim()) {
        next[syKey] = meta.schoolYear;
      }
    }

    if (meta.gradeLevel) {
      const gradeKey = keys.find((k) => /grade|yr\s*lvl|year\s*level/i.test(k));
      if (!gradeKey) {
        next['Grade Level'] = meta.gradeLevel;
      } else if (!next[gradeKey]?.trim()) {
        next[gradeKey] = meta.gradeLevel;
      }
    }

    if (meta.section) {
      const secKey = keys.find((k) => /section/i.test(k));
      if (!secKey) {
        next['Section'] = meta.section;
      } else if (!next[secKey]?.trim()) {
        next[secKey] = meta.section;
      }
    }

    return next;
  });
}

async function readDirectoryEntriesRecursive(
  entry: FileSystemEntry,
  parentPath = ''
): Promise<ScannedFile[]> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    const rel = parentPath ? `${parentPath}/${file.name}` : file.name;
    return [{ file, relativePath: rel }];
  }

  if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const reader = dirEntry.createReader();
    const collected: FileSystemEntry[] = [];

    // readEntries returns batches (typically up to 100) until empty
    while (true) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
      if (batch.length === 0) break;
      collected.push(...batch);
    }

    const nextParent = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    const flat: ScannedFile[] = [];
    for (const child of collected) {
      if (flat.length >= MAX_FILES_PER_BATCH) break;
      const childFiles = await readDirectoryEntriesRecursive(child, nextParent);
      for (const f of childFiles) {
        if (flat.length >= MAX_FILES_PER_BATCH) break;
        flat.push(f);
      }
    }
    return flat;
  }

  return [];
}

async function extractDroppedItems(dataTransfer: DataTransfer): Promise<{
  files: ScannedFile[];
  hadDirectory: boolean;
}> {
  const items = Array.from(dataTransfer.items || []);
  const entries = items
    .map((item) => item.webkitGetAsEntry?.() ?? null)
    .filter((entry): entry is FileSystemEntry => entry !== null);

  if (entries.length > 0) {
    const hadDirectory = entries.some((e) => e.isDirectory);
    const flat: ScannedFile[] = [];
    for (const entry of entries) {
      if (flat.length >= MAX_FILES_PER_BATCH) break;
      const nested = await readDirectoryEntriesRecursive(entry);
      for (const f of nested) {
        if (flat.length >= MAX_FILES_PER_BATCH) break;
        flat.push(f);
      }
    }
    return { files: flat, hadDirectory };
  }

  const rawFiles = Array.from(dataTransfer.files || []).map((file) => ({
    file,
    relativePath: file.webkitRelativePath || file.name,
  }));
  return { files: rawFiles, hadDirectory: false };
}

export function ImportView({
  existingLrns,
  importLogs,
  preferences,
  onImportComplete,
  onOpenRecords,
}: ImportViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const [dragActive, setDragActive] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [scanStatus, setScanStatus] = useState('');
  const [fileName, setFileName] = useState('');
  const [isPdfUpload, setIsPdfUpload] = useState(false);
  const [isFolderUpload, setIsFolderUpload] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<keyof StudentFormInput, string>>({
    lrn: '',
    lastName: '',
    firstName: '',
    middleName: '',
    nameExtension: '',
    dateOfBirth: '',
    sex: '',
    lastSchoolYear: '',
    gradeLevel: '',
    sectionAttended: '',
    status: '',
    remarks: '',
  });

  const [defaultSchoolYear, setDefaultSchoolYear] = useState(preferences.defaultSchoolYear);
  const [defaultGradeLevel, setDefaultGradeLevel] = useState(preferences.defaultGradeLevel);
  const [defaultSection, setDefaultSection] = useState('');
  const [duplicateMode, setDuplicateMode] = useState<DuplicateMode>(
    preferences.defaultDuplicateMode
  );
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [resultSummary, setResultSummary] = useState<{
    importedCount: number;
    updatedCount: number;
    skippedCount: number;
    errorCount: number;
  } | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  const applyParsedRows = (rows: Record<string, unknown>[], labelName: string) => {
    const capped = rows.length > MAX_BATCH_ROWS ? rows.slice(0, MAX_BATCH_ROWS) : rows;
    const cleaned: Record<string, string>[] = [];
    const headerSet = new Set<string>();

    for (const r of capped) {
      if (!r || typeof r !== 'object') continue;
      const out: Record<string, string> = {};
      let hasValue = false;
      for (const [k, v] of Object.entries(r)) {
        const cleanKey = k.trim();
        if (!cleanKey) continue;
        const strVal = v === null || v === undefined ? '' : String(v).trim();
        out[cleanKey] = strVal;
        if (strVal !== '') hasValue = true;
        if (headerSet.size < MAX_DETECTED_HEADERS) {
          headerSet.add(cleanKey);
        }
      }
      if (hasValue) cleaned.push(out);
    }

    if (cleaned.length === 0) {
      setParseError(
        `No student rows were detected in ${labelName}. Make sure the file contains a header row or DepEd LRN records.`
      );
      return;
    }

    const detectedHeaders = Array.from(headerSet);

    setHeaders(detectedHeaders);
    setRawRows(cleaned);
    setMapping(autoMapHeaders(detectedHeaders));
    setParseError(null);
    setResultSummary(null);
  };

  const loadExcelSheet = (
    wb: XLSX.WorkBook,
    sheetName: string,
    pathHints?: { schoolYear?: string; gradeLevel?: string },
    currentFileName?: string
  ) => {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) return;
    const parsed = parseWorkbookSheetSmart(sheet, pathHints, currentFileName);
    setSelectedSheet(sheetName);
    if (parsed.metadata.schoolYear) setDefaultSchoolYear(parsed.metadata.schoolYear);
    if (parsed.metadata.gradeLevel) setDefaultGradeLevel(parsed.metadata.gradeLevel);
    if (parsed.metadata.section) setDefaultSection(parsed.metadata.section);
    applyParsedRows(parsed.rows, sheetName);
  };

  const processScannedFiles = async (
    scannedInput: ScannedFile[],
    fromFolder: boolean
  ) => {
    if (scannedInput.length === 0) return;

    setParseError(null);
    setPdfNotice(null);
    setResultSummary(null);
    setScanStatus('');

    const visibleFiles = scannedInput.filter(
      ({ file }) => !isIgnoredSystemFile(file.name)
    );
    const supportedFiles = visibleFiles.filter(({ file }) =>
      SUPPORTED_EXTS.has(getFileExtension(file.name))
    );
    const ignoredCount = visibleFiles.length - supportedFiles.length;

    if (supportedFiles.length === 0) {
      setParseError(
        fromFolder
          ? 'No supported files (.pdf, .xlsx, .xls, .csv, .tsv) were found inside the selected folder.'
          : 'Unsupported file format. Please upload .pdf, .xlsx, .xls, .csv, or .tsv files.'
      );
      return;
    }

    // Single file upload (when not triggered via folder picker)
    if (supportedFiles.length === 1 && !fromFolder) {
      const { file, relativePath } = supportedFiles[0];
      const ext = getFileExtension(file.name);
      const pathHints = inferMetadataFromPath(relativePath);
      setIsFolderUpload(false);
      setFileName(file.name);

      if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
        setIsPdfUpload(false);
        setParsing(true);
        try {
          const parsed = await parseCsvOrTsvSmart(file, pathHints);
          setWorkbook(null);
          setSheetNames([]);
          setSelectedSheet('');
          if (parsed.metadata.schoolYear) setDefaultSchoolYear(parsed.metadata.schoolYear);
          if (parsed.metadata.gradeLevel) setDefaultGradeLevel(parsed.metadata.gradeLevel);
          if (parsed.metadata.section) setDefaultSection(parsed.metadata.section);
          applyParsedRows(parsed.rows, file.name);
        } catch (err) {
          setParseError(
            err instanceof Error ? err.message : 'Unable to parse CSV/TSV file.'
          );
        } finally {
          setParsing(false);
        }
        return;
      }

      if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
        setIsPdfUpload(false);
        setParsing(true);
        try {
          const buffer = await file.arrayBuffer();
          const wb = readWorkbookSafe(buffer);
          if (wb.SheetNames.length === 0) {
            setParseError('The uploaded workbook contains no sheets.');
            return;
          }
          setWorkbook(wb);
          setSheetNames(wb.SheetNames);
          loadExcelSheet(wb, wb.SheetNames[0], pathHints, file.name);
        } catch (err) {
          setParseError(err instanceof Error ? err.message : 'Unable to read Excel file.');
        } finally {
          setParsing(false);
        }
        return;
      }

      if (ext === 'pdf') {
        setIsPdfUpload(true);
        setWorkbook(null);
        setSheetNames([]);
        setSelectedSheet('');
        setParsing(true);
        try {
          const parsed = await parsePdfStudentRecords(file);
          if (parsed.rawTextLength === 0) {
            setParseError(
              `"${file.name}" appears to be a scanned image PDF with no selectable text. Please export a digital PDF, CSV, or Excel file from LIS/Excel.`
            );
            return;
          }
          const resolvedSY = parsed.metadata.schoolYear || pathHints.schoolYear;
          const resolvedGrade = parsed.metadata.gradeLevel || pathHints.gradeLevel;
          if (resolvedSY) setDefaultSchoolYear(resolvedSY);
          if (resolvedGrade) setDefaultGradeLevel(resolvedGrade);
          if (parsed.metadata.section) setDefaultSection(parsed.metadata.section);

          if (parsed.rows.length === 0) {
            setParseError(
              `Read ${parsed.metadata.pageCount} page(s) of "${file.name}", but no structured student rows or 12-digit LRNs were recognized.`
            );
            return;
          }
          const detectedBits = [
            resolvedSY && `SY ${resolvedSY}`,
            resolvedGrade,
            parsed.metadata.section && `Section ${parsed.metadata.section}`,
          ].filter(Boolean);
          setPdfNotice(
            `Extracted ${parsed.rows.length} rows across ${parsed.metadata.pageCount} PDF page(s)${
              detectedBits.length ? ` · Detected: ${detectedBits.join(' · ')}` : ''
            }. Verify column mapping below before importing.`
          );
          applyParsedRows(parsed.rows, file.name);
        } catch (err) {
          setParseError(err instanceof Error ? err.message : 'Unable to parse PDF file.');
        } finally {
          setParsing(false);
        }
        return;
      }
    }

    // Folder or multi-file batch upload
    setParsing(true);
    setWorkbook(null);
    setSheetNames([]);
    setSelectedSheet('');
    setIsFolderUpload(fromFolder);

    const rootFolderName =
      fromFolder && supportedFiles[0]?.relativePath.includes('/')
        ? supportedFiles[0].relativePath.split('/')[0]
        : '';

    const combinedRows: Record<string, string>[] = [];
    let pdfCount = 0;
    let sheetCount = 0;
    let totalPages = 0;
    const errors: string[] = [];

    const filesToProcess =
      supportedFiles.length > MAX_FILES_PER_BATCH
        ? supportedFiles.slice(0, MAX_FILES_PER_BATCH)
        : supportedFiles;
    let truncatedByRowCap = false;

    const appendRowsSafely = (rows: Record<string, string>[]) => {
      for (const row of rows) {
        if (combinedRows.length >= MAX_BATCH_ROWS) {
          truncatedByRowCap = true;
          return;
        }
        combinedRows.push(row);
      }
    };

    try {
      for (let i = 0; i < filesToProcess.length; i++) {
        if (combinedRows.length >= MAX_BATCH_ROWS) {
          truncatedByRowCap = true;
          break;
        }
        const { file, relativePath } = filesToProcess[i];
        const ext = getFileExtension(file.name);
        const pathHints = inferMetadataFromPath(relativePath);
        setScanStatus(
          `Reading file ${i + 1} of ${filesToProcess.length}: ${file.name}`
        );
        await yieldToUi();

        try {
          if (ext === 'pdf') {
            pdfCount++;
            const parsed = await parsePdfStudentRecords(file);
            totalPages += parsed.metadata.pageCount;
            if (parsed.rawTextLength === 0) {
              errors.push(`${file.name} (scanned PDF)`);
            } else if (parsed.rows.length === 0) {
              errors.push(`${file.name} (no rows found)`);
            } else {
              const enriched = enrichRowsWithMetadata(parsed.rows, {
                schoolYear: parsed.metadata.schoolYear || pathHints.schoolYear,
                gradeLevel: parsed.metadata.gradeLevel || pathHints.gradeLevel,
                section: parsed.metadata.section,
              });
              appendRowsSafely(enriched);
            }
          } else if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
            sheetCount++;
            const parsed = await parseCsvOrTsvSmart(file, pathHints);
            appendRowsSafely(parsed.rows);
          } else if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
            sheetCount++;
            const buffer = await file.arrayBuffer();
            const wb = readWorkbookSafe(buffer);
            for (const sName of wb.SheetNames) {
              if (combinedRows.length >= MAX_BATCH_ROWS) {
                truncatedByRowCap = true;
                break;
              }
              const sheet = wb.Sheets[sName];
              if (!sheet) continue;
              const parsed = parseWorkbookSheetSmart(sheet, pathHints, file.name);
              appendRowsSafely(parsed.rows);
            }
          }
        } catch {
          errors.push(`${file.name} (unreadable)`);
        }
      }

      setIsPdfUpload(pdfCount > 0 && sheetCount === 0);
      const batchLabel = rootFolderName
        ? `Folder: ${rootFolderName} (${filesToProcess.length} file${filesToProcess.length === 1 ? '' : 's'})`
        : `${filesToProcess.length} files (${filesToProcess[0].file.name}${
            filesToProcess.length > 1 ? ` + ${filesToProcess.length - 1} more` : ''
          })`;
      setFileName(clampStr(batchLabel, FIELD_LIMITS.fileNameMax));

      if (combinedRows.length === 0) {
        setParseError(
          `Could not extract any student rows from ${filesToProcess.length} supported file(s).${
            errors.length ? ` Issues: ${errors.slice(0, 5).join(', ')}` : ''
          }`
        );
        return;
      }

      const sourceParts = [
        pdfCount > 0 && `${pdfCount} PDF${pdfCount === 1 ? '' : 's'} (${totalPages} pg)`,
        sheetCount > 0 && `${sheetCount} spreadsheet${sheetCount === 1 ? '' : 's'}`,
      ].filter(Boolean);

      const skippedNotes = [
        ignoredCount > 0 && `${ignoredCount} unsupported file(s) ignored`,
        supportedFiles.length > MAX_FILES_PER_BATCH &&
          `capped at first ${MAX_FILES_PER_BATCH} files`,
        truncatedByRowCap && `capped at ${MAX_BATCH_ROWS.toLocaleString()} rows`,
        errors.length > 0 &&
          `${errors.length} unreadable/empty (${errors.slice(0, 3).join(', ')}${
            errors.length > 3 ? '...' : ''
          })`,
      ].filter(Boolean);

      setPdfNotice(
        `${fromFolder ? 'Folder scan' : 'Batch scan'}: extracted ${combinedRows.length.toLocaleString()} rows from ${sourceParts.join(' and ')}.${
          skippedNotes.length ? ` ${skippedNotes.join(' · ')}.` : ''
        }`
      );

      applyParsedRows(combinedRows, batchLabel);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to parse selected files.');
    } finally {
      setParsing(false);
      setScanStatus('');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const scanned = Array.from(e.target.files).map((file) => ({
        file,
        relativePath: file.webkitRelativePath || file.name,
      }));
      void processScannedFiles(scanned, false);
    }
    e.target.value = '';
  };

  const handleFolderChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const scanned = Array.from(e.target.files).map((file) => ({
        file,
        relativePath: file.webkitRelativePath || file.name,
      }));
      void processScannedFiles(scanned, true);
    }
    e.target.value = '';
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    try {
      const { files, hadDirectory } = await extractDroppedItems(e.dataTransfer);
      if (files.length > 0) {
        await processScannedFiles(files, hadDirectory);
      }
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Unable to read the dropped files or folder.'
      );
    }
  };

  const mappedRows = useMemo<MappedImportRow[]>(() => {
    const seen = new Set<string>();
    return rawRows.map((raw, idx) => {
      const get = (key: keyof StudentFormInput) => {
        const col = mapping[key];
        if (!col || !Object.prototype.hasOwnProperty.call(raw, col)) return '';
        return String(raw[col] ?? '').trim();
      };

      const lrn = sanitizeLrn(get('lrn'));
      const data: StudentFormInput = {
        lrn,
        lastName: formatNamePart(get('lastName')),
        firstName: formatNamePart(get('firstName')),
        middleName: formatNamePart(get('middleName')),
        nameExtension: formatNamePart(get('nameExtension')),
        dateOfBirth: normalizeDateOfBirth(get('dateOfBirth')),
        sex: normalizeSex(get('sex')),
        lastSchoolYear: normalizeSchoolYear(get('lastSchoolYear')) || defaultSchoolYear,
        gradeLevel: normalizeGradeLevel(get('gradeLevel')) || defaultGradeLevel,
        sectionAttended: formatNamePart(get('sectionAttended')) || formatNamePart(defaultSection),
        status: mapping.status ? normalizeStatus(get('status')) : 'Completed',
        remarks: get('remarks'),
      };

      const validation = validateStudentInput(data);
      const errors = Object.values(validation.errors);
      const isDuplicateInFile = Boolean(lrn && seen.has(lrn));
      if (lrn) seen.add(lrn);
      const isDuplicateInDb = Boolean(lrn && existingLrns.has(lrn));

      return {
        rowIndex: idx + 2,
        raw,
        data,
        errors,
        isDuplicateInDb,
        isDuplicateInFile,
      };
    });
  }, [rawRows, mapping, existingLrns, defaultSchoolYear, defaultGradeLevel, defaultSection]);

  const stats = useMemo(() => {
    const valid = mappedRows.filter((r) => r.errors.length === 0 && !r.isDuplicateInFile);
    const invalid = mappedRows.filter((r) => r.errors.length > 0);
    const dupDb = valid.filter((r) => r.isDuplicateInDb);
    const dupFile = mappedRows.filter((r) => r.isDuplicateInFile);
    const readyCount = duplicateMode === 'skip' ? valid.length - dupDb.length : valid.length;
    return {
      total: mappedRows.length,
      validCount: valid.length,
      invalidCount: invalid.length,
      dupDbCount: dupDb.length,
      dupFileCount: dupFile.length,
      readyCount,
    };
  }, [mappedRows, duplicateMode]);

  const requiredMapped =
    Boolean(mapping.lrn) &&
    Boolean(mapping.lastName) &&
    Boolean(mapping.firstName) &&
    (Boolean(mapping.sectionAttended) || Boolean(defaultSection.trim()));

  const handleStartImport = async () => {
    const toImport = mappedRows
      .filter((r) => r.errors.length === 0 && !r.isDuplicateInFile)
      .map((r) => r.data);

    if (toImport.length === 0) return;

    setImporting(true);
    setParseError(null);
    setProgress({ done: 0, total: toImport.length });
    try {
      const res = await batchImportStudents(
        toImport,
        existingLrns,
        duplicateMode,
        fileName,
        stats.invalidCount,
        (done, total) => setProgress({ done, total })
      );
      setResultSummary({
        ...res,
        errorCount: stats.invalidCount,
      });
      await onImportComplete();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Batch import failed.');
    } finally {
      setImporting(false);
      setProgress(null);
    }
  };

  const clearUpload = () => {
    setFileName('');
    setIsPdfUpload(false);
    setIsFolderUpload(false);
    setPdfNotice(null);
    setScanStatus('');
    setWorkbook(null);
    setSheetNames([]);
    setSelectedSheet('');
    setHeaders([]);
    setRawRows([]);
    setDefaultSection('');
    setParseError(null);
    setResultSummary(null);
  };

  const folderInputProps = {
    webkitdirectory: '',
    directory: '',
    mozdirectory: '',
  } as Record<string, string>;

  return (
    <div className="space-y-6">
      {/* Header & Template Card */}
      <div className="bg-[#162434] border border-[#25374a] rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Batch Upload Student Records
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Upload single files, entire folders, or drag-and-drop archives of PDFs, CSV, TSV, and Excel (.xlsx / .xls) files.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadImportTemplate}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-300 bg-[#162434] border border-[#2f455c] rounded-md hover:bg-[#111d2a] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Download Template
          </button>
        </div>

        {/* Upload Zone */}
        {!rawRows.length ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => !parsing && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-lg px-6 py-10 text-center cursor-pointer transition-colors ${
              dragActive
                ? 'border-school-900 bg-cyan-500/10'
                : 'border-[#2f455c] bg-[#111d2a]/80 hover:border-school-700 hover:bg-[#111d2a]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.csv,.tsv,.txt,.xlsx,.xls,.ods"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              onChange={handleFolderChange}
              className="hidden"
              {...folderInputProps}
            />

            <Upload className={`w-8 h-8 text-cyan-300 mx-auto mb-3 ${parsing ? 'animate-bounce' : ''}`} />
            <p className="text-sm font-semibold text-slate-100">
              {parsing
                ? scanStatus || 'Extracting student records from uploaded file(s)...'
                : 'Drop files or a school archive folder here'}
            </p>
            <p className="text-xs text-slate-400 mt-1.5 max-w-xl mx-auto">
              Supports .pdf, .xlsx, .xls, .csv, and .tsv across nested subfolders · Automatically extracts DepEd metadata from PDF headers and folder names
            </p>

            {!parsing && (
              <div
                className="mt-5 flex flex-wrap items-center justify-center gap-3"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Select Files
                </button>
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-cyan-300 bg-[#162434] border border-cyan-500/45 rounded-md hover:bg-cyan-500/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Select Folder
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-cyan-500/10 border border-school-100 rounded-md">
            <div className="flex items-center gap-3 min-w-0">
              {isFolderUpload ? (
                <FolderOpen className="w-5 h-5 text-cyan-300 shrink-0" />
              ) : isPdfUpload ? (
                <FileText className="w-5 h-5 text-cyan-300 shrink-0" />
              ) : (
                <FileSpreadsheet className="w-5 h-5 text-cyan-300 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-100 truncate">{fileName}</p>
                <p className="text-xs text-slate-400 tabular-nums">
                  {rawRows.length.toLocaleString()} rows detected · {headers.length} columns
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {workbook && sheetNames.length > 1 && (
                <select
                  aria-label="Select worksheet"
                  value={selectedSheet}
                  onChange={(e) => loadExcelSheet(workbook, e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-[#162434] border border-[#2f455c] rounded-md"
                >
                  {sheetNames.map((name) => (
                    <option key={name} value={name}>
                      Sheet: {name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={clearUpload}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-[#162434] border border-[#2f455c] rounded-md hover:bg-[#111d2a] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Change Source
              </button>
            </div>
          </div>
        )}

        {pdfNotice && (
          <div className="mt-4 p-3.5 rounded-md bg-cyan-500/10 border border-cyan-500/35 flex items-start gap-2.5 text-xs text-white">
            <FileText className="w-4 h-4 shrink-0 mt-0.5 text-cyan-300" />
            <span>{pdfNotice}</span>
          </div>
        )}

        {parseError && (
          <div className="mt-4 p-3.5 rounded-md bg-rose-950/60 border border-rose-500/40 flex items-start gap-2.5 text-sm text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}

        {resultSummary && (
          <div className="mt-4 p-4 rounded-md bg-emerald-950/40 border border-emerald-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-emerald-200">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-400" />
              <div>
                <p className="font-semibold">Batch import finished successfully</p>
                <p className="text-xs text-emerald-300 mt-1 tabular-nums">
                  {resultSummary.importedCount} added · {resultSummary.updatedCount} updated · {resultSummary.skippedCount} skipped · {resultSummary.errorCount} invalid rows ignored
                </p>
              </div>
            </div>
            {onOpenRecords && (
              <button
                type="button"
                onClick={onOpenRecords}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-md cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                View Student Records
              </button>
            )}
          </div>
        )}
      </div>

      {/* Column Mapping & Preview */}
      {rawRows.length > 0 && (
        <>
          <div className="bg-[#162434] border border-[#25374a] rounded-xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-100">
                  1. Verify Column Mapping &amp; Fallbacks
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Match each Tinawagan NHS record field to the detected column. Fallback values apply when a file omits a column per row.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="text-slate-400">Default SY:</label>
                <input
                  type="text"
                  value={defaultSchoolYear}
                  onChange={(e) => setDefaultSchoolYear(e.target.value)}
                  className="w-24 px-2 py-1 border border-[#2f455c] rounded font-mono tabular-nums"
                  placeholder="2024-2025"
                />
                <label className="text-slate-400 ml-1">Default Grade:</label>
                <input
                  type="text"
                  value={defaultGradeLevel}
                  onChange={(e) => setDefaultGradeLevel(e.target.value)}
                  className="w-24 px-2 py-1 border border-[#2f455c] rounded"
                  placeholder="Grade 10"
                />
                <label className="text-slate-400 ml-1">Default Section:</label>
                <input
                  type="text"
                  value={defaultSection}
                  onChange={(e) => setDefaultSection(e.target.value)}
                  className="w-28 px-2 py-1 border border-[#2f455c] rounded"
                  placeholder="e.g. Rizal"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {IMPORT_TARGET_FIELDS.map((field) => {
                const isSatisfied =
                  Boolean(mapping[field.key]) ||
                  (field.key === 'sectionAttended' && Boolean(defaultSection.trim())) ||
                  (field.key === 'lastSchoolYear' && Boolean(defaultSchoolYear.trim())) ||
                  (field.key === 'gradeLevel' && Boolean(defaultGradeLevel.trim()));

                return (
                  <div key={field.key}>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {field.label} {field.required && <span className="text-red-600">*</span>}
                    </label>
                    <select
                      value={mapping[field.key]}
                      onChange={(e) =>
                        setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className={`w-full px-2.5 py-2 text-xs bg-[#162434] border rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 ${
                        field.required && !isSatisfied
                          ? 'border-amber-500/60 bg-amber-950/40'
                          : 'border-[#2f455c]'
                      }`}
                    >
                      <option value="">
                        {field.key === 'sectionAttended' && defaultSection.trim()
                          ? `— Use Default (${defaultSection.trim()}) —`
                          : '— Not mapped —'}
                      </option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-[#162434] border border-[#25374a] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-[#25374a] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="font-display text-base font-semibold text-slate-100">
                    2. Review &amp; Commit Import
                  </h3>
                  <button
                    type="button"
                    onClick={() => setPreviewModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/35 rounded-md hover:bg-cyan-500/15 transition-colors cursor-pointer"
                    title="View uploaded raw file contents and columns"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View File ({fileName || 'Uploaded Source'})
                  </button>
                </div>
                <p className="text-xs text-slate-400 mt-1 tabular-nums">
                  {stats.total.toLocaleString()} total rows · {stats.readyCount.toLocaleString()} ready to save · {stats.dupDbCount.toLocaleString()} already in database · {stats.invalidCount.toLocaleString()} need attention
                  {stats.dupFileCount > 0 && ` · ${stats.dupFileCount} duplicate rows inside upload`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 p-1 bg-[#0e1722] rounded-md border border-[#25374a] text-xs">
                  <button
                    type="button"
                    onClick={() => setDuplicateMode('skip')}
                    className={`px-2.5 py-1.5 font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      duplicateMode === 'skip'
                        ? 'bg-[#162434] text-slate-100 shadow-sm'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Skip existing LRNs
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuplicateMode('overwrite')}
                    className={`px-2.5 py-1.5 font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      duplicateMode === 'overwrite'
                        ? 'bg-[#162434] text-slate-100 shadow-sm'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Update existing LRNs
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleStartImport}
                  disabled={importing || !requiredMapped || stats.readyCount === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  {importing
                    ? `Importing ${progress ? `${progress.done}/${progress.total}` : '...'}`
                    : `Import ${stats.readyCount.toLocaleString()} Records`}
                </button>
              </div>
            </div>

            {progress && (
              <div className="px-5 py-2.5 bg-cyan-500/10 border-b border-school-100">
                <div className="h-2 w-full bg-cyan-500/15 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0e7c8f] transition-all duration-150"
                    style={{
                      width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="overflow-x-auto archive-scroll">
              <table className="w-full text-left border-collapse min-w-[960px]">
                <thead>
                  <tr className="bg-[#111d2a] border-b border-[#25374a] text-xs font-semibold text-slate-400">
                    <th className="px-3 py-2.5 w-14">Row</th>
                    <th className="px-3 py-2.5">LRN</th>
                    <th className="px-3 py-2.5">Last Name</th>
                    <th className="px-3 py-2.5">First Name</th>
                    <th className="px-3 py-2.5">Middle</th>
                    <th className="px-3 py-2.5">Ext.</th>
                    <th className="px-3 py-2.5">DOB</th>
                    <th className="px-3 py-2.5">Sex</th>
                    <th className="px-3 py-2.5">Last SY</th>
                    <th className="px-3 py-2.5">Grade</th>
                    <th className="px-3 py-2.5">Section</th>
                    <th className="px-3 py-2.5">Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1f3144] text-xs">
                  {mappedRows.slice(0, 50).map((row) => (
                    <tr
                      key={row.rowIndex}
                      className={
                        row.errors.length > 0
                          ? 'bg-rose-950/60'
                          : row.isDuplicateInDb || row.isDuplicateInFile
                          ? 'bg-amber-950/40'
                          : ''
                      }
                    >
                      <td className="px-3 py-2 text-slate-400 font-mono tabular-nums">{row.rowIndex}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-200">{row.data.lrn || '—'}</td>
                      <td className="px-3 py-2 font-medium text-slate-100">{row.data.lastName || '—'}</td>
                      <td className="px-3 py-2 text-slate-200">{row.data.firstName || '—'}</td>
                      <td className="px-3 py-2 text-slate-400">{row.data.middleName || '—'}</td>
                      <td className="px-3 py-2 text-slate-400">{row.data.nameExtension || '—'}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-300">{row.data.dateOfBirth || '—'}</td>
                      <td className="px-3 py-2 text-slate-300">{row.data.sex}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-300">{row.data.lastSchoolYear}</td>
                      <td className="px-3 py-2 text-slate-300">{row.data.gradeLevel}</td>
                      <td className="px-3 py-2 text-slate-300">{row.data.sectionAttended || '—'}</td>
                      <td className="px-3 py-2">
                        {row.errors.length > 0 ? (
                          <span className="text-rose-300 font-medium">{row.errors[0]}</span>
                        ) : row.isDuplicateInFile ? (
                          <span className="text-amber-300 font-medium">Duplicate in upload</span>
                        ) : row.isDuplicateInDb ? (
                          <span className="text-amber-300 font-medium">
                            {duplicateMode === 'skip' ? 'Will skip' : 'Will update'}
                          </span>
                        ) : (
                          <span className="text-cyan-300 font-medium">Ready</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {mappedRows.length > 50 && (
              <div className="px-4 py-2.5 bg-[#111d2a] border-t border-[#25374a] text-xs text-slate-400">
                Showing first 50 of {mappedRows.length.toLocaleString()} rows in preview. All valid rows will be imported.
              </div>
            )}
          </div>
        </>
      )}

      {/* Import History */}
      <div className="bg-[#162434] border border-[#25374a] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#25374a] flex items-center gap-2">
          <History className="w-4 h-4 text-slate-400" />
          <h3 className="font-display text-base font-semibold text-slate-100">
            Recent Import History
          </h3>
        </div>
        {importLogs.length === 0 ? (
          <p className="px-5 py-8 text-sm text-slate-400 text-center">
            No batch uploads recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#111d2a] border-b border-[#25374a] text-slate-400 font-semibold">
                  <th className="px-5 py-2.5">File / Folder</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Uploaded By</th>
                  <th className="px-3 py-2.5 text-right">Added</th>
                  <th className="px-3 py-2.5 text-right">Updated</th>
                  <th className="px-3 py-2.5 text-right">Skipped</th>
                  <th className="px-5 py-2.5 text-right">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1f3144]">
                {importLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-5 py-2.5 font-medium text-slate-100">{log.fileName}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-400">{formatTimestamp(log.createdAt)}</td>
                    <td className="px-3 py-2.5 text-slate-300">{log.importedByName}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-cyan-300 font-medium">{log.importedCount}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">{log.updatedCount}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-400">{log.skippedCount}</td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums text-rose-300">{log.errorCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Raw File Preview Modal */}
      <FilePreviewModal
        open={previewModalOpen}
        fileName={fileName}
        headers={headers}
        rawRows={rawRows}
        onClose={() => setPreviewModalOpen(false)}
      />
    </div>
  );
}
