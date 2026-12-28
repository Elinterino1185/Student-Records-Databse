import { ChangeEvent, DragEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, Printer, Save, X } from 'lucide-react';
import {
  FIELD_LIMITS,
  GRADE_LEVEL_OPTIONS,
  NAME_EXTENSION_OPTIONS,
  STATUS_OPTIONS,
  StudentFormInput,
  StudentRecord,
} from '../types';
import { sanitizeLrn, validateStudentInput } from '../utils/studentHelpers';
import { extractSingleLearnerFromFile } from '../utils/fileAutoFill';

interface StudentFormModalProps {
  open: boolean;
  editingRecord: StudentRecord | null;
  existingLrns: Set<string>;
  existingSections: string[];
  existingSchoolYears: string[];
  onClose: () => void;
  onSave: (input: StudentFormInput, originalDocId?: string) => Promise<void>;
  onPrintRecord?: (record: StudentRecord) => void;
}

const EMPTY_FORM: StudentFormInput = {
  lrn: '',
  lastName: '',
  firstName: '',
  middleName: '',
  nameExtension: '',
  dateOfBirth: '',
  sex: 'Male',
  lastSchoolYear: '2024-2025',
  gradeLevel: 'Grade 10',
  sectionAttended: '',
  remarks: '',
  status: 'Completed',
};

export function StudentFormModal({
  open,
  editingRecord,
  existingLrns,
  existingSections,
  existingSchoolYears,
  onClose,
  onSave,
  onPrintRecord,
}: StudentFormModalProps) {
  const [form, setForm] = useState<StudentFormInput>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [autoFilling, setAutoFilling] = useState(false);
  const [autoFillNotice, setAutoFillNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const autoFillInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setSubmitError(null);
    setAutoFillNotice(null);
    if (editingRecord) {
      setForm({
        lrn: editingRecord.lrn,
        lastName: editingRecord.lastName,
        firstName: editingRecord.firstName,
        middleName: editingRecord.middleName,
        nameExtension: editingRecord.nameExtension,
        dateOfBirth: editingRecord.dateOfBirth,
        sex: editingRecord.sex,
        lastSchoolYear: editingRecord.lastSchoolYear,
        gradeLevel: editingRecord.gradeLevel,
        sectionAttended: editingRecord.sectionAttended,
        remarks: editingRecord.remarks,
        status: editingRecord.status,
      });
    } else {
      setForm({
        ...EMPTY_FORM,
        lastSchoolYear: existingSchoolYears[0] || '2024-2025',
      });
    }
  }, [open, editingRecord, existingSchoolYears]);

  const handleAutoFillFile = async (file: File) => {
    setAutoFilling(true);
    setAutoFillNotice(null);
    try {
      const result = await extractSingleLearnerFromFile(file);
      setForm((prev) => ({
        ...prev,
        ...result.partial,
      }));
      setErrors({});
      setAutoFillNotice({
        tone: 'success',
        text:
          result.warning ||
          `Auto-filled ${result.filledFields} field${result.filledFields === 1 ? '' : 's'} from "${result.sourceName}". Review details below before saving.`,
      });
    } catch (err) {
      setAutoFillNotice({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not read student fields from the uploaded file.',
      });
    } finally {
      setAutoFilling(false);
    }
  };

  const handleAutoFillInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void handleAutoFillFile(file);
  };

  const handleAutoFillDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleAutoFillFile(file);
  };

  if (!open) return null;

  const updateField = <K extends keyof StudentFormInput>(
    key: K,
    value: StudentFormInput[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const normalizedInput: StudentFormInput = {
      ...form,
      lrn: sanitizeLrn(form.lrn),
      lastName: form.lastName.trim(),
      firstName: form.firstName.trim(),
      middleName: form.middleName.trim(),
      nameExtension: form.nameExtension.trim(),
      dateOfBirth: form.dateOfBirth.trim(),
      lastSchoolYear: form.lastSchoolYear.trim(),
      gradeLevel: form.gradeLevel.trim(),
      sectionAttended: form.sectionAttended.trim(),
      remarks: form.remarks.trim(),
    };

    const result = validateStudentInput(normalizedInput);
    const nextErrors = { ...result.errors };

    if (!editingRecord && existingLrns.has(normalizedInput.lrn)) {
      nextErrors.lrn = 'A student record with this LRN already exists. Edit the existing record instead.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await onSave(normalizedInput, editingRecord?.id);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save student record.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = (field: keyof StudentFormInput) =>
    `w-full px-3 py-2 text-sm bg-white border rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-school-900/20 focus:border-school-900 ${
      errors[field] ? 'border-red-400' : 'border-slate-300'
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-xl my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="student-modal-title" className="font-display text-lg font-semibold text-slate-900">
              {editingRecord ? 'Edit Student Record' : 'Add New Student Record'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tinawagan National High School · Permanent Scholastic Archive
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto archive-scroll">
          {!editingRecord && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleAutoFillDrop}
              className={`rounded-lg border border-dashed px-4 py-3 transition-colors ${
                dragActive
                  ? 'border-school-900 bg-school-50'
                  : 'border-slate-300 bg-slate-50/80'
              }`}
            >
              <input
                ref={autoFillInputRef}
                type="file"
                accept=".pdf,.xlsx,.xls,.ods,.csv,.tsv,.txt"
                onChange={handleAutoFillInputChange}
                className="hidden"
              />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">
                    Auto-Fill from Student File
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Drop or select a PDF (SF10 / Form 137 / SF1), Excel, or CSV file to read and fill fields automatically.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={autoFilling}
                  onClick={() => autoFillInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-school-900 bg-white border border-school-300 rounded-md hover:bg-school-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  {autoFilling ? 'Reading File...' : 'Read File'}
                </button>
              </div>
              {autoFillNotice && (
                <div
                  className={`mt-2.5 flex items-start gap-2 text-xs ${
                    autoFillNotice.tone === 'error'
                      ? 'text-red-700'
                      : 'text-school-900'
                  }`}
                >
                  {autoFillNotice.tone === 'error' ? (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  )}
                  <span>{autoFillNotice.text}</span>
                </div>
              )}
            </div>
          )}

          {submitError && (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-800">
              {submitError}
            </div>
          )}

          {/* Primary Identifier & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Learner Information System (LRN) *
              </label>
              <input
                type="text"
                value={form.lrn}
                disabled={Boolean(editingRecord)}
                onChange={(e) => updateField('lrn', e.target.value)}
                placeholder="e.g. 114502190001"
                maxLength={FIELD_LIMITS.lrnMax}
                className={`${inputClass('lrn')} font-mono tabular-nums disabled:bg-slate-100 disabled:text-slate-600`}
              />
              {editingRecord && (
                <p className="text-[11px] text-slate-500 mt-1">LRN is the permanent record key and cannot be changed.</p>
              )}
              {errors.lrn && <p className="text-xs text-red-600 mt-1">{errors.lrn}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Archive Status *
              </label>
              <select
                value={form.status}
                onChange={(e) => updateField('status', e.target.value as StudentFormInput['status'])}
                className={inputClass('status')}
              >
                {STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Learner Full Name */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Last Name *
              </label>
              <input
                type="text"
                value={form.lastName}
                onChange={(e) => updateField('lastName', e.target.value)}
                placeholder="Dela Cruz"
                maxLength={FIELD_LIMITS.lastNameMax}
                className={inputClass('lastName')}
              />
              {errors.lastName && <p className="text-xs text-red-600 mt-1">{errors.lastName}</p>}
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                First Name *
              </label>
              <input
                type="text"
                value={form.firstName}
                onChange={(e) => updateField('firstName', e.target.value)}
                placeholder="Juan"
                maxLength={FIELD_LIMITS.firstNameMax}
                className={inputClass('firstName')}
              />
              {errors.firstName && <p className="text-xs text-red-600 mt-1">{errors.firstName}</p>}
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Middle Name / Initial
              </label>
              <input
                type="text"
                value={form.middleName}
                onChange={(e) => updateField('middleName', e.target.value)}
                placeholder="Santos"
                maxLength={FIELD_LIMITS.middleNameMax}
                className={inputClass('middleName')}
              />
            </div>

            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ext.
              </label>
              <input
                type="text"
                list="name-extension-options"
                value={form.nameExtension}
                onChange={(e) => updateField('nameExtension', e.target.value)}
                placeholder="Jr."
                maxLength={FIELD_LIMITS.nameExtensionMax}
                className={inputClass('nameExtension')}
              />
              <datalist id="name-extension-options">
                {NAME_EXTENSION_OPTIONS.filter(Boolean).map((ext) => (
                  <option key={ext} value={ext} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Birth & Sex */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => updateField('dateOfBirth', e.target.value)}
                className={`${inputClass('dateOfBirth')} tabular-nums`}
              />
              {errors.dateOfBirth && <p className="text-xs text-red-600 mt-1">{errors.dateOfBirth}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sex *
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md border border-slate-200">
                {(['Male', 'Female'] as const).map((sex) => (
                  <button
                    key={sex}
                    type="button"
                    onClick={() => updateField('sex', sex)}
                    className={`py-1.5 text-sm font-medium rounded transition-colors cursor-pointer ${
                      form.sex === sex
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sex}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Last Tenure */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Last School Year *
              </label>
              <input
                type="text"
                list="school-year-options"
                value={form.lastSchoolYear}
                onChange={(e) => updateField('lastSchoolYear', e.target.value)}
                placeholder="2024-2025"
                maxLength={FIELD_LIMITS.lastSchoolYearMax}
                className={`${inputClass('lastSchoolYear')} font-mono tabular-nums`}
              />
              <datalist id="school-year-options">
                {existingSchoolYears.map((sy) => (
                  <option key={sy} value={sy} />
                ))}
              </datalist>
              {errors.lastSchoolYear && <p className="text-xs text-red-600 mt-1">{errors.lastSchoolYear}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Grade Level *
              </label>
              <select
                value={form.gradeLevel}
                onChange={(e) => updateField('gradeLevel', e.target.value)}
                className={inputClass('gradeLevel')}
              >
                {GRADE_LEVEL_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
                {!GRADE_LEVEL_OPTIONS.includes(form.gradeLevel) && form.gradeLevel && (
                  <option value={form.gradeLevel}>{form.gradeLevel}</option>
                )}
              </select>
              {errors.gradeLevel && <p className="text-xs text-red-600 mt-1">{errors.gradeLevel}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Section Attended *
              </label>
              <input
                type="text"
                list="section-options"
                value={form.sectionAttended}
                onChange={(e) => updateField('sectionAttended', e.target.value)}
                placeholder="e.g. Rizal"
                maxLength={FIELD_LIMITS.sectionAttendedMax}
                className={inputClass('sectionAttended')}
              />
              <datalist id="section-options">
                {existingSections.map((sec) => (
                  <option key={sec} value={sec} />
                ))}
              </datalist>
              {errors.sectionAttended && <p className="text-xs text-red-600 mt-1">{errors.sectionAttended}</p>}
            </div>
          </div>

          {/* Filing Reference / Remarks */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Remarks / Physical Filing Reference
            </label>
            <textarea
              rows={2}
              value={form.remarks}
              onChange={(e) => updateField('remarks', e.target.value)}
              placeholder="Optional cabinet, archive box number, or Form 137 release date..."
              maxLength={FIELD_LIMITS.remarksMax}
              className={inputClass('remarks')}
            />
            <p className="text-[11px] text-slate-500 mt-1 text-right tabular-nums">
              {form.remarks.length} / {FIELD_LIMITS.remarksMax}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <div>
              {editingRecord && onPrintRecord && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPrintRecord(editingRecord);
                  }}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  Print Individual Record
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {submitting ? 'Saving...' : editingRecord ? 'Save Changes' : 'Add Record'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
