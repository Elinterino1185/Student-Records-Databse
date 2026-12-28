import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Upload,
  X,
} from 'lucide-react';
import {
  DuplicateMode,
  IMPORT_TARGET_FIELDS,
  ImportLog,
  MappedImportRow,
  StudentFormInput,
} from '../types';
import {
  autoMapHeaders,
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
import { batchImportStudents } from '../services/recordsService';

interface ImportViewProps {
  existingLrns: Set<string>;
  importLogs: ImportLog[];
  preferences: import('../types').AppPreferences;
  onImportComplete: () => Promise<void>;
}

export function ImportView({ existingLrns, importLogs, preferences, onImportComplete }: ImportViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState('');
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
  const [duplicateMode, setDuplicateMode] = useState<DuplicateMode>(preferences.defaultDuplicateMode);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [resultSummary, setResultSummary] = useState<{
    importedCount: number;
    updatedCount: number;
    skippedCount: number;
    errorCount: number;
  } | null>(null);

  const applyParsedRows = (rows: Record<string, unknown>[], labelName: string) => {
    const cleaned = rows
      .map((r) => {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(r)) {
          const cleanKey = k.trim();
          if (!cleanKey) continue;
          out[cleanKey] = v === null || v === undefined ? '' : String(v).trim();
        }
        return out;
      })
      .filter((r) => Object.values(r).some((val) => val !== ''));

    if (cleaned.length === 0) {
      setParseError(`No data rows were found in ${labelName}. Check that row 1 contains column headers.`);
      return;
    }

    const detectedHeaders = Array.from(
      new Set(cleaned.flatMap((r) => Object.keys(r)))
    );

    setHeaders(detectedHeaders);
    setRawRows(cleaned);
    setMapping(autoMapHeaders(detectedHeaders));
    setParseError(null);
    setResultSummary(null);
  };

  const loadExcelSheet = (wb: XLSX.WorkBook, sheetName: string) => {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) return;
    const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: true,
    });
    setSelectedSheet(sheetName);
    applyParsedRows(jsonRows, sheetName);
  };

  const processFile = async (file: File) => {
    setParseError(null);
    setResultSummary(null);
    setFileName(file.name);

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    try {
      if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
        Papa.parse<Record<string, unknown>>(file, {
          header: true,
          skipEmptyLines: true,
          complete: (parsed) => {
            setWorkbook(null);
            setSheetNames([]);
            setSelectedSheet('');
            applyParsedRows(parsed.data, file.name);
          },
          error: (err) => {
            setParseError(`Could not parse file: ${err.message}`);
          },
        });
      } else if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
        if (wb.SheetNames.length === 0) {
          setParseError('The uploaded workbook contains no sheets.');
          return;
        }
        setWorkbook(wb);
        setSheetNames(wb.SheetNames);
        loadExcelSheet(wb, wb.SheetNames[0]);
      } else {
        setParseError('Unsupported file format. Please upload a .csv, .tsv, .xlsx, or .xls file.');
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to read the uploaded file.');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const mappedRows = useMemo<MappedImportRow[]>(() => {
    const seen = new Set<string>();
    return rawRows.map((raw, idx) => {
      const get = (key: keyof StudentFormInput) => {
        const col = mapping[key];
        return col ? String(raw[col] ?? '').trim() : '';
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
        sectionAttended: formatNamePart(get('sectionAttended')),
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
  }, [rawRows, mapping, existingLrns, defaultSchoolYear, defaultGradeLevel]);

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
    Boolean(mapping.sectionAttended);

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
    setWorkbook(null);
    setSheetNames([]);
    setSelectedSheet('');
    setHeaders([]);
    setRawRows([]);
    setParseError(null);
    setResultSummary(null);
  };

  return (
    <div className="space-y-6">
      {/* Header & Template Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Batch Upload Student Records
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Upload existing CSV, TSV, or Excel (.xlsx / .xls) files. Column headers are automatically matched to DepEd permanent record fields.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadImportTemplate}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-lg px-6 py-12 text-center cursor-pointer transition-colors ${
              dragActive
                ? 'border-school-900 bg-school-50'
                : 'border-slate-300 bg-slate-50/70 hover:border-school-700 hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,.xls,.ods"
              onChange={handleFileChange}
              className="hidden"
            />
            <Upload className="w-8 h-8 text-school-900 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-900">
              Click to select a spreadsheet or drag and drop it here
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              Supports .xlsx, .xls, .csv, and .tsv files · Automatically normalizes dates, sex, grade level, and school year
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-school-50 border border-school-100 rounded-md">
            <div className="flex items-center gap-3 min-w-0">
              <FileSpreadsheet className="w-5 h-5 text-school-900 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">{fileName}</p>
                <p className="text-xs text-slate-600 tabular-nums">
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
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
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
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Change File
              </button>
            </div>
          </div>
        )}

        {parseError && (
          <div className="mt-4 p-3.5 rounded-md bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}

        {resultSummary && (
          <div className="mt-4 p-4 rounded-md bg-emerald-50 border border-emerald-200 flex items-start gap-3 text-sm text-emerald-900">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" />
            <div>
              <p className="font-semibold">Batch import finished successfully</p>
              <p className="text-xs text-emerald-800 mt-1 tabular-nums">
                {resultSummary.importedCount} added · {resultSummary.updatedCount} updated · {resultSummary.skippedCount} skipped · {resultSummary.errorCount} invalid rows ignored
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Column Mapping & Preview */}
      {rawRows.length > 0 && (
        <>
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  1. Verify Column Mapping
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Match each Tinawagan NHS record field to the corresponding column in your uploaded file.
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <label className="text-slate-600">Default SY:</label>
                <input
                  type="text"
                  value={defaultSchoolYear}
                  onChange={(e) => setDefaultSchoolYear(e.target.value)}
                  className="w-24 px-2 py-1 border border-slate-300 rounded font-mono tabular-nums"
                  placeholder="2024-2025"
                />
                <label className="text-slate-600 ml-2">Default Grade:</label>
                <input
                  type="text"
                  value={defaultGradeLevel}
                  onChange={(e) => setDefaultGradeLevel(e.target.value)}
                  className="w-24 px-2 py-1 border border-slate-300 rounded"
                  placeholder="Grade 10"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {IMPORT_TARGET_FIELDS.map((field) => (
                <div key={field.key}>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {field.label} {field.required && <span className="text-red-600">*</span>}
                  </label>
                  <select
                    value={mapping[field.key]}
                    onChange={(e) =>
                      setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className={`w-full px-2.5 py-2 text-xs bg-white border rounded-md focus:outline-none focus:ring-2 focus:ring-school-900/20 focus:border-school-900 ${
                      field.required && !mapping[field.key]
                        ? 'border-amber-400 bg-amber-50/40'
                        : 'border-slate-300'
                    }`}
                  >
                    <option value="">— Not mapped —</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  2. Review &amp; Commit Import
                </h3>
                <p className="text-xs text-slate-600 mt-1 tabular-nums">
                  {stats.total.toLocaleString()} total rows · {stats.readyCount.toLocaleString()} ready to save · {stats.dupDbCount.toLocaleString()} already in database · {stats.invalidCount.toLocaleString()} need attention
                  {stats.dupFileCount > 0 && ` · ${stats.dupFileCount} duplicate rows inside file`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setDuplicateMode('skip')}
                    className={`px-2.5 py-1.5 font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      duplicateMode === 'skip'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Skip existing LRNs
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuplicateMode('overwrite')}
                    className={`px-2.5 py-1.5 font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      duplicateMode === 'overwrite'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Update existing LRNs
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleStartImport}
                  disabled={importing || !requiredMapped || stats.readyCount === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  {importing
                    ? `Importing ${progress ? `${progress.done}/${progress.total}` : '...'}`
                    : `Import ${stats.readyCount.toLocaleString()} Records`}
                </button>
              </div>
            </div>

            {progress && (
              <div className="px-5 py-2.5 bg-school-50 border-b border-school-100">
                <div className="h-2 w-full bg-school-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-school-900 transition-all duration-150"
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
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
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
                <tbody className="divide-y divide-slate-100 text-xs">
                  {mappedRows.slice(0, 50).map((row) => (
                    <tr
                      key={row.rowIndex}
                      className={
                        row.errors.length > 0
                          ? 'bg-red-50/50'
                          : row.isDuplicateInDb || row.isDuplicateInFile
                          ? 'bg-amber-50/40'
                          : ''
                      }
                    >
                      <td className="px-3 py-2 text-slate-500 font-mono tabular-nums">{row.rowIndex}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-800">{row.data.lrn || '—'}</td>
                      <td className="px-3 py-2 font-medium text-slate-900">{row.data.lastName || '—'}</td>
                      <td className="px-3 py-2 text-slate-800">{row.data.firstName || '—'}</td>
                      <td className="px-3 py-2 text-slate-600">{row.data.middleName || '—'}</td>
                      <td className="px-3 py-2 text-slate-600">{row.data.nameExtension || '—'}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-700">{row.data.dateOfBirth || '—'}</td>
                      <td className="px-3 py-2 text-slate-700">{row.data.sex}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-700">{row.data.lastSchoolYear}</td>
                      <td className="px-3 py-2 text-slate-700">{row.data.gradeLevel}</td>
                      <td className="px-3 py-2 text-slate-700">{row.data.sectionAttended || '—'}</td>
                      <td className="px-3 py-2">
                        {row.errors.length > 0 ? (
                          <span className="text-red-700 font-medium">{row.errors[0]}</span>
                        ) : row.isDuplicateInFile ? (
                          <span className="text-amber-700 font-medium">Duplicate in file</span>
                        ) : row.isDuplicateInDb ? (
                          <span className="text-amber-700 font-medium">
                            {duplicateMode === 'skip' ? 'Will skip' : 'Will update'}
                          </span>
                        ) : (
                          <span className="text-school-900 font-medium">Ready</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {mappedRows.length > 50 && (
              <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
                Showing first 50 of {mappedRows.length.toLocaleString()} rows in preview. All valid rows will be imported.
              </div>
            )}
          </div>
        </>
      )}

      {/* Import History */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <History className="w-4 h-4 text-slate-500" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            Recent Import History
          </h3>
        </div>
        {importLogs.length === 0 ? (
          <p className="px-5 py-8 text-sm text-slate-500 text-center">
            No batch uploads recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="px-5 py-2.5">File Name</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Uploaded By</th>
                  <th className="px-3 py-2.5 text-right">Added</th>
                  <th className="px-3 py-2.5 text-right">Updated</th>
                  <th className="px-3 py-2.5 text-right">Skipped</th>
                  <th className="px-5 py-2.5 text-right">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {importLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-5 py-2.5 font-medium text-slate-900">{log.fileName}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600">{formatTimestamp(log.createdAt)}</td>
                    <td className="px-3 py-2.5 text-slate-700">{log.importedByName}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-school-900 font-medium">{log.importedCount}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">{log.updatedCount}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">{log.skippedCount}</td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums text-red-700">{log.errorCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
