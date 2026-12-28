import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Database,
  Download,
  FileSpreadsheet,
  ImagePlus,
  MonitorDown,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AccessRequest,
  AppPreferences,
  DEFAULT_APP_PREFERENCES,
  FIELD_LIMITS,
  GRADE_LEVEL_OPTIONS,
  SchoolConfig,
  StaffMember,
  StaffRole,
  StudentRecord,
} from '../types';
import { exportStudentsToCSV, exportStudentsToXLSX } from '../utils/studentHelpers';
import { processSchoolLogoFile } from '../utils/logoHelper';
import { SchoolSeal } from './SchoolSeal';

interface SettingsViewProps {
  schoolConfig: SchoolConfig;
  preferences: AppPreferences;
  isAdmin: boolean;
  staffList: StaffMember[];
  accessRequests: AccessRequest[];
  students: StudentRecord[];
  onSaveConfig: (config: SchoolConfig) => Promise<void>;
  onUpdatePreferences: (prefs: AppPreferences) => void;
  onApproveRequest: (request: AccessRequest, role: StaffRole) => Promise<void>;
  onDeclineRequest: (request: AccessRequest) => Promise<void>;
  onRevokeStaff: (staffUid: string) => Promise<void>;
  onSeedSample: () => Promise<void>;
}

type SettingsTab = 'school' | 'preferences' | 'staff' | 'backup';

export function SettingsView({
  schoolConfig,
  preferences,
  isAdmin,
  staffList,
  accessRequests,
  students,
  onSaveConfig,
  onUpdatePreferences,
  onApproveRequest,
  onDeclineRequest,
  onRevokeStaff,
  onSeedSample,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('school');
  const [form, setForm] = useState<SchoolConfig>(schoolConfig);
  const [prefsForm, setPrefsForm] = useState<AppPreferences>(preferences);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [prefsSavedNotice, setPrefsSavedNotice] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm(schoolConfig);
  }, [schoolConfig]);

  useEffect(() => {
    setPrefsForm(preferences);
  }, [preferences]);

  const handleLogoFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isAdmin) return;

    setLogoError(null);
    setLogoUploading(true);
    try {
      const dataUrl = await processSchoolLogoFile(file);
      const updated = { ...form, logoUrl: dataUrl };
      setForm(updated);
      await onSaveConfig(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Unable to upload school logo.');
    } finally {
      setLogoUploading(false);
    }
  };

  const handleResetLogo = async () => {
    if (!isAdmin || !form.logoUrl) return;
    setLogoError(null);
    setLogoUploading(true);
    try {
      const updated = { ...form, logoUrl: '' };
      setForm(updated);
      await onSaveConfig(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Unable to reset school logo.');
    } finally {
      setLogoUploading(false);
    }
  };

  const handleSubmitSchool = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSaveConfig(form);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreferences = (e: FormEvent) => {
    e.preventDefault();
    onUpdatePreferences(prefsForm);
    setPrefsSavedNotice(true);
    setTimeout(() => setPrefsSavedNotice(false), 2500);
  };

  const handleResetPreferences = () => {
    setPrefsForm(DEFAULT_APP_PREFERENCES);
    onUpdatePreferences(DEFAULT_APP_PREFERENCES);
    setPrefsSavedNotice(true);
    setTimeout(() => setPrefsSavedNotice(false), 2500);
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSample();
    } finally {
      setSeeding(false);
    }
  };

  const pendingRequests = accessRequests.filter((r) => r.status === 'pending');

  const fieldClass =
    'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-school-900/20 focus:border-school-900 disabled:bg-slate-50 disabled:text-slate-500';

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Settings Header & Section Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Settings &amp; Configuration
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage school letterhead details, registrar preferences, staff permissions, and archive backups.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('school')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'school'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            School &amp; Signatories
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('preferences')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'preferences'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Workspace Preferences
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('staff')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'staff'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Staff Access
              {pendingRequests.length > 0 && (
                <span className="font-mono text-[11px] font-semibold bg-amber-100 text-amber-800 px-1.5 rounded tabular-nums">
                  {pendingRequests.length}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'backup'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Data &amp; Backup
          </button>
        </div>
      </div>

      {/* Tab 1: School Letterhead & Signatories */}
      {activeTab === 'school' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                School Profile &amp; Report Signatories
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                These details automatically appear on every printed Masterlist, Enrollment Summary, and Individual Record Sheet.
              </p>
            </div>
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-school-900">
                <Check className="w-4 h-4" />
                Saved
              </span>
            )}
          </div>

          <form onSubmit={handleSubmitSchool} className="space-y-4">
            {/* Official School Logo / Seal Uploader */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-2 border-b border-slate-100">
              <div className="flex items-center gap-4">
                <SchoolSeal
                  size="xl"
                  logoUrl={form.logoUrl}
                  className="ring-1 ring-slate-200 shadow-xs"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Official School Seal / Logo
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 max-w-md">
                    Displayed in the navigation sidebar, learner folio header, and printed official report letterheads. Supports PNG, JPG, WebP, or SVG.
                  </p>
                  {logoError && (
                    <p className="inline-flex items-center gap-1.5 text-xs text-red-700 mt-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {logoError}
                    </p>
                  )}
                </div>
              </div>

              {isAdmin && (
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
                    onChange={handleLogoFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={logoUploading}
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-school-900 bg-school-50 border border-school-200 rounded-md hover:bg-school-100 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {logoUploading
                      ? 'Saving Logo...'
                      : form.logoUrl
                      ? 'Change Logo'
                      : 'Upload Logo'}
                  </button>
                  {form.logoUrl && (
                    <button
                      type="button"
                      disabled={logoUploading}
                      onClick={handleResetLogo}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                      title="Restore default Tinawagan NHS seal"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  School Name
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={FIELD_LIMITS.schoolNameMax}
                  value={form.schoolName}
                  onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  DepEd School ID
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={FIELD_LIMITS.schoolIdMax}
                  value={form.schoolId}
                  onChange={(e) => setForm({ ...form, schoolId: e.target.value })}
                  placeholder="e.g. 302029"
                  className={`${fieldClass} font-mono tabular-nums`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Region</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={FIELD_LIMITS.regionMax}
                  value={form.region}
                  onChange={(e) => setForm({ ...form, region: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Division</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={FIELD_LIMITS.divisionMax}
                  value={form.division}
                  onChange={(e) => setForm({ ...form, division: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">District</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={FIELD_LIMITS.districtMax}
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  className={fieldClass}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">School Address</label>
              <input
                type="text"
                disabled={!isAdmin}
                maxLength={FIELD_LIMITS.addressMax}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={fieldClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  School Registrar / Records Custodian Name
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={FIELD_LIMITS.personNameMax}
                  value={form.registrarName}
                  onChange={(e) => setForm({ ...form, registrarName: e.target.value })}
                  placeholder="Full Name"
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Registrar Title
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={FIELD_LIMITS.personTitleMax}
                  value={form.registrarTitle}
                  onChange={(e) => setForm({ ...form, registrarTitle: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  School Principal Name
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={FIELD_LIMITS.personNameMax}
                  value={form.principalName}
                  onChange={(e) => setForm({ ...form, principalName: e.target.value })}
                  placeholder="Full Name"
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Principal Title
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  maxLength={FIELD_LIMITS.personTitleMax}
                  value={form.principalTitle}
                  onChange={(e) => setForm({ ...form, principalTitle: e.target.value })}
                  className={fieldClass}
                />
              </div>
            </div>

            {isAdmin && (
              <div className="flex justify-end pt-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 disabled:opacity-60 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save School Profile'}
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Tab 2: Workspace Preferences */}
      {activeTab === 'preferences' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-2.5">
              <SlidersHorizontal className="w-5 h-5 text-school-900" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Workspace &amp; Import Defaults
                </h2>
                <p className="text-xs text-slate-500">
                  Customize default values for new student entries, batch imports, and directory table display.
                </p>
              </div>
            </div>
            {prefsSavedNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-school-900">
                <Check className="w-4 h-4" />
                Applied
              </span>
            )}
          </div>

          <form onSubmit={handleSavePreferences} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default School Year
                </label>
                <input
                  type="text"
                  value={prefsForm.defaultSchoolYear}
                  onChange={(e) =>
                    setPrefsForm({ ...prefsForm, defaultSchoolYear: e.target.value })
                  }
                  placeholder="2024-2025"
                  className={`${fieldClass} font-mono tabular-nums`}
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Pre-filled when adding new records or when an uploaded file omits School Year.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default Grade Level (Batch Import Fallback)
                </label>
                <select
                  value={prefsForm.defaultGradeLevel}
                  onChange={(e) =>
                    setPrefsForm({ ...prefsForm, defaultGradeLevel: e.target.value })
                  }
                  className={fieldClass}
                >
                  {GRADE_LEVEL_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default Duplicate LRN Behavior
                </label>
                <select
                  value={prefsForm.defaultDuplicateMode}
                  onChange={(e) =>
                    setPrefsForm({
                      ...prefsForm,
                      defaultDuplicateMode: e.target.value as AppPreferences['defaultDuplicateMode'],
                    })
                  }
                  className={fieldClass}
                >
                  <option value="skip">Skip existing LRNs (keep current record)</option>
                  <option value="overwrite">Update existing LRNs (overwrite with file)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default Table Rows Per Page
                </label>
                <select
                  value={prefsForm.defaultPageSize}
                  onChange={(e) =>
                    setPrefsForm({ ...prefsForm, defaultPageSize: Number(e.target.value) })
                  }
                  className={fieldClass}
                >
                  <option value={25}>25 rows per page</option>
                  <option value={50}>50 rows per page</option>
                  <option value={100}>100 rows per page</option>
                </select>
              </div>
            </div>

            <div className="space-y-3 pt-3 border-t border-slate-100">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefsForm.compactTable}
                  onChange={(e) =>
                    setPrefsForm({ ...prefsForm, compactTable: e.target.checked })
                  }
                  className="mt-0.5 rounded border-slate-300 text-school-900 focus:ring-school-900"
                />
                <div>
                  <span className="text-sm font-medium text-slate-900">
                    Use Compact Row Density by Default
                  </span>
                  <p className="text-xs text-slate-500">
                    Fits more learner rows on screen by hiding middle-name sublines in the main directory table.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefsForm.showInsightsCharts}
                  onChange={(e) =>
                    setPrefsForm({ ...prefsForm, showInsightsCharts: e.target.checked })
                  }
                  className="mt-0.5 rounded border-slate-300 text-school-900 focus:ring-school-900"
                />
                <div>
                  <span className="text-sm font-medium text-slate-900">
                    Show Interactive Grade &amp; School Year Charts
                  </span>
                  <p className="text-xs text-slate-500">
                    Display the clickable analytics breakdown strip above the Records Directory table.
                  </p>
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleResetPreferences}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Reset to Defaults
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Save Preferences
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tab 3: Authorized Staff Access Management (Admin only) */}
      {activeTab === 'staff' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-school-900" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Registrar Staff Access
              </h2>
              <p className="text-xs text-slate-500">
                Approve school staff who sign in and request access to manage student records.
              </p>
            </div>
          </div>

          {pendingRequests.length > 0 && (
            <div className="border border-amber-200 bg-amber-50/50 rounded-md p-4 space-y-3">
              <p className="text-xs font-semibold text-amber-900">
                Pending Access Requests ({pendingRequests.length})
              </p>
              {pendingRequests.map((req) => (
                <div
                  key={req.uid}
                  className="flex flex-wrap items-center justify-between gap-3 bg-white border border-amber-200 rounded px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-slate-900">{req.displayName}</p>
                    <p className="text-xs text-slate-500">{req.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onApproveRequest(req, 'records_clerk')}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-school-900 rounded hover:bg-school-800 cursor-pointer"
                    >
                      Approve as Clerk
                    </button>
                    <button
                      type="button"
                      onClick={() => onApproveRequest(req, 'registrar')}
                      className="px-3 py-1.5 text-xs font-medium text-school-900 bg-school-50 border border-school-100 rounded hover:bg-school-100 cursor-pointer"
                    >
                      Approve as Registrar
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeclineRequest(req)}
                      className="p-1.5 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                      title="Decline request"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <p className="text-xs font-semibold text-slate-600 mb-2">
              Approved Staff ({staffList.length})
            </p>
            {staffList.length === 0 ? (
              <p className="text-sm text-slate-500 border border-slate-200 rounded-md px-4 py-5 text-center">
                Only Head Registrar administrators currently have access. Share the app URL with colleagues to let them request access.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                {staffList.map((member) => (
                  <div key={member.uid} className="flex items-center justify-between px-4 py-3 text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{member.displayName}</p>
                      <p className="text-xs text-slate-500">
                        {member.email} · {member.role === 'registrar' ? 'Registrar' : 'Records Clerk'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRevokeStaff(member.uid)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Data Backup & Sample Records */}
      {activeTab === 'backup' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Full Archive Backup Export
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Download all {students.length.toLocaleString()} permanent student records as an Excel workbook or CSV snapshot for offline safekeeping.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={students.length === 0}
                onClick={() =>
                  exportStudentsToCSV(
                    students,
                    `TNHS_Full_Backup_${new Date().toISOString().slice(0, 10)}.csv`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Backup CSV
              </button>
              <button
                type="button"
                disabled={students.length === 0}
                onClick={() =>
                  exportStudentsToXLSX(
                    students,
                    `TNHS_Full_Backup_${new Date().toISOString().slice(0, 10)}.xlsx`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Backup Excel
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-start gap-3">
            <MonitorDown className="w-5 h-5 text-school-900 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Windows Desktop Installer (.exe) &amp; App Install
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                You can install this app directly from Chrome or Edge using the <strong>Install App</strong> button in the header/sidebar, or download a standalone Windows <code>.exe</code> Setup installer from GitHub: push your latest code to GitHub, open the repository&apos;s <strong>Actions</strong> tab, select <strong>Build Windows Installer</strong>, and download <strong>TNHS-Student-Records-Windows-Installer</strong>.
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Test with 10 Sample Records
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Optional: load 10 fictional Grade 7–12 student records to preview search, charts, editing, and printable report layouts. Existing records are never overwritten.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {seeding
                ? 'Loading Samples...'
                : students.length === 0
                ? 'Load 10 Sample Records'
                : 'Add Sample Records'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
