import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  ImagePlus,
  MonitorDown,
  RefreshCw,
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
import {
  applyLatestBuild,
  checkForLatestBuild,
  CurrentBuildInfo,
  formatBuildDate,
  getCurrentBuildInfo,
  installUpdateFromLocalZip,
  normalizeRepoSlug,
  saveUpdateRepo,
  UpdateCheckOutcome,
} from '../utils/appUpdater';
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

type SettingsTab = 'school' | 'preferences' | 'staff' | 'backup' | 'updates';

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

  const [buildInfo, setBuildInfo] = useState<CurrentBuildInfo | null>(null);
  const [repoInput, setRepoInput] = useState('');
  const [repoSavedNotice, setRepoSavedNotice] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateOutcome, setUpdateOutcome] = useState<UpdateCheckOutcome | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateDoneMessage, setUpdateDoneMessage] = useState<string | null>(null);

  useEffect(() => {
    setForm(schoolConfig);
  }, [schoolConfig]);

  useEffect(() => {
    setPrefsForm(preferences);
  }, [preferences]);

  useEffect(() => {
    void getCurrentBuildInfo().then((info) => {
      setBuildInfo(info);
      setRepoInput((prev) => prev || info.githubRepo);
    });
  }, []);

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

  const handleSaveRepoSetting = (e: FormEvent) => {
    e.preventDefault();
    setUpdateError(null);
    const normalized = saveUpdateRepo(repoInput);
    if (repoInput.trim() && !normalized) {
      setUpdateError('Enter a valid GitHub repository in owner/repo format (for example, school/tnhs-records).');
      return;
    }
    setRepoInput(normalized);
    setRepoSavedNotice(true);
    setTimeout(() => setRepoSavedNotice(false), 2500);
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    setUpdateDoneMessage(null);
    setUpdateOutcome(null);
    try {
      const normalized = repoInput.trim() ? normalizeRepoSlug(repoInput) : '';
      if (repoInput.trim() && !normalized) {
        throw new Error(
          'Enter a valid GitHub repository in owner/repo format (or paste its GitHub URL).'
        );
      }
      if (normalized) {
        saveUpdateRepo(normalized);
        setRepoInput(normalized);
      }
      const outcome = await checkForLatestBuild(normalized || undefined);
      setUpdateOutcome(outcome);
      if (outcome.repo && !repoInput.trim()) {
        setRepoInput(outcome.repo);
      }
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Unable to check for updates.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateOutcome) return;
    setInstallingUpdate(true);
    setUpdateError(null);
    try {
      await applyLatestBuild(updateOutcome);
      setUpdateDoneMessage(
        `Updated to build ${updateOutcome.latestVersion}. Reloading application...`
      );
      const refreshed = await getCurrentBuildInfo();
      setBuildInfo(refreshed);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Failed to install update.');
    } finally {
      setInstallingUpdate(false);
    }
  };

  const handleInstallFromZip = async () => {
    setInstallingUpdate(true);
    setUpdateError(null);
    setUpdateDoneMessage(null);
    try {
      const res = await installUpdateFromLocalZip();
      if (res.canceled) return;
      setUpdateDoneMessage(
        `Installed build ${res.version || 'latest'}${res.commit ? ` (${res.commit})` : ''} from .zip. Reloading application...`
      );
      const refreshed = await getCurrentBuildInfo();
      setBuildInfo(refreshed);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Failed to install update from .zip.');
    } finally {
      setInstallingUpdate(false);
    }
  };

  const pendingRequests = accessRequests.filter((r) => r.status === 'pending');

  const fieldClass =
    'w-full px-3 py-2 text-sm bg-[#0e1722] text-white placeholder-slate-500 border border-[#2f455c] rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 disabled:bg-[#111d2a] disabled:text-slate-400';

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Settings Header & Section Tabs */}
      <div className="bg-[#162434] border border-[#25374a] rounded-xl p-5 flex flex-col gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-100">
            Settings &amp; Configuration
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Manage school letterhead details, registrar preferences, staff permissions, archive backups, and app updates.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#0e1722] rounded-lg border border-[#25374a] self-start">
          <button
            type="button"
            onClick={() => setActiveTab('school')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'school'
                ? 'bg-[#1f3348] text-white border border-cyan-500/35'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            School &amp; Signatories
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('preferences')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'preferences'
                ? 'bg-[#1f3348] text-white border border-cyan-500/35'
                : 'text-slate-400 hover:text-slate-100'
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
                  ? 'bg-[#1f3348] text-white border border-cyan-500/35'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Staff Access
              {pendingRequests.length > 0 && (
                <span className="font-mono text-[11px] font-semibold bg-amber-500/20 text-amber-300 px-1.5 rounded tabular-nums">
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
                ? 'bg-[#1f3348] text-white border border-cyan-500/35'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Data &amp; Backup
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('updates')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'updates'
                ? 'bg-[#1f3348] text-white border border-cyan-500/35'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            App Updates
            {updateOutcome?.updateAvailable && (
              <span className="w-2 h-2 rounded-full bg-[#0e7c8f]" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Tab 1: School Letterhead & Signatories */}
      {activeTab === 'school' && (
        <div className="bg-[#162434] border border-[#25374a] rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                School Profile &amp; Report Signatories
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                These details automatically appear on every printed Masterlist, Enrollment Summary, and Individual Record Sheet.
              </p>
            </div>
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300">
                <Check className="w-4 h-4" />
                Saved
              </span>
            )}
          </div>

          <form onSubmit={handleSubmitSchool} className="space-y-4">
            {/* Official School Logo / Seal Uploader */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-2 border-b border-[#1f3144]">
              <div className="flex items-center gap-4">
                <SchoolSeal
                  size="xl"
                  logoUrl={form.logoUrl}
                  className="ring-1 ring-slate-200 shadow-xs"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-100">
                    Official School Seal / Logo
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5 max-w-md">
                    Displayed in the navigation sidebar, learner folio header, and printed official report letterheads. Supports PNG, JPG, WebP, or SVG.
                  </p>
                  {logoError && (
                    <p className="inline-flex items-center gap-1.5 text-xs text-rose-300 mt-1.5">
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
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/35 rounded-md hover:bg-cyan-500/15 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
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
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-400 bg-[#162434] border border-[#2f455c] rounded-md hover:bg-[#111d2a] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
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
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                <label className="block text-xs font-medium text-slate-300 mb-1">Region</label>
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
                <label className="block text-xs font-medium text-slate-300 mb-1">Division</label>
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
                <label className="block text-xs font-medium text-slate-300 mb-1">District</label>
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
              <label className="block text-xs font-medium text-slate-300 mb-1">School Address</label>
              <input
                type="text"
                disabled={!isAdmin}
                maxLength={FIELD_LIMITS.addressMax}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={fieldClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#1f3144]">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] disabled:opacity-60 cursor-pointer"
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
        <div className="bg-[#162434] border border-[#25374a] rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-2.5">
              <SlidersHorizontal className="w-5 h-5 text-cyan-300" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-100">
                  Workspace &amp; Import Defaults
                </h2>
                <p className="text-xs text-slate-400">
                  Customize default values for new student entries, batch imports, and directory table display.
                </p>
              </div>
            </div>
            {prefsSavedNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300">
                <Check className="w-4 h-4" />
                Applied
              </span>
            )}
          </div>

          <form onSubmit={handleSavePreferences} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                <p className="text-[11px] text-slate-400 mt-1">
                  Pre-filled when adding new records or when an uploaded file omits School Year.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#1f3144]">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                <label className="block text-xs font-medium text-slate-300 mb-1">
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

            <div className="space-y-3 pt-3 border-t border-[#1f3144]">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefsForm.compactTable}
                  onChange={(e) =>
                    setPrefsForm({ ...prefsForm, compactTable: e.target.checked })
                  }
                  className="mt-0.5 rounded border-[#2f455c] text-cyan-300 focus:ring-school-900"
                />
                <div>
                  <span className="text-sm font-medium text-slate-100">
                    Use Compact Row Density by Default
                  </span>
                  <p className="text-xs text-slate-400">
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
                  className="mt-0.5 rounded border-[#2f455c] text-cyan-300 focus:ring-school-900"
                />
                <div>
                  <span className="text-sm font-medium text-slate-100">
                    Show Interactive Grade &amp; School Year Charts
                  </span>
                  <p className="text-xs text-slate-400">
                    Display the clickable analytics breakdown strip above the Records Directory table.
                  </p>
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#1f3144]">
              <button
                type="button"
                onClick={handleResetPreferences}
                className="px-3 py-2 text-xs font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                Reset to Defaults
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] cursor-pointer"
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
        <div className="bg-[#162434] border border-[#25374a] rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-cyan-300" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                Registrar Staff Access
              </h2>
              <p className="text-xs text-slate-400">
                Approve school staff who sign in and request access to manage student records.
              </p>
            </div>
          </div>

          {pendingRequests.length > 0 && (
            <div className="border border-amber-500/35 bg-amber-950/40 rounded-md p-4 space-y-3">
              <p className="text-xs font-semibold text-amber-200">
                Pending Access Requests ({pendingRequests.length})
              </p>
              {pendingRequests.map((req) => (
                <div
                  key={req.uid}
                  className="flex flex-wrap items-center justify-between gap-3 bg-[#162434] border border-amber-500/35 rounded px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-slate-100">{req.displayName}</p>
                    <p className="text-xs text-slate-400">{req.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onApproveRequest(req, 'records_clerk')}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0e7c8f] rounded hover:bg-[#1293a8] cursor-pointer"
                    >
                      Approve as Clerk
                    </button>
                    <button
                      type="button"
                      onClick={() => onApproveRequest(req, 'registrar')}
                      className="px-3 py-1.5 text-xs font-medium text-cyan-300 bg-cyan-500/10 border border-school-100 rounded hover:bg-cyan-500/15 cursor-pointer"
                    >
                      Approve as Registrar
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeclineRequest(req)}
                      className="p-1.5 text-slate-400 hover:text-rose-300 rounded cursor-pointer"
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
            <p className="text-xs font-semibold text-slate-400 mb-2">
              Approved Staff ({staffList.length})
            </p>
            {staffList.length === 0 ? (
              <p className="text-sm text-slate-400 border border-[#25374a] rounded-md px-4 py-5 text-center">
                Only Head Registrar administrators currently have access. Share the app URL with colleagues to let them request access.
              </p>
            ) : (
              <div className="divide-y divide-[#1f3144] border border-[#25374a] rounded-md">
                {staffList.map((member) => (
                  <div key={member.uid} className="flex items-center justify-between px-4 py-3 text-sm">
                    <div>
                      <p className="font-medium text-slate-100">{member.displayName}</p>
                      <p className="text-xs text-slate-400">
                        {member.email} · {member.role === 'registrar' ? 'Registrar' : 'Records Clerk'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRevokeStaff(member.uid)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-950/60 rounded cursor-pointer"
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
          <div className="bg-[#162434] border border-[#25374a] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Full Archive Backup Export
              </h2>
              <p className="text-xs text-slate-400 mt-1">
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
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-[#162434] border border-[#2f455c] rounded-md hover:bg-[#111d2a] disabled:opacity-40 cursor-pointer whitespace-nowrap"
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
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Backup Excel
              </button>
            </div>
          </div>

          <div className="bg-[#162434] border border-[#25374a] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <MonitorDown className="w-5 h-5 text-cyan-300 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Windows Desktop Installer (.exe) &amp; In-App Updates
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Once installed on Windows, you do not need to reinstall the <code>.exe</code> for new features—use the <strong>App Updates</strong> tab to download and apply the latest build directly inside the app.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('updates')}
              className="px-3.5 py-2 text-xs font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/35 rounded-md hover:bg-cyan-500/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Check for Updates
            </button>
          </div>

          <div className="bg-[#162434] border border-[#25374a] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Test with 10 Sample Records
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Optional: load 10 fictional Grade 7–12 student records to preview search, charts, editing, and printable report layouts. Existing records are never overwritten.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="px-4 py-2 text-xs font-medium text-slate-300 bg-[#162434] border border-[#2f455c] rounded-md hover:bg-[#111d2a] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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

      {/* Tab 5: App Updates (In-App Build Updater) */}
      {activeTab === 'updates' && (
        <div className="space-y-4">
          <div className="bg-[#162434] border border-[#25374a] rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <ArrowUpCircle className="w-5 h-5 text-cyan-300 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-100">
                    Software Updates
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Download and apply the latest build directly inside the app without reinstalling the Windows <code>.exe</code> setup.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {buildInfo?.isDesktop && (
                  <button
                    type="button"
                    onClick={handleInstallFromZip}
                    disabled={checkingUpdate || installingUpdate}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-300 bg-[#162434] border border-[#2f455c] rounded-md hover:bg-[#111d2a] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                    title="Install a downloaded tnhs-web-build.zip without reinstalling the .exe"
                  >
                    <Download className="w-4 h-4" />
                    Install from .zip
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCheckUpdates}
                  disabled={checkingUpdate || installingUpdate}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-4 h-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
                  {checkingUpdate ? 'Checking...' : 'Check for Updates'}
                </button>
              </div>
            </div>

            {/* Current Running Build Metadata */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-[#111d2a] border border-[#25374a] rounded-lg text-xs">
              <div>
                <p className="text-slate-400">Environment</p>
                <p className="font-semibold text-slate-100 mt-0.5">
                  {buildInfo?.isDesktop ? 'Windows App (.exe)' : 'Web / Browser App'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Current Version</p>
                <p className="font-mono font-semibold text-slate-100 mt-0.5 tabular-nums">
                  {buildInfo?.version || '1.0.0'}
                  {buildInfo?.commit ? ` (${buildInfo.commit})` : ''}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Build Date</p>
                <p className="font-medium text-slate-100 mt-0.5 tabular-nums">
                  {buildInfo?.builtAt ? formatBuildDate(buildInfo.builtAt) : 'Local build'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Bundle Source</p>
                <p className="font-medium text-slate-100 mt-0.5">
                  {buildInfo?.updateSource === 'in-app'
                    ? 'In-App Updated'
                    : buildInfo?.updateSource === 'bundled'
                    ? 'Bundled in .exe'
                    : 'Live Web Server'}
                </p>
              </div>
            </div>

            {/* Update Check Result Banner */}
            {updateError && (
              <div className="p-4 rounded-lg border border-rose-500/40 bg-rose-950/60 flex items-start gap-2.5 text-sm text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1.5 text-xs leading-relaxed">
                  <p className="font-semibold text-sm">{updateError}</p>
                  {repoInput && normalizeRepoSlug(repoInput) && (
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <a
                        href={`https://github.com/${normalizeRepoSlug(repoInput)}/releases`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline font-semibold"
                      >
                        GitHub Releases
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={`https://github.com/${normalizeRepoSlug(repoInput)}/actions`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline font-semibold"
                      >
                        GitHub Actions
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </p>
                  )}
                </div>
              </div>
            )}

            {updateDoneMessage && (
              <div className="p-4 rounded-lg border border-emerald-500/35 bg-emerald-950/40 flex items-center gap-2.5 text-sm text-emerald-200">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <span>{updateDoneMessage}</span>
              </div>
            )}

            {updateOutcome && !updateError && !updateDoneMessage && (
              updateOutcome.updateAvailable ? (
                <div className="p-4 rounded-lg border border-cyan-500/35 bg-cyan-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-white">
                      New build available: {updateOutcome.latestVersion}
                      {updateOutcome.latestCommit ? ` (${updateOutcome.latestCommit})` : ''}
                    </p>
                    <p className="text-xs text-slate-400 tabular-nums">
                      Built {formatBuildDate(updateOutcome.latestBuiltAt)} · Ready to install without reinstalling the .exe
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleInstallUpdate}
                    disabled={installingUpdate}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    {installingUpdate ? 'Downloading & Installing...' : 'Install Update & Reload'}
                  </button>
                </div>
              ) : (
                <div className="p-4 rounded-lg border border-emerald-500/35 bg-emerald-950/40 flex items-center gap-2.5 text-sm text-emerald-200">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div>
                    <p className="font-semibold">You are running the latest build</p>
                    <p className="text-xs text-emerald-300 mt-0.5 tabular-nums">
                      Version {updateOutcome.currentVersion}
                      {updateOutcome.currentCommit ? ` · Commit ${updateOutcome.currentCommit}` : ''}
                    </p>
                  </div>
                </div>
              )
            )}

            {/* GitHub Repository Update Source Setting */}
            <form onSubmit={handleSaveRepoSetting} className="pt-4 border-t border-[#1f3144] space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="update-repo-input" className="block text-xs font-medium text-slate-300">
                  GitHub Repository Source (for Desktop .exe In-App Updates)
                </label>
                {repoSavedNotice && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300">
                    <Check className="w-3.5 h-3.5" />
                    Saved
                  </span>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="update-repo-input"
                  type="text"
                  value={repoInput}
                  onChange={(e) => setRepoInput(e.target.value)}
                  placeholder="username/repository-name or https://github.com/username/repo"
                  className={`${fieldClass} font-mono text-xs flex-1`}
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-slate-300 bg-[#162434] border border-[#2f455c] rounded-md hover:bg-[#111d2a] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Save Source
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Automatically pre-configured when the app is built via GitHub Actions. When you push updates to <code>main</code>, GitHub publishes a lightweight web bundle so clicking <strong>Check for Updates</strong> updates your installed desktop app in seconds.
              </p>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
