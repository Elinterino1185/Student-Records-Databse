import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  ClipboardList,
  FileText,
  FolderUp,
  Home,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { auth, googleProvider, parseFirestoreErrorMessage } from './firebase';
import {
  AccessRequest,
  AppPreferences,
  AuditLogEntry,
  BOOTSTRAPPED_ADMIN_EMAILS,
  DEFAULT_APP_PREFERENCES,
  DEFAULT_SCHOOL_CONFIG,
  ImportLog,
  NavView,
  SchoolConfig,
  StaffMember,
  StaffRole,
  StudentFormInput,
  StudentRecord,
} from './types';
import {
  approveStaffAccess,
  checkIsStaff,
  createStudentRecord,
  declineAccessRequest,
  fetchAccessRequests,
  fetchAllStudents,
  fetchAuditLogs,
  fetchImportLogs,
  fetchMyAccessRequest,
  fetchSchoolConfig,
  fetchStaffList,
  purgeStudentRecord,
  restoreStudentRecord,
  revokeStaffMember,
  saveSchoolConfig,
  seedSampleRecords,
  softDeleteStudentRecord,
  softDeleteStudentsBatch,
  submitAccessRequest,
  updateStudentRecord,
} from './services/recordsService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SchoolSeal } from './components/SchoolSeal';
import { SignInGate } from './components/SignInGate';
import { StudentFormModal } from './components/StudentFormModal';
import { DashboardView } from './components/DashboardView';
import { RecordsView } from './components/RecordsView';
import { StudentWorkspaceView } from './components/StudentWorkspaceView';
import { TranscriptsView } from './components/TranscriptsView';
import { DocumentsView } from './components/DocumentsView';
import { AuditLogView } from './components/AuditLogView';
import { ReportMode, ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { QuickSearchModal } from './components/QuickSearchModal';
import { StudentDetailDrawer } from './components/StudentDetailDrawer';
import { getCachedSchoolLogo, setCachedSchoolLogo } from './utils/logoHelper';
import { SearchFieldOption } from './utils/searchHelpers';
import { formatFullName } from './utils/studentHelpers';

type AccessState = 'checking' | 'admin' | 'staff' | 'unverified' | 'unauthorized';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

const PREFS_STORAGE_KEY = 'tnhs_registrar_preferences_v1';

function loadStoredPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_PREFERENCES;
    return { ...DEFAULT_APP_PREFERENCES, ...(JSON.parse(raw) as Partial<AppPreferences>) };
  } catch {
    return DEFAULT_APP_PREFERENCES;
  }
}

const NAV_ITEMS: { id: NavView; label: string; icon: typeof Users }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'records', label: 'Student Records', icon: Users },
  { id: 'transcripts', label: 'Transcript & Grades', icon: FileText },
  { id: 'documents', label: 'Documents & Uploads', icon: FolderUp },
  { id: 'audit', label: 'Audit Log', icon: ClipboardList },
  { id: 'settings', label: 'System Settings', icon: Settings },
];

function RegistrarWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessState, setAccessState] = useState<AccessState>('checking');
  const [myAccessRequest, setMyAccessRequest] = useState<AccessRequest | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<NavView>('records');
  const [showReports, setShowReports] = useState(false);
  const [documentsSubTab, setDocumentsSubTab] = useState<'vault' | 'import'>('vault');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [allStudents, setAllStudents] = useState<StudentRecord[]>([]);
  const [workspaceStudentId, setWorkspaceStudentId] = useState<string | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const [schoolConfig, setSchoolConfig] = useState<SchoolConfig>(() => ({
    ...DEFAULT_SCHOOL_CONFIG,
    logoUrl: getCachedSchoolLogo(),
  }));
  const [preferences, setPreferences] = useState<AppPreferences>(loadStoredPreferences);
  const [importLogs, setImportLogs] = useState<ImportLog[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // Dashboard cross-filter state forwarded to directory
  const [chartGrade, setChartGrade] = useState('all');
  const [chartSchoolYear, setChartSchoolYear] = useState('all');
  const [chartStatus, setChartStatus] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<StudentRecord | null>(null);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickSearchSeed, setQuickSearchSeed] = useState('');
  const [docsCacheVersion, setDocsCacheVersion] = useState(0);
  const [quickViewRecord, setQuickViewRecord] = useState<StudentRecord | null>(null);
  const [softDeleteTarget, setSoftDeleteTarget] = useState<StudentRecord | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [directorySearch, setDirectorySearch] = useState<{
    key: number;
    query: string;
    field: SearchFieldOption;
  } | null>(null);
  const [documentsSearch, setDocumentsSearch] = useState<{
    key: number;
    query: string;
    scope?: 'all' | 'student';
  } | null>(null);
  const [auditNav, setAuditNav] = useState<{
    key: number;
    tab: 'logs' | 'deleted';
    query?: string;
  } | null>(null);

  const [reportContext, setReportContext] = useState<{
    key: number;
    mode: ReportMode;
    student: StudentRecord | null;
    filteredList: StudentRecord[] | null;
    filterLabel: string;
  }>({
    key: 0,
    mode: 'masterlist',
    student: null,
    filteredList: null,
    filterLabel: '',
  });

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = Date.now();
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4200);
  }, []);

  const notifyTyped = useCallback(
    (tone: 'success' | 'error' | 'info', message: string) => showToast(message, tone),
    [showToast]
  );

  const refreshAuditLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const logs = await fetchAuditLogs(150);
      setAuditLogs(logs);
    } catch {
      // silent fallback on initial empty audit logs
    } finally {
      setLogsLoading(false);
    }
  }, []);

  const loadWorkspaceData = useCallback(
    async (role: AccessState) => {
      if (role !== 'admin' && role !== 'staff') return;
      setDataLoading(true);
      try {
        const [studentRows, config, logs, audit] = await Promise.all([
          fetchAllStudents(2000),
          fetchSchoolConfig(),
          fetchImportLogs(),
          fetchAuditLogs(150).catch(() => [] as AuditLogEntry[]),
        ]);
        setAllStudents(studentRows);
        setSchoolConfig(config);
        setCachedSchoolLogo(config.logoUrl || '');
        setImportLogs(logs);
        setAuditLogs(audit);
        setDocsCacheVersion((v) => v + 1);

        if (role === 'admin') {
          const [staff, reqs] = await Promise.all([
            fetchStaffList(),
            fetchAccessRequests(),
          ]);
          setStaffList(staff);
          setAccessRequests(reqs);
        }
      } catch (err) {
        showToast(parseFirestoreErrorMessage(err), 'error');
      } finally {
        setDataLoading(false);
      }
    },
    [showToast]
  );

  const evaluateUserAccess = useCallback(
    async (targetUser: User | null) => {
      setUser(targetUser);
      setAuthError(null);

      if (!targetUser) {
        setAccessState('unauthorized');
        setMyAccessRequest(null);
        setAllStudents([]);
        setAuditLogs([]);
        setImportLogs([]);
        setStaffList([]);
        setAccessRequests([]);
        setAuthReady(true);
        return;
      }

      if (!targetUser.emailVerified) {
        setAccessState('unverified');
        setAuthReady(true);
        return;
      }

      setAccessState('checking');
      try {
        const userEmailLower = targetUser.email?.toLowerCase() ?? '';
        const isBootstrappedAdmin = BOOTSTRAPPED_ADMIN_EMAILS.some(
          (e) => e.toLowerCase() === userEmailLower
        );

        if (isBootstrappedAdmin) {
          setAccessState('admin');
          setAuthReady(true);
          await loadWorkspaceData('admin');
          return;
        }

        const staffDoc = await checkIsStaff(targetUser.uid).catch(() => null);
        if (staffDoc) {
          setAccessState('staff');
          setAuthReady(true);
          await loadWorkspaceData('staff');
          return;
        }

        const req = await fetchMyAccessRequest(targetUser.uid).catch(() => null);
        setMyAccessRequest(req);
        setAccessState('unauthorized');
        setAuthReady(true);
      } catch (err) {
        setAuthError(parseFirestoreErrorMessage(err));
        setAccessState('unauthorized');
        setAuthReady(true);
      }
    },
    [loadWorkspaceData]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      void evaluateUserAccess(nextUser);
    });
    return unsubscribe;
  }, [evaluateUserAccess]);

  useEffect(() => {
    if (accessState !== 'admin' && accessState !== 'staff') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchSeed(directorySearch?.query || '');
        setQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accessState]);

  const students = useMemo(
    () => allStudents.filter((s) => !s.isDeleted),
    [allStudents]
  );

  const deletedStudents = useMemo(
    () => allStudents.filter((s) => Boolean(s.isDeleted)),
    [allStudents]
  );

  const workspaceStudent = useMemo(
    () => students.find((s) => s.id === workspaceStudentId) || null,
    [students, workspaceStudentId]
  );

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || students[0] || null,
    [students, selectedStudentId]
  );

  const existingLrns = useMemo(() => new Set(allStudents.map((s) => s.id)), [allStudents]);
  const existingSections = useMemo(
    () => Array.from(new Set(students.map((s) => s.sectionAttended).filter(Boolean))).sort(),
    [students]
  );
  const existingSchoolYears = useMemo(() => {
    const list = Array.from(new Set(students.map((s) => s.lastSchoolYear).filter(Boolean)))
      .sort()
      .reverse();
    if (preferences.defaultSchoolYear && !list.includes(preferences.defaultSchoolYear)) {
      return [preferences.defaultSchoolYear, ...list];
    }
    return list;
  }, [students, preferences.defaultSchoolYear]);

  const navigateTo = (view: NavView) => {
    setShowReports(false);
    setActiveView(view);
    setMobileMenuOpen(false);
    if (view === 'audit') {
      void refreshAuditLogs();
    }
  };

  const openLearnerWorkspace = (student: StudentRecord) => {
    setSelectedStudentId(student.id);
    setWorkspaceStudentId(student.id);
    setShowReports(false);
    setActiveView('records');
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Email sign-in failed.');
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailRegister = async (displayName: string, email: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim() });
      }
      await sendEmailVerification(cred.user).catch(() => {});
      await evaluateUserAccess(cred.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Account creation failed.');
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const handlePasswordReset = async (email: string) => {
    setAuthError(null);
    await sendPasswordResetEmail(auth, email.trim());
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  };

  const handleCheckVerification = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await evaluateUserAccess(auth.currentUser);
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveView('records');
    setWorkspaceStudentId(null);
    setShowReports(false);
  };

  const handleRequestAccess = async () => {
    setRequestSubmitting(true);
    setAuthError(null);
    try {
      await submitAccessRequest();
      if (user) setMyAccessRequest(await fetchMyAccessRequest(user.uid));
    } catch (err) {
      setAuthError(parseFirestoreErrorMessage(err));
    } finally {
      setRequestSubmitting(false);
    }
  };

  const handleUpdatePreferences = useCallback(
    (nextPrefs: AppPreferences) => {
      setPreferences(nextPrefs);
      try {
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(nextPrefs));
      } catch {
        // storage unavailable
      }
      showToast('Workspace preferences updated.');
    },
    [showToast]
  );

  const handleOpenAdd = () => {
    setEditingRecord(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (record: StudentRecord) => {
    setEditingRecord(record);
    setModalOpen(true);
  };

  const handleSaveStudent = async (input: StudentFormInput, originalDocId?: string) => {
    try {
      if (originalDocId) {
        await updateStudentRecord(originalDocId, input);
        showToast(`Updated record for ${input.lastName.toUpperCase()}, ${input.firstName}.`);
      } else {
        const newId = await createStudentRecord(input);
        setSelectedStudentId(newId);
        showToast(`Added record for ${input.lastName.toUpperCase()}, ${input.firstName}.`);
      }
      await loadWorkspaceData(accessState);
    } catch (err) {
      const msg = parseFirestoreErrorMessage(err);
      showToast(msg, 'error');
      throw new Error(msg);
    }
  };

  const handleSoftDeleteOne = async (record: StudentRecord) => {
    try {
      await softDeleteStudentRecord(record.id, formatFullName(record));
      setAllStudents((prev) =>
        prev.map((s) =>
          s.id === record.id
            ? {
                ...s,
                isDeleted: true,
                deletedAt: { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
                deletedByName: user?.displayName || user?.email || 'Registrar',
              }
            : s
        )
      );
      if (workspaceStudentId === record.id) setWorkspaceStudentId(null);
      if (quickViewRecord?.id === record.id) setQuickViewRecord(null);
      showToast(`Moved ${formatFullName(record)} to Soft-Deleted Records (Audit Log).`);
      void refreshAuditLogs();
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handleSoftDeleteBatch = async (ids: string[]) => {
    try {
      const targets = ids
        .map((id) => students.find((s) => s.id === id))
        .filter((s): s is StudentRecord => Boolean(s))
        .map((s) => ({ id: s.id, label: formatFullName(s) }));
      const count = await softDeleteStudentsBatch(targets);
      const idSet = new Set(ids);
      setAllStudents((prev) =>
        prev.map((s) =>
          idSet.has(s.id)
            ? {
                ...s,
                isDeleted: true,
                deletedAt: { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
                deletedByName: user?.displayName || user?.email || 'Registrar',
              }
            : s
        )
      );
      showToast(`Moved ${count} record${count === 1 ? '' : 's'} to Soft-Deleted Records.`);
      void refreshAuditLogs();
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handleRestoreStudent = async (record: StudentRecord) => {
    try {
      await restoreStudentRecord(record.id, formatFullName(record));
      setAllStudents((prev) =>
        prev.map((s) =>
          s.id === record.id
            ? { ...s, isDeleted: false, deletedAt: null, deletedBy: '', deletedByName: '' }
            : s
        )
      );
      showToast(`Restored ${formatFullName(record)} back to Student Records.`);
      void refreshAuditLogs();
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handlePurgeStudent = async (record: StudentRecord) => {
    try {
      await purgeStudentRecord(record.id, formatFullName(record));
      setAllStudents((prev) => prev.filter((s) => s.id !== record.id));
      showToast(`Permanently purged ${formatFullName(record)}.`);
      void refreshAuditLogs();
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handlePrintSingle = (record: StudentRecord) => {
    setReportContext({
      key: Date.now(),
      mode: 'individual',
      student: record,
      filteredList: null,
      filterLabel: '',
    });
    setShowReports(true);
  };

  const handlePrintFiltered = (filtered: StudentRecord[], filterLabel: string) => {
    setReportContext({
      key: Date.now(),
      mode: 'masterlist',
      student: null,
      filteredList: filtered,
      filterLabel,
    });
    setShowReports(true);
  };

  const handleSaveSchoolConfig = async (config: SchoolConfig) => {
    try {
      await saveSchoolConfig(config);
      setSchoolConfig(config);
      setCachedSchoolLogo(config.logoUrl || '');
      showToast('School profile and report signatories saved.');
      void refreshAuditLogs();
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
      throw err;
    }
  };

  const handleApproveRequest = async (req: AccessRequest, role: StaffRole) => {
    try {
      await approveStaffAccess(req, role);
      showToast(`Approved ${req.displayName} as ${role === 'registrar' ? 'Registrar' : 'Records Clerk'}.`);
      await loadWorkspaceData(accessState);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handleDeclineRequest = async (req: AccessRequest) => {
    try {
      await declineAccessRequest(req.uid, req.displayName);
      showToast(`Declined access request from ${req.displayName}.`);
      await loadWorkspaceData(accessState);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handleRevokeStaff = async (staffUid: string) => {
    try {
      await revokeStaffMember(staffUid);
      showToast('Staff access revoked.');
      await loadWorkspaceData(accessState);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handleSeedSample = async () => {
    try {
      const added = await seedSampleRecords(existingLrns);
      await loadWorkspaceData(accessState);
      showToast(
        added > 0
          ? `Loaded ${added} sample student records for preview.`
          : 'Sample records are already present in the database.'
      );
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  if (!authReady || (user && accessState === 'checking')) {
    return (
      <div className="min-h-screen bg-[#0c141e] flex flex-col items-center justify-center gap-4">
        <SchoolSeal size="lg" logoUrl={schoolConfig.logoUrl} className="ring-2 ring-cyan-500/30" />
        <p className="text-sm text-slate-300 font-medium">Loading Tinawagan NHS Records...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInGate
        mode="signin"
        signingIn={signingIn}
        authError={authError}
        onClearAuthError={() => setAuthError(null)}
        onSignIn={handleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onPasswordReset={handlePasswordReset}
        onSignOut={handleSignOut}
        onRequestAccess={handleRequestAccess}
      />
    );
  }

  if (accessState === 'unverified') {
    return (
      <SignInGate
        mode="verify_email"
        userEmail={user.email}
        userName={user.displayName}
        authError={authError}
        onClearAuthError={() => setAuthError(null)}
        onSignIn={handleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onPasswordReset={handlePasswordReset}
        onResendVerification={handleResendVerification}
        onCheckVerification={handleCheckVerification}
        onSignOut={handleSignOut}
        onRequestAccess={handleRequestAccess}
      />
    );
  }

  if (accessState === 'unauthorized') {
    return (
      <SignInGate
        mode="unauthorized"
        userEmail={user.email}
        userName={user.displayName}
        accessRequest={myAccessRequest}
        requestSubmitting={requestSubmitting}
        authError={authError}
        onClearAuthError={() => setAuthError(null)}
        onSignIn={handleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onPasswordReset={handlePasswordReset}
        onSignOut={handleSignOut}
        onRequestAccess={handleRequestAccess}
      />
    );
  }

  const isAdmin = accessState === 'admin';
  const pendingCount = accessRequests.filter((r) => r.status === 'pending').length;

  const headerTitle = showReports
    ? 'Official Print & Export'
    : activeView === 'records' && workspaceStudent
    ? 'Student Permanent Record Workspace'
    : NAV_ITEMS.find((item) => item.id === activeView)?.label || 'Student Permanent Record Workspace';

  return (
    <div className="min-h-screen bg-[#0c141e] text-slate-100 flex">
      {/* Desktop Deep Slate-Navy Sidebar (6-item architecture matching mockup) */}
      <aside className="no-print hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#101b27] text-slate-200 sticky top-0 h-screen border-r border-[#1f3042]">
        <div className="p-5 border-b border-[#1f3042] flex items-center gap-3">
          <SchoolSeal size="md" logoUrl={schoolConfig.logoUrl} className="ring-1 ring-cyan-400/35" />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-white leading-tight truncate">
              Student Permanent
            </p>
            <p className="text-[11px] text-cyan-400/90 font-mono tabular-nums truncate mt-0.5">
              TNHS · ID {schoolConfig.schoolId || '302029'}
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = !showReports && activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-[13px] font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#1f3348] text-white border border-cyan-500/30 shadow-xs'
                    : 'text-slate-400 border border-transparent hover:bg-[#162434] hover:text-slate-100'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-400' : 'text-slate-500'}`} />
                  {item.label}
                </span>
                {item.id === 'settings' && isAdmin && pendingCount > 0 && (
                  <span className="text-[10px] font-mono font-bold text-slate-950 bg-amber-400 px-1.5 py-0.5 rounded tabular-nums">
                    {pendingCount}
                  </span>
                )}
                {item.id === 'audit' && deletedStudents.length > 0 && (
                  <span className="text-[10px] font-mono font-semibold text-rose-300 bg-rose-500/20 px-1.5 py-0.5 rounded tabular-nums">
                    {deletedStudents.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#1f3042] space-y-3 bg-[#0c151f]">
          <div className="text-xs min-w-0">
            <p className="font-semibold text-white truncate">
              {user.displayName || 'Registrar'}
            </p>
            <p className="text-slate-400 truncate">{user.email}</p>
            <p className="text-[11px] text-cyan-400/90 font-medium mt-0.5">
              {isAdmin ? 'Head Registrar (Admin)' : 'Authorized Staff'}
            </p>
          </div>
          <div className="space-y-2">
            <PWAInstallButton variant="sidebar" />
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#162434] border border-[#263a4f] rounded-md hover:bg-[#1e3147] hover:text-white transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-64 max-w-[82vw] bg-[#101b27] text-slate-100 h-full flex flex-col border-r border-[#1f3042] shadow-2xl">
            <div className="p-4 border-b border-[#1f3042] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <SchoolSeal size="sm" logoUrl={schoolConfig.logoUrl} className="ring-1 ring-cyan-400/35" />
                <span className="font-display text-sm font-bold text-white">Tinawagan NHS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded cursor-pointer"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = !showReports && activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                      active
                        ? 'bg-[#1f3348] text-white border border-cyan-500/30'
                        : 'text-slate-400 hover:bg-[#162434] hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-cyan-400' : 'text-slate-500'}`} />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#1f3042]">
              <p className="text-xs font-medium text-white truncate">{user.email}</p>
              <button
                type="button"
                onClick={handleSignOut}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 border border-[#2a4057] rounded-md hover:bg-[#162434] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#0e1722]">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 bg-[#101b27]/95 backdrop-blur border-b border-[#1f3042] px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-white rounded-md hover:bg-[#1a2b3d] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold text-white tracking-tight truncate">
              {headerTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {showReports && (
              <button
                type="button"
                onClick={() => setShowReports(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#182738] border border-[#2b4056] rounded-md hover:bg-[#21354b] cursor-pointer whitespace-nowrap"
              >
                Back to Workspace
              </button>
            )}
            <div className="relative inline-flex items-center">
              <button
                type="button"
                onClick={() => {
                  setQuickSearchSeed('');
                  setQuickSearchOpen(true);
                }}
                className="md:hidden inline-flex items-center justify-center p-2 text-slate-300 bg-[#162434] border border-[#273a4f] rounded-md hover:bg-[#1c2e42] hover:text-white cursor-pointer"
                title="Search anything (Ctrl+K)"
                aria-label="Search archive"
              >
                <Search className="w-4 h-4 text-cyan-400" />
              </button>
              <div className="hidden md:flex items-center gap-2 px-2.5 py-1.5 bg-[#162434] border border-[#273a4f] rounded-md focus-within:border-cyan-500/60 focus-within:ring-1 focus-within:ring-cyan-500/40 transition-colors">
                <Search className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <input
                  type="text"
                  value={quickSearchSeed}
                  onChange={(e) => {
                    const val = e.target.value;
                    setQuickSearchSeed(val);
                    if (!quickSearchOpen) setQuickSearchOpen(true);
                  }}
                  onFocus={() => {
                    if (!quickSearchOpen && quickSearchSeed.trim()) {
                      setQuickSearchOpen(true);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      setQuickSearchOpen(true);
                    }
                  }}
                  placeholder="Search anything..."
                  aria-label="Search students, files, imports, or records"
                  className="w-36 lg:w-48 text-xs bg-transparent text-white placeholder:text-slate-400 focus:outline-none"
                />
                <kbd
                  onClick={() => setQuickSearchOpen(true)}
                  className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-[#0e1722] border border-[#25374a] rounded cursor-pointer shrink-0"
                >
                  Ctrl+K
                </kbd>
              </div>
            </div>
            <button
              type="button"
              onClick={() => loadWorkspaceData(accessState)}
              disabled={dataLoading}
              className="p-2 text-slate-400 hover:text-white hover:bg-[#1a2b3d] rounded-md transition-colors disabled:opacity-40 cursor-pointer"
              title="Refresh database"
              aria-label="Refresh database"
            >
              <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
            </button>
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={handleOpenAdd}
              className="action-btn-teal inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add Record</span>
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {showReports ? (
            <ReportsView
              key={reportContext.key}
              students={students}
              schoolConfig={schoolConfig}
              initialMode={reportContext.mode}
              initialStudent={reportContext.student}
              initialFilteredList={reportContext.filteredList}
              initialFilterLabel={reportContext.filterLabel}
            />
          ) : activeView === 'dashboard' ? (
            <DashboardView
              students={students}
              deletedCount={deletedStudents.length}
              auditLogs={auditLogs}
              schoolConfig={schoolConfig}
              activeGrade={chartGrade}
              activeSchoolYear={chartSchoolYear}
              activeStatus={chartStatus}
              onToggleGrade={(g) => setChartGrade((prev) => (prev === g ? 'all' : g))}
              onToggleSchoolYear={(sy) => setChartSchoolYear((prev) => (prev === sy ? 'all' : sy))}
              onToggleStatus={(st) => setChartStatus((prev) => (prev === st && st !== 'all' ? 'all' : st))}
              onOpenRecords={() => navigateTo('records')}
              onOpenAddStudent={handleOpenAdd}
              onOpenDocuments={() => {
                setDocumentsSubTab('import');
                navigateTo('documents');
              }}
              onOpenAuditLog={() => navigateTo('audit')}
              onOpenReports={() => {
                setReportContext({
                  key: Date.now(),
                  mode: 'masterlist',
                  student: null,
                  filteredList: students,
                  filterLabel: 'All Permanent Records',
                });
                setShowReports(true);
              }}
            />
          ) : activeView === 'records' ? (
            workspaceStudent ? (
              <StudentWorkspaceView
                student={workspaceStudent}
                allStudents={students}
                defaultSchoolYear={preferences.defaultSchoolYear}
                onSelectStudent={(s) => {
                  setWorkspaceStudentId(s.id);
                  setSelectedStudentId(s.id);
                }}
                onBackToDirectory={() => setWorkspaceStudentId(null)}
                onAddRecord={handleOpenAdd}
                onEditStudent={handleOpenEdit}
                onSoftDeleteStudent={(s) => setSoftDeleteTarget(s)}
                onPrintStudent={handlePrintSingle}
                onOpenDocumentsTab={(s) => {
                  setSelectedStudentId(s.id);
                  setDocumentsSubTab('vault');
                  navigateTo('documents');
                }}
                onNotify={notifyTyped}
                onAuditChanged={() => void refreshAuditLogs()}
              />
            ) : (
              <RecordsView
                key={`${preferences.defaultPageSize}-${preferences.compactTable}`}
                students={students}
                schoolConfig={schoolConfig}
                preferences={preferences}
                loading={dataLoading}
                externalSearch={directorySearch}
                onAddNew={handleOpenAdd}
                onOpenWorkspace={openLearnerWorkspace}
                onEdit={handleOpenEdit}
                onDeleteOne={handleSoftDeleteOne}
                onDeleteBatch={handleSoftDeleteBatch}
                onPrintSingle={handlePrintSingle}
                onPrintFiltered={handlePrintFiltered}
                onGoToImport={() => {
                  setDocumentsSubTab('import');
                  navigateTo('documents');
                }}
              />
            )
          ) : activeView === 'transcripts' ? (
            <TranscriptsView
              students={students}
              selectedStudent={selectedStudent}
              defaultSchoolYear={preferences.defaultSchoolYear}
              onSelectStudent={(s) => setSelectedStudentId(s.id)}
              onPrintStudent={handlePrintSingle}
              onNotify={notifyTyped}
              onAuditChanged={() => void refreshAuditLogs()}
            />
          ) : activeView === 'documents' ? (
            <DocumentsView
              students={students}
              selectedStudent={selectedStudent}
              existingLrns={existingLrns}
              importLogs={importLogs}
              preferences={preferences}
              initialSubTab={documentsSubTab}
              externalSearch={documentsSearch}
              onSelectStudent={(s) => setSelectedStudentId(s.id)}
              onOpenStudentWorkspace={openLearnerWorkspace}
              onOpenRecords={() => navigateTo('records')}
              onImportComplete={() => loadWorkspaceData(accessState)}
              onNotify={notifyTyped}
              onAuditChanged={() => {
                setDocsCacheVersion((v) => v + 1);
                void refreshAuditLogs();
              }}
            />
          ) : activeView === 'audit' ? (
            <AuditLogView
              auditLogs={auditLogs}
              deletedStudents={deletedStudents}
              isAdmin={isAdmin}
              loadingLogs={logsLoading}
              externalNav={auditNav}
              onRefreshLogs={() => void refreshAuditLogs()}
              onRestoreStudent={handleRestoreStudent}
              onPurgeStudent={handlePurgeStudent}
            />
          ) : (
            <SettingsView
              schoolConfig={schoolConfig}
              preferences={preferences}
              isAdmin={isAdmin}
              staffList={staffList}
              accessRequests={accessRequests}
              students={students}
              onSaveConfig={handleSaveSchoolConfig}
              onUpdatePreferences={handleUpdatePreferences}
              onApproveRequest={handleApproveRequest}
              onDeclineRequest={handleDeclineRequest}
              onRevokeStaff={handleRevokeStaff}
              onSeedSample={handleSeedSample}
            />
          )}
        </main>
      </div>

      {/* Add / Edit Record Modal */}
      <StudentFormModal
        open={modalOpen}
        editingRecord={editingRecord}
        existingLrns={existingLrns}
        existingSections={existingSections}
        existingSchoolYears={existingSchoolYears}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveStudent}
        onPrintRecord={handlePrintSingle}
      />

      {/* Global Quick Search Modal */}
      <QuickSearchModal
        open={quickSearchOpen}
        students={students}
        deletedStudents={deletedStudents}
        importLogs={importLogs}
        auditLogs={auditLogs}
        docsCacheVersion={docsCacheVersion}
        initialQuery={quickSearchSeed}
        initialField="all"
        onClose={() => setQuickSearchOpen(false)}
        onViewDossier={(student) => {
          setQuickSearchSeed('');
          openLearnerWorkspace(student);
        }}
        onEdit={(student) => {
          setQuickSearchSeed('');
          handleOpenEdit(student);
        }}
        onPrint={(student) => {
          setQuickSearchSeed('');
          handlePrintSingle(student);
        }}
        onApplyToDirectory={(query, field) => {
          setQuickSearchSeed(query);
          setDirectorySearch({ key: Date.now(), query, field });
          setWorkspaceStudentId(null);
          navigateTo('records');
        }}
        onOpenDocuments={({ subTab, query = '', student }) => {
          setQuickSearchSeed('');
          if (student) setSelectedStudentId(student.id);
          setDocumentsSubTab(subTab);
          setDocumentsSearch({
            key: Date.now(),
            query,
            scope: student ? 'student' : 'all',
          });
          navigateTo('documents');
        }}
        onOpenAuditLog={({ tab, query = '' }) => {
          setQuickSearchSeed('');
          setAuditNav({ key: Date.now(), tab, query });
          navigateTo('audit');
        }}
      />

      {/* Optional Quick Drawer */}
      <StudentDetailDrawer
        record={quickViewRecord}
        schoolName={schoolConfig.schoolName}
        schoolId={schoolConfig.schoolId}
        logoUrl={schoolConfig.logoUrl}
        onClose={() => setQuickViewRecord(null)}
        onEdit={handleOpenEdit}
        onPrint={handlePrintSingle}
        onDelete={(rec) => setSoftDeleteTarget(rec)}
      />

      {/* Soft Delete Confirmation Modal */}
      {softDeleteTarget && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="workspace-card rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold text-white mb-2">
              Move record to Soft-Deleted?
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              <span className="font-semibold text-white">
                {formatFullName(softDeleteTarget)}
              </span>{' '}
              (<span className="font-mono text-xs text-cyan-300">{softDeleteTarget.lrn}</span>) will be removed from the active directory and recorded in the immutable Audit Log. You can restore it anytime.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSoftDeleteTarget(null)}
                disabled={deletingBusy}
                className="px-4 py-2 text-xs font-medium text-slate-300 bg-navy-800 border border-navy-600 rounded-md hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setDeletingBusy(true);
                  try {
                    await handleSoftDeleteOne(softDeleteTarget);
                    setSoftDeleteTarget(null);
                  } finally {
                    setDeletingBusy(false);
                  }
                }}
                disabled={deletingBusy}
                className="action-btn-crimson px-4 py-2 text-xs font-semibold text-white rounded-md disabled:opacity-60 cursor-pointer"
              >
                {deletingBusy ? 'Removing…' : 'Soft Delete Record'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline connectivity indicator */}
      <OfflineIndicator />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-lg border shadow-2xl text-xs font-medium flex items-center justify-between gap-3 ${
            toast.tone === 'error'
              ? 'bg-rose-950/95 border-rose-500/40 text-rose-100'
              : toast.tone === 'info'
              ? 'bg-[#162434] border-cyan-500/40 text-slate-100'
              : 'bg-[#122a2a] border-emerald-500/40 text-emerald-100'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-75 hover:opacity-100 cursor-pointer shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RegistrarWorkspace />
    </ErrorBoundary>
  );
}
