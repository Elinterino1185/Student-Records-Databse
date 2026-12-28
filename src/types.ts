export type SexOption = 'Male' | 'Female';

export type RecordStatus =
  | 'Enrolled'
  | 'Completed'
  | 'Graduated'
  | 'Transferred Out'
  | 'Dropped';

export type DuplicateMode = 'skip' | 'overwrite';

export type StaffRole = 'registrar' | 'records_clerk';

export type NavView =
  | 'dashboard'
  | 'records'
  | 'transcripts'
  | 'documents'
  | 'audit'
  | 'settings';

export type GradeRemark =
  | 'Passed'
  | 'Excellent'
  | 'Needs Improvement'
  | 'Failed'
  | 'Dropped';

export type DocumentCategory =
  | 'Birth Certificate'
  | 'Form 137'
  | 'Transfer Credential'
  | 'Report Card'
  | 'Good Moral'
  | 'Other';

export type AuditAction =
  | 'record_created'
  | 'record_updated'
  | 'record_soft_deleted'
  | 'record_restored'
  | 'record_purged'
  | 'transcript_saved'
  | 'transcript_deleted'
  | 'document_uploaded'
  | 'document_deleted'
  | 'batch_import'
  | 'config_updated';

export type AuditEntityType = 'student' | 'grade' | 'document' | 'import' | 'config';

export interface AppPreferences {
  defaultSchoolYear: string;
  defaultGradeLevel: string;
  defaultDuplicateMode: DuplicateMode;
  defaultPageSize: number;
  compactTable: boolean;
  showInsightsCharts: boolean;
}

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  defaultSchoolYear: '2025-2026',
  defaultGradeLevel: 'Grade 11',
  defaultDuplicateMode: 'skip',
  defaultPageSize: 25,
  compactTable: false,
  showInsightsCharts: true,
};

export type SortField =
  | 'lastName'
  | 'lrn'
  | 'lastSchoolYear'
  | 'gradeLevel'
  | 'sectionAttended'
  | 'dateOfBirth'
  | 'updatedAt';

export type SortDir = 'asc' | 'desc';

export interface StudentRecord {
  id: string;
  lrn: string;
  lastName: string;
  firstName: string;
  middleName: string;
  nameExtension: string;
  dateOfBirth: string;
  sex: SexOption;
  lastSchoolYear: string;
  gradeLevel: string;
  sectionAttended: string;
  remarks: string;
  status: RecordStatus;
  searchKey: string;
  isDeleted?: boolean;
  deletedAt?: { seconds: number; nanoseconds: number } | null;
  deletedBy?: string;
  deletedByName?: string;
  ownerId: string;
  updatedBy: string;
  createdAt?: { seconds: number; nanoseconds: number } | null;
  updatedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface StudentFormInput {
  lrn: string;
  lastName: string;
  firstName: string;
  middleName: string;
  nameExtension: string;
  dateOfBirth: string;
  sex: SexOption;
  lastSchoolYear: string;
  gradeLevel: string;
  sectionAttended: string;
  remarks: string;
  status: RecordStatus;
}

export interface GradeEntry {
  id: string;
  courseCode: string;
  courseTitle: string;
  schoolYear: string;
  gradeLevel: string;
  credits: number;
  finalGrade: number;
  remarks: GradeRemark;
  ownerId: string;
  updatedBy: string;
  createdAt?: { seconds: number; nanoseconds: number } | null;
  updatedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface GradeEntryInput {
  courseCode: string;
  courseTitle: string;
  schoolYear: string;
  gradeLevel: string;
  credits: number;
  finalGrade: number;
  remarks: GradeRemark;
}

export interface SupportingDocument {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  category: DocumentCategory;
  checksumSha256: string;
  version: string;
  versionNumber: number;
  notes: string;
  ownerId: string;
  uploadedByName: string;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  entityLabel: string;
  summary: string;
  actorId: string;
  actorName: string;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export interface SchoolConfig {
  schoolName: string;
  schoolId: string;
  region: string;
  division: string;
  district: string;
  address: string;
  principalName: string;
  principalTitle: string;
  registrarName: string;
  registrarTitle: string;
  logoUrl: string;
  updatedBy?: string;
  updatedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface ImportLog {
  id: string;
  fileName: string;
  totalRows: number;
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
  duplicateMode: DuplicateMode;
  ownerId: string;
  importedByName: string;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export interface StaffMember {
  uid: string;
  displayName: string;
  email: string;
  role: StaffRole;
  addedBy: string;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export interface AccessRequest {
  uid: string;
  displayName: string;
  email: string;
  status: 'pending' | 'approved' | 'declined';
  requestedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export interface MappedImportRow {
  rowIndex: number;
  raw: Record<string, string>;
  data: StudentFormInput;
  errors: string[];
  isDuplicateInDb: boolean;
  isDuplicateInFile: boolean;
}

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'Birth Certificate',
  'Form 137',
  'Transfer Credential',
  'Report Card',
  'Good Moral',
  'Other',
];

export const GRADE_REMARK_OPTIONS: GradeRemark[] = [
  'Excellent',
  'Passed',
  'Needs Improvement',
  'Failed',
  'Dropped',
];

// Verbatim limits synced with firebase-blueprint.json
export const FIELD_LIMITS = {
  lrnMax: 32,
  lastNameMax: 100,
  firstNameMax: 100,
  middleNameMax: 100,
  nameExtensionMax: 30,
  dateOfBirthMax: 20,
  lastSchoolYearMax: 20,
  gradeLevelMax: 30,
  sectionAttendedMax: 80,
  remarksMax: 300,
  searchKeyMax: 380,
  courseCodeMax: 24,
  courseTitleMax: 140,
  docNotesMax: 240,
  schoolNameMax: 160,
  schoolIdMax: 40,
  regionMax: 100,
  divisionMax: 120,
  districtMax: 120,
  addressMax: 240,
  personNameMax: 120,
  personTitleMax: 100,
  logoUrlMax: 150000,
  fileNameMax: 200,
} as const;

export const LRN_PATTERN = /^[a-zA-Z0-9-]+$/;
export const DOB_PATTERN = /^(|[0-9]{4}-[0-9]{2}-[0-9]{2})$/;
export const VALID_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const LOGO_DATA_URL_PATTERN = /^(|data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+)$/;

export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'lino.interino3rd@gmail.com',
  '302029@deped.gov.ph',
];

export const SCHOOL_SEAL_URL = '/src/assets/images/school_seal_tnhs_1798420851479.jpg';
export const CAMPUS_BANNER_URL = '/src/assets/images/campus_archive_banner_1798420853202.jpg';

export const GRADE_LEVEL_OPTIONS = [
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
];

export const STATUS_OPTIONS: RecordStatus[] = [
  'Completed',
  'Enrolled',
  'Graduated',
  'Transferred Out',
  'Dropped',
];

export const NAME_EXTENSION_OPTIONS = ['', 'Jr.', 'Sr.', 'II', 'III', 'IV', 'V'];

export const DEFAULT_SCHOOL_CONFIG: SchoolConfig = {
  schoolName: 'Tinawagan National High School',
  schoolId: '302029',
  region: 'Region V (Bicol)',
  division: 'Camarines Sur',
  district: 'Tigaon',
  address: 'Tinawagan, Tigaon, Camarines Sur',
  principalName: '',
  principalTitle: 'School Principal',
  registrarName: '',
  registrarTitle: 'School Registrar / Records Custodian',
  logoUrl: '',
};

export const IMPORT_TARGET_FIELDS: {
  key: keyof StudentFormInput;
  label: string;
  required: boolean;
  hint: string;
}[] = [
  { key: 'lrn', label: 'Learner Information System (LRN)', required: true, hint: '12-digit LRN or LIS ID' },
  { key: 'lastName', label: 'Last Name', required: true, hint: 'Family name / surname' },
  { key: 'firstName', label: 'First Name', required: true, hint: 'Given name' },
  { key: 'middleName', label: 'Middle Name / Initial', required: false, hint: 'Optional' },
  { key: 'nameExtension', label: 'Name Extension', required: false, hint: 'Jr., Sr., III, etc.' },
  { key: 'dateOfBirth', label: 'Date of Birth', required: false, hint: 'YYYY-MM-DD or MM/DD/YYYY' },
  { key: 'sex', label: 'Sex', required: true, hint: 'Male or Female' },
  { key: 'lastSchoolYear', label: 'Last School Year', required: true, hint: 'e.g. 2024-2025' },
  { key: 'gradeLevel', label: 'Grade Level', required: true, hint: 'Grade 7 – Grade 12' },
  { key: 'sectionAttended', label: 'Section Attended', required: true, hint: 'Section name' },
  { key: 'status', label: 'Archive Status', required: false, hint: 'Defaults to Completed' },
  { key: 'remarks', label: 'Remarks / Filing Ref.', required: false, hint: 'Optional box or folder note' },
];
