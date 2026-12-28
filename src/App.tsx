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
  FileText,
  FolderArchive,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import { auth, googleProvider, parseFirestoreErrorMessage } from './firebase';
import {
  AccessRequest,
  AppPreferences,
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
  deleteStudentRecord,
  deleteStudentsBatch,
  fetchAccessRequests,
  fetchAllStudents,
  fetchImportLogs,
  fetchMyAccessRequest,
  fetchSchoolConfig,
  fetchStaffList,
  revokeStaffMember,
  saveSchoolConfig,
  seedSampleRecords,
  submitAccessRequest,
  updateStudentRecord,
} from './services/recordsService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SchoolSeal } from './components/SchoolSeal';
import { SignInGate } from './components/SignInGate';
import { StudentFormModal } from './components/StudentFormModal';
import { RecordsView } from './components/RecordsView';
import { ImportView } from './components/ImportView';
import { ReportMode, ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { QuickSearchModal } from './components/QuickSearchModal';
import { StudentDetailDrawer } from './components/StudentDetailDrawer';
import { getCachedSchoolLogo, setCachedSchoolLogo } from './utils/logoHelper';
import { SearchFieldOption } from './utils/searchHelpers';

type AccessState = 'checking' | 'admin' | 'staff' | 'unverified' | 'unauthorized';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error';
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

const NAV_ITEMS: { id: NavView; label: string; icon: typeof FolderArchive }[] = [
  { id: 'records', label: 'Records Directory', icon: FolderArchive },
  { id: 'import', label: 'Import Files', icon: Upload },
  { id: 'reports', label: 'Print & Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [schoolConfig, setSchoolConfig] = useState<SchoolConfig>(() => ({
    ...DEFAULT_SCHOOL_CONFIG,
    logoUrl: getCachedSchoolLogo(),
  }));
  const [preferences, setPreferences] = useState<AppPreferences>(loadStoredPreferences);
  const [importLogs, setImportLogs] = useState<ImportLog[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<StudentRecord | null>(null);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickViewRecord, setQuickViewRecord] = useState<StudentRecord | null>(null);
  const [quickDeleteRecord, setQuickDeleteRecord] = useState<StudentRecord | null>(null);
  const [quickDeleting, setQuickDeleting] = useState(false);
  const [directorySearch, setDirectorySearch] = useState<{
    key: number;
    query: string;
    field: SearchFieldOption;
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
    }, 4000);
  }, []);

  const loadWorkspaceData = useCallback(
    async (role: AccessState) => {
      if (role !== 'admin' && role !== 'staff') return;
      setDataLoading(true);
      try {
        const [studentRows, config, logs] = await Promise.all([
          fetchAllStudents(2000),
          fetchSchoolConfig(),
          fetchImportLogs(),
        ]);
        setStudents(studentRows);
        setSchoolConfig(config);
        setCachedSchoolLogo(config.logoUrl || '');
        setImportLogs(logs);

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
        setStudents([]);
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
        setQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accessState]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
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
      const msg = err instanceof Error ? err.message : 'Email sign-in failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailRegister = async (
    displayName: string,
    email: string,
    password: string
  ) => {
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
      const msg = err instanceof Error ? err.message : 'Account creation failed.';
      setAuthError(msg);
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
  };

  const handleRequestAccess = async () => {
    setRequestSubmitting(true);
    setAuthError(null);
    try {
      await submitAccessRequest();
      if (user) {
        const req = await fetchMyAccessRequest(user.uid);
        setMyAccessRequest(req);
      }
    } catch (err) {
      setAuthError(parseFirestoreErrorMessage(err));
    } finally {
      setRequestSubmitting(false);
    }
  };

  const existingLrns = useMemo(() => new Set(students.map((s) => s.id)), [students]);
  const existingSections = useMemo(
    () => Array.from(new Set(students.map((s) => s.sectionAttended).filter(Boolean))).sort(),
    [students]
  );
  const existingSchoolYears = useMemo(() => {
    const list = Array.from(new Set(students.map((s) => s.lastSchoolYear).filter(Boolean))).sort().reverse();
    if (preferences.defaultSchoolYear && !list.includes(preferences.defaultSchoolYear)) {
      return [preferences.defaultSchoolYear, ...list];
    }
    return list;
  }, [students, preferences.defaultSchoolYear]);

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
        await createStudentRecord(input);
        showToast(`Added record for ${input.lastName.toUpperCase()}, ${input.firstName}.`);
      }
      await loadWorkspaceData(accessState);
    } catch (err) {
      const msg = parseFirestoreErrorMessage(err);
      showToast(msg, 'error');
      throw new Error(msg);
    }
  };

  const handleDeleteOne = async (record: StudentRecord) => {
    try {
      await deleteStudentRecord(record.id);
      setStudents((prev) => prev.filter((s) => s.id !== record.id));
      showToast(`Deleted record for ${record.lastName.toUpperCase()}, ${record.firstName}.`);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handleDeleteBatch = async (ids: string[]) => {
    try {
      const count = await deleteStudentsBatch(ids);
      const idSet = new Set(ids);
      setStudents((prev) => prev.filter((s) => !idSet.has(s.id)));
      showToast(`Deleted ${count} student record${count === 1 ? '' : 's'}.`);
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
    setActiveView('reports');
  };

  const handlePrintFiltered = (filtered: StudentRecord[], filterLabel: string) => {
    setReportContext({
      key: Date.now(),
      mode: 'masterlist',
      student: null,
      filteredList: filtered,
      filterLabel,
    });
    setActiveView('reports');
  };

  const handleSaveSchoolConfig = async (config: SchoolConfig) => {
    try {
      await saveSchoolConfig(config);
      setSchoolConfig(config);
      setCachedSchoolLogo(config.logoUrl || '');
      showToast('School profile and report signatories saved.');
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
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4">
        <SchoolSeal size="lg" logoUrl={schoolConfig.logoUrl} />
        <p className="text-sm text-slate-600 font-medium">Loading Tinawagan NHS Records...</p>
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

  const currentTitle =
    NAV_ITEMS.find((item) => item.id === activeView)?.label || 'Records Directory';

  return (
    <div className="min-h-screen bg-[#f4f6f5] flex">
      {/* Desktop Institutional Emerald Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col w-64 shrink-0 bg-school-950 text-white sticky top-0 h-screen border-r border-school-900">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <SchoolSeal size="md" logoUrl={schoolConfig.logoUrl} className="ring-2 ring-gold-500/40" />
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold text-white leading-tight truncate">
              Tinawagan NHS
            </p>
            <p className="text-[11px] text-gold-300 font-mono tabular-nums truncate mt-0.5">
              ID {schoolConfig.schoolId || '302029'} · Registrar
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3.5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white/12 text-white ring-1 ring-gold-500/35'
                    : 'text-slate-300 hover:bg-white/6 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-gold-300' : 'text-slate-400'}`} />
                  {item.label}
                </span>
                {item.id === 'settings' && isAdmin && pendingCount > 0 && (
                  <span className="text-[11px] font-mono font-semibold text-school-950 bg-gold-300 px-1.5 py-0.5 rounded tabular-nums">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3 bg-black/15">
          <div className="text-xs min-w-0">
            <p className="font-semibold text-white truncate">
              {user.displayName || 'Registrar'}
            </p>
            <p className="text-slate-300 truncate">{user.email}</p>
            <p className="text-[11px] text-gold-300 font-medium mt-0.5">
              {isAdmin ? 'Head Registrar (Admin)' : 'Authorized Staff'}
            </p>
          </div>
          <div className="space-y-2">
            <PWAInstallButton variant="sidebar" />
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-200 bg-white/8 border border-white/15 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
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
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-64 max-w-[80vw] bg-school-950 text-white h-full flex flex-col border-r border-school-900 shadow-xl">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <SchoolSeal size="sm" logoUrl={schoolConfig.logoUrl} className="ring-1 ring-gold-500/40" />
                <span className="font-display text-sm font-semibold text-white">Tinawagan NHS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white rounded"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                      active
                        ? 'bg-white/12 text-white ring-1 ring-gold-500/35'
                        : 'text-slate-300 hover:bg-white/6 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-gold-300' : 'text-slate-400'}`} />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <p className="text-xs font-medium text-white truncate">{user.email}</p>
              <button
                type="button"
                onClick={handleSignOut}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 border border-white/20 rounded-md hover:bg-white/10 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 hidden sm:block truncate">
                {schoolConfig.schoolName} / <span className="text-slate-800 font-medium">{currentTitle}</span>
              </p>
              <h1 className="font-display text-lg font-semibold text-slate-900 sm:hidden truncate">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setQuickSearchOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-300 rounded-md hover:bg-white hover:text-slate-900 hover:border-slate-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Quick search learners (Ctrl+K)"
              aria-label="Search student records"
            >
              <Search className="w-3.5 h-3.5 text-school-900" />
              <span className="hidden md:inline">Search Student...</span>
              <span className="md:hidden">Search</span>
              <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-mono text-slate-500 bg-white border border-slate-200 rounded">
                Ctrl+K
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => loadWorkspaceData(accessState)}
              disabled={dataLoading}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors disabled:opacity-40 cursor-pointer"
              title="Refresh database"
              aria-label="Refresh database"
            >
              <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              className={`p-2 rounded-md transition-colors cursor-pointer ${
                activeView === 'settings'
                  ? 'text-school-900 bg-school-50'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
            <PWAInstallButton variant="header" />
            {activeView !== 'import' && (
              <button
                type="button"
                onClick={() => setActiveView('import')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Files
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Student
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeView === 'records' && (
            <RecordsView
              key={`${preferences.defaultPageSize}-${preferences.compactTable}`}
              students={students}
              schoolConfig={schoolConfig}
              preferences={preferences}
              loading={dataLoading}
              externalSearch={directorySearch}
              onAddNew={handleOpenAdd}
              onEdit={handleOpenEdit}
              onDeleteOne={handleDeleteOne}
              onDeleteBatch={handleDeleteBatch}
              onPrintSingle={handlePrintSingle}
              onPrintFiltered={handlePrintFiltered}
              onGoToImport={() => setActiveView('import')}
            />
          )}

          {activeView === 'import' && (
            <ImportView
              existingLrns={existingLrns}
              importLogs={importLogs}
              preferences={preferences}
              onImportComplete={() => loadWorkspaceData(accessState)}
            />
          )}

          {activeView === 'reports' && (
            <ReportsView
              key={reportContext.key}
              students={students}
              schoolConfig={schoolConfig}
              initialMode={reportContext.mode}
              initialStudent={reportContext.student}
              initialFilteredList={reportContext.filteredList}
              initialFilterLabel={reportContext.filterLabel}
            />
          )}

          {activeView === 'settings' && (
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
        initialQuery={directorySearch?.query || ''}
        initialField={directorySearch?.field || 'all'}
        onClose={() => setQuickSearchOpen(false)}
        onViewDossier={(student) => setQuickViewRecord(student)}
        onEdit={handleOpenEdit}
        onPrint={handlePrintSingle}
        onApplyToDirectory={(query, field) => {
          setDirectorySearch({ key: Date.now(), query, field });
          setActiveView('records');
        }}
      />

      {/* Quick Search Student Dossier Drawer */}
      <StudentDetailDrawer
        record={quickViewRecord}
        schoolName={schoolConfig.schoolName}
        schoolId={schoolConfig.schoolId}
        logoUrl={schoolConfig.logoUrl}
        onClose={() => setQuickViewRecord(null)}
        onEdit={handleOpenEdit}
        onPrint={handlePrintSingle}
        onDelete={(rec) => setQuickDeleteRecord(rec)}
      />

      {/* Delete Confirmation Modal (from Quick Search) */}
      {quickDeleteRecord && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 shadow-xl">
            <h3 className="font-display text-lg font-semibold text-slate-900 mb-2">
              Delete permanent record?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              This will permanently remove{' '}
              <span className="font-semibold text-slate-900">
                {quickDeleteRecord.lastName.toUpperCase()}, {quickDeleteRecord.firstName}
              </span>{' '}
              (<span className="font-mono text-xs">{quickDeleteRecord.lrn}</span>) from the database. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickDeleteRecord(null)}
                disabled={quickDeleting}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setQuickDeleting(true);
                  try {
                    await handleDeleteOne(quickDeleteRecord);
                    setQuickDeleteRecord(null);
                  } finally {
                    setQuickDeleting(false);
                  }
                }}
                disabled={quickDeleting}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-60 cursor-pointer"
              >
                {quickDeleting ? 'Deleting...' : 'Delete Record'}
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
          className={`no-print fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-md border shadow-lg text-sm font-medium flex items-center justify-between gap-3 ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-school-900 border-school-950 text-white'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-80 hover:opacity-100 cursor-pointer shrink-0"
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
