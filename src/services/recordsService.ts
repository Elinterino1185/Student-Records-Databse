import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AccessRequest,
  DEFAULT_SCHOOL_CONFIG,
  DuplicateMode,
  FIELD_LIMITS,
  ImportLog,
  LOGO_DATA_URL_PATTERN,
  SchoolConfig,
  StaffMember,
  StaffRole,
  StudentFormInput,
  StudentRecord,
} from '../types';
import {
  buildSearchKey,
  clampStr,
  formatNamePart,
  sanitizeLrn,
} from '../utils/studentHelpers';

const STUDENTS_COL = 'students';
const CONFIG_COL = 'schoolConfig';
const CONFIG_DOC_ID = 'tinawagan';
const IMPORT_LOGS_COL = 'importLogs';
const STAFF_COL = 'staff';
const ACCESS_REQUESTS_COL = 'accessRequests';

function sanitizeStudentPayload(input: StudentFormInput, uid: string) {
  const clean: StudentFormInput = {
    lrn: sanitizeLrn(input.lrn),
    lastName: clampStr(formatNamePart(input.lastName), FIELD_LIMITS.lastNameMax),
    firstName: clampStr(formatNamePart(input.firstName), FIELD_LIMITS.firstNameMax),
    middleName: clampStr(formatNamePart(input.middleName), FIELD_LIMITS.middleNameMax),
    nameExtension: clampStr(formatNamePart(input.nameExtension), FIELD_LIMITS.nameExtensionMax),
    dateOfBirth: clampStr(input.dateOfBirth, FIELD_LIMITS.dateOfBirthMax),
    sex: input.sex === 'Female' ? 'Female' : 'Male',
    lastSchoolYear: clampStr(input.lastSchoolYear, FIELD_LIMITS.lastSchoolYearMax),
    gradeLevel: clampStr(input.gradeLevel, FIELD_LIMITS.gradeLevelMax),
    sectionAttended: clampStr(formatNamePart(input.sectionAttended), FIELD_LIMITS.sectionAttendedMax),
    remarks: clampStr(input.remarks, FIELD_LIMITS.remarksMax),
    status: input.status,
  };
  return {
    ...clean,
    searchKey: buildSearchKey(clean) || clean.lrn.toLowerCase(),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

export async function fetchAllStudents(maxDocs = 2000): Promise<StudentRecord[]> {
  const path = STUDENTS_COL;
  try {
    const q = query(
      collection(db, STUDENTS_COL),
      orderBy('lastName', 'asc'),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<StudentRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createStudentRecord(input: StudentFormInput): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in to add student records.');

  const docId = sanitizeLrn(input.lrn);
  if (!docId) throw new Error('A valid Learner Information System (LRN) ID is required.');

  const path = `${STUDENTS_COL}/${docId}`;
  try {
    const payload = {
      ...sanitizeStudentPayload(input, uid),
      ownerId: uid,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, STUDENTS_COL, docId), payload);
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudentRecord(docId: string, input: StudentFormInput): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in to update student records.');

  const path = `${STUDENTS_COL}/${docId}`;
  try {
    const payload = sanitizeStudentPayload(input, uid);
    await updateDoc(doc(db, STUDENTS_COL, docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudentRecord(docId: string): Promise<void> {
  const path = `${STUDENTS_COL}/${docId}`;
  try {
    await deleteDoc(doc(db, STUDENTS_COL, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteStudentsBatch(docIds: string[]): Promise<number> {
  const chunkSize = 400;
  let deleted = 0;
  try {
    for (let i = 0; i < docIds.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = docIds.slice(i, i + chunkSize);
      for (const id of chunk) {
        batch.delete(doc(db, STUDENTS_COL, id));
      }
      await batch.commit();
      deleted += chunk.length;
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, STUDENTS_COL);
  }
}

export interface BatchImportResult {
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
}

export async function batchImportStudents(
  rows: StudentFormInput[],
  existingIds: Set<string>,
  duplicateMode: DuplicateMode,
  fileName: string,
  errorCount: number,
  onProgress?: (completed: number, total: number) => void
): Promise<BatchImportResult> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in to import student records.');

  let importedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  const operations: Array<{ type: 'create' | 'update'; id: string; data: StudentFormInput }> = [];
  const seenInBatch = new Set<string>();

  for (const row of rows) {
    const id = sanitizeLrn(row.lrn);
    if (!id) {
      skippedCount++;
      continue;
    }
    if (seenInBatch.has(id)) {
      skippedCount++;
      continue;
    }
    seenInBatch.add(id);

    if (existingIds.has(id)) {
      if (duplicateMode === 'skip') {
        skippedCount++;
      } else {
        operations.push({ type: 'update', id, data: row });
      }
    } else {
      operations.push({ type: 'create', id, data: row });
    }
  }

  const chunkSize = 350;
  try {
    for (let i = 0; i < operations.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = operations.slice(i, i + chunkSize);

      for (const op of chunk) {
        const ref = doc(db, STUDENTS_COL, op.id);
        const base = sanitizeStudentPayload(op.data, uid);
        if (op.type === 'create') {
          batch.set(ref, {
            ...base,
            ownerId: uid,
            createdAt: serverTimestamp(),
          });
          importedCount++;
        } else {
          batch.update(ref, base);
          updatedCount++;
        }
      }

      await batch.commit();
      onProgress?.(Math.min(i + chunk.length, operations.length), operations.length);
    }

    // Write audit log
    const logId = `imp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await setDoc(doc(db, IMPORT_LOGS_COL, logId), {
      fileName: clampStr(fileName || 'upload.csv', FIELD_LIMITS.fileNameMax),
      totalRows: rows.length + errorCount,
      importedCount,
      updatedCount,
      skippedCount,
      errorCount,
      duplicateMode,
      ownerId: uid,
      importedByName: clampStr(auth.currentUser?.displayName || auth.currentUser?.email || 'Registrar', FIELD_LIMITS.personNameMax),
      createdAt: serverTimestamp(),
    });

    return { importedCount, updatedCount, skippedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, STUDENTS_COL);
  }
}

export async function fetchSchoolConfig(): Promise<SchoolConfig> {
  const path = `${CONFIG_COL}/${CONFIG_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, CONFIG_COL, CONFIG_DOC_ID));
    if (!snap.exists()) return { ...DEFAULT_SCHOOL_CONFIG };
    return { ...DEFAULT_SCHOOL_CONFIG, ...(snap.data() as SchoolConfig) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSchoolConfig(config: SchoolConfig): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in.');
  const path = `${CONFIG_COL}/${CONFIG_DOC_ID}`;
  const rawLogo = typeof config.logoUrl === 'string' ? config.logoUrl.trim() : '';
  if (
    rawLogo.length > FIELD_LIMITS.logoUrlMax ||
    !LOGO_DATA_URL_PATTERN.test(rawLogo)
  ) {
    throw new Error('School logo exceeds size limit or has an unsupported format.');
  }
  try {
    await setDoc(doc(db, CONFIG_COL, CONFIG_DOC_ID), {
      schoolName: clampStr(config.schoolName || DEFAULT_SCHOOL_CONFIG.schoolName, FIELD_LIMITS.schoolNameMax),
      schoolId: clampStr(config.schoolId, FIELD_LIMITS.schoolIdMax),
      region: clampStr(config.region, FIELD_LIMITS.regionMax),
      division: clampStr(config.division, FIELD_LIMITS.divisionMax),
      district: clampStr(config.district, FIELD_LIMITS.districtMax),
      address: clampStr(config.address, FIELD_LIMITS.addressMax),
      principalName: clampStr(config.principalName, FIELD_LIMITS.personNameMax),
      principalTitle: clampStr(config.principalTitle, FIELD_LIMITS.personTitleMax),
      registrarName: clampStr(config.registrarName, FIELD_LIMITS.personNameMax),
      registrarTitle: clampStr(config.registrarTitle, FIELD_LIMITS.personTitleMax),
      logoUrl: rawLogo,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchImportLogs(): Promise<ImportLog[]> {
  try {
    const q = query(
      collection(db, IMPORT_LOGS_COL),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ImportLog, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, IMPORT_LOGS_COL);
  }
}

export async function checkIsStaff(uid: string): Promise<StaffMember | null> {
  const path = `${STAFF_COL}/${uid}`;
  try {
    const snap = await getDoc(doc(db, STAFF_COL, uid));
    if (!snap.exists()) return null;
    return snap.data() as StaffMember;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchStaffList(): Promise<StaffMember[]> {
  try {
    const q = query(collection(db, STAFF_COL), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StaffMember);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, STAFF_COL);
  }
}

export async function approveStaffAccess(
  request: AccessRequest,
  role: StaffRole
): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('You must be signed in as admin.');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, STAFF_COL, request.uid), {
      uid: request.uid,
      displayName: clampStr(request.displayName, FIELD_LIMITS.personNameMax),
      email: clampStr(request.email, 160),
      role,
      addedBy: adminUid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, ACCESS_REQUESTS_COL, request.uid), {
      status: 'approved',
      displayName: clampStr(request.displayName, FIELD_LIMITS.personNameMax),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, STAFF_COL);
  }
}

export async function revokeStaffMember(staffUid: string): Promise<void> {
  const path = `${STAFF_COL}/${staffUid}`;
  try {
    await deleteDoc(doc(db, STAFF_COL, staffUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAccessRequests(): Promise<AccessRequest[]> {
  try {
    const q = query(collection(db, ACCESS_REQUESTS_COL), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AccessRequest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ACCESS_REQUESTS_COL);
  }
}

export async function fetchMyAccessRequest(uid: string): Promise<AccessRequest | null> {
  const path = `${ACCESS_REQUESTS_COL}/${uid}`;
  try {
    const snap = await getDoc(doc(db, ACCESS_REQUESTS_COL, uid));
    if (!snap.exists()) return null;
    return snap.data() as AccessRequest;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function submitAccessRequest(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('You must be signed in.');
  const path = `${ACCESS_REQUESTS_COL}/${user.uid}`;
  try {
    await setDoc(doc(db, ACCESS_REQUESTS_COL, user.uid), {
      uid: user.uid,
      displayName: clampStr(user.displayName || user.email.split('@')[0], FIELD_LIMITS.personNameMax),
      email: clampStr(user.email, 160),
      status: 'pending',
      requestedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function declineAccessRequest(uid: string, displayName: string): Promise<void> {
  const path = `${ACCESS_REQUESTS_COL}/${uid}`;
  try {
    await updateDoc(doc(db, ACCESS_REQUESTS_COL, uid), {
      status: 'declined',
      displayName: clampStr(displayName, FIELD_LIMITS.personNameMax),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export const SAMPLE_STUDENT_RECORDS: StudentFormInput[] = [
  {
    lrn: '114502190001',
    lastName: 'Alcaraz',
    firstName: 'Mark Angelo',
    middleName: 'Bautista',
    nameExtension: '',
    dateOfBirth: '2009-03-14',
    sex: 'Male',
    lastSchoolYear: '2024-2025',
    gradeLevel: 'Grade 10',
    sectionAttended: 'Rizal',
    status: 'Completed',
    remarks: 'Cabinet A · Folder 01',
  },
  {
    lrn: '114502190002',
    lastName: 'Belen',
    firstName: 'Clarisse Joy',
    middleName: 'Navarro',
    nameExtension: '',
    dateOfBirth: '2009-07-22',
    sex: 'Female',
    lastSchoolYear: '2024-2025',
    gradeLevel: 'Grade 10',
    sectionAttended: 'Rizal',
    status: 'Completed',
    remarks: 'Cabinet A · Folder 02',
  },
  {
    lrn: '114502190003',
    lastName: 'Castillo',
    firstName: 'Rafael',
    middleName: 'Mendoza',
    nameExtension: 'Jr.',
    dateOfBirth: '2008-11-05',
    sex: 'Male',
    lastSchoolYear: '2024-2025',
    gradeLevel: 'Grade 11',
    sectionAttended: 'STEM - Newton',
    status: 'Enrolled',
    remarks: 'SHS Permanent File 2025',
  },
  {
    lrn: '114502190004',
    lastName: 'Del Rosario',
    firstName: 'Bea Marie',
    middleName: 'Torres',
    nameExtension: '',
    dateOfBirth: '2007-02-19',
    sex: 'Female',
    lastSchoolYear: '2023-2024',
    gradeLevel: 'Grade 12',
    sectionAttended: 'HUMSS - Mabini',
    status: 'Graduated',
    remarks: 'Batch 2024 Archive Box 2',
  },
  {
    lrn: '114502190005',
    lastName: 'Esguerra',
    firstName: 'Joshua',
    middleName: 'Ramos',
    nameExtension: 'III',
    dateOfBirth: '2010-09-08',
    sex: 'Male',
    lastSchoolYear: '2024-2025',
    gradeLevel: 'Grade 9',
    sectionAttended: 'Sampaguita',
    status: 'Enrolled',
    remarks: '',
  },
  {
    lrn: '114502190006',
    lastName: 'Flores',
    firstName: 'Andrea',
    middleName: 'Villanueva',
    nameExtension: '',
    dateOfBirth: '2011-01-30',
    sex: 'Female',
    lastSchoolYear: '2024-2025',
    gradeLevel: 'Grade 8',
    sectionAttended: 'Narra',
    status: 'Enrolled',
    remarks: '',
  },
  {
    lrn: '114502190007',
    lastName: 'Garcia',
    firstName: 'Daniel',
    middleName: 'Soriano',
    nameExtension: '',
    dateOfBirth: '2012-06-11',
    sex: 'Male',
    lastSchoolYear: '2024-2025',
    gradeLevel: 'Grade 7',
    sectionAttended: 'Molave',
    status: 'Enrolled',
    remarks: 'Transferred from Tinawagan ES',
  },
  {
    lrn: '114502190008',
    lastName: 'Hernandez',
    firstName: 'Trisha Mae',
    middleName: 'Ocampo',
    nameExtension: '',
    dateOfBirth: '2007-12-27',
    sex: 'Female',
    lastSchoolYear: '2023-2024',
    gradeLevel: 'Grade 12',
    sectionAttended: 'ABM - Aquino',
    status: 'Graduated',
    remarks: 'Batch 2024 Archive Box 1',
  },
  {
    lrn: '114502190009',
    lastName: 'Ilagan',
    firstName: 'Paulo',
    middleName: 'C.',
    nameExtension: '',
    dateOfBirth: '2009-04-17',
    sex: 'Male',
    lastSchoolYear: '2022-2023',
    gradeLevel: 'Grade 8',
    sectionAttended: 'Yakal',
    status: 'Transferred Out',
    remarks: 'Form 137 released 2023-08-18',
  },
  {
    lrn: '114502190010',
    lastName: 'Javier',
    firstName: 'Sofia Nicole',
    middleName: 'Dizon',
    nameExtension: '',
    dateOfBirth: '2010-10-02',
    sex: 'Female',
    lastSchoolYear: '2024-2025',
    gradeLevel: 'Grade 9',
    sectionAttended: 'Sampaguita',
    status: 'Completed',
    remarks: '',
  },
];

export async function seedSampleRecords(existingIds: Set<string>): Promise<number> {
  const result = await batchImportStudents(
    SAMPLE_STUDENT_RECORDS,
    existingIds,
    'skip',
    'sample_records_tnhs.xlsx',
    0
  );
  return result.importedCount;
}
