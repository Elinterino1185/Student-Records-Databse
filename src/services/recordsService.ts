import {
  collection,
  collectionGroup,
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
  AuditAction,
  AuditEntityType,
  AuditLogEntry,
  DEFAULT_SCHOOL_CONFIG,
  DocumentCategory,
  DuplicateMode,
  FIELD_LIMITS,
  GradeEntry,
  GradeEntryInput,
  ImportLog,
  LOGO_DATA_URL_PATTERN,
  SchoolConfig,
  StaffMember,
  StaffRole,
  StudentFormInput,
  StudentRecord,
  SupportingDocument,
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
const AUDIT_LOGS_COL = 'auditLogs';
const STAFF_COL = 'staff';
const ACCESS_REQUESTS_COL = 'accessRequests';

function currentActorName(): string {
  const user = auth.currentUser;
  const raw = user?.displayName || user?.email || 'Registrar';
  return clampStr(raw, FIELD_LIMITS.personNameMax) || 'Registrar';
}

export async function writeAuditLog(
  action: AuditAction,
  entityType: AuditEntityType,
  entityId: string,
  entityLabel: string,
  summary: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = entityId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'unknown';
  const logId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, AUDIT_LOGS_COL, logId), {
      action,
      entityType,
      entityId: safeId,
      entityLabel: clampStr(entityLabel || safeId, 160) || safeId,
      summary: clampStr(summary || action, 300) || action,
      actorId: uid,
      actorName: currentActorName(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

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
      isDeleted: false,
      deletedAt: null,
      deletedBy: '',
      deletedByName: '',
      ownerId: uid,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, STUDENTS_COL, docId), payload);
    const label = `${input.lastName}, ${input.firstName}`.trim();
    await writeAuditLog(
      'record_created',
      'student',
      docId,
      label || docId,
      `Created permanent record for ${label || docId} (LRN ${docId}, ${input.gradeLevel}).`
    );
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
    const label = `${input.lastName}, ${input.firstName}`.trim();
    await writeAuditLog(
      'record_updated',
      'student',
      docId,
      label || docId,
      `Updated learner profile (${input.gradeLevel} · ${input.sectionAttended} · ${input.status}).`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function softDeleteStudentRecord(docId: string, label: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in to archive/delete records.');
  const path = `${STUDENTS_COL}/${docId}`;
  try {
    await updateDoc(doc(db, STUDENTS_COL, docId), {
      isDeleted: true,
      deletedAt: serverTimestamp(),
      deletedBy: uid,
      deletedByName: currentActorName(),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      'record_soft_deleted',
      'student',
      docId,
      label || docId,
      `Moved ${label || docId} (LRN ${docId}) to Soft-Deleted Records. Restorable from Audit Log.`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function softDeleteStudentsBatch(
  records: Array<{ id: string; label: string }>
): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in to remove records.');
  const chunkSize = 350;
  let updated = 0;
  try {
    for (let i = 0; i < records.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = records.slice(i, i + chunkSize);
      for (const rec of chunk) {
        batch.update(doc(db, STUDENTS_COL, rec.id), {
          isDeleted: true,
          deletedAt: serverTimestamp(),
          deletedBy: uid,
          deletedByName: currentActorName(),
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      updated += chunk.length;
    }
    if (records.length > 0) {
      await writeAuditLog(
        'record_soft_deleted',
        'student',
        records[0].id,
        `${records.length} learner record${records.length === 1 ? '' : 's'}`,
        `Soft-deleted ${records.length} selected learner record${records.length === 1 ? '' : 's'}.`
      );
    }
    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, STUDENTS_COL);
  }
}

export async function restoreStudentRecord(docId: string, label: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in to restore records.');
  const path = `${STUDENTS_COL}/${docId}`;
  try {
    await updateDoc(doc(db, STUDENTS_COL, docId), {
      isDeleted: false,
      deletedAt: null,
      deletedBy: '',
      deletedByName: '',
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      'record_restored',
      'student',
      docId,
      label || docId,
      `Restored ${label || docId} (LRN ${docId}) back to the active Student Records directory.`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function purgeStudentRecord(docId: string, label: string): Promise<void> {
  const path = `${STUDENTS_COL}/${docId}`;
  try {
    await deleteDoc(doc(db, STUDENTS_COL, docId));
    await writeAuditLog(
      'record_purged',
      'student',
      docId,
      label || docId,
      `Permanently purged ${label || docId} (LRN ${docId}) from Firestore.`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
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
            isDeleted: false,
            deletedAt: null,
            deletedBy: '',
            deletedByName: '',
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

    // Write import log + immutable audit log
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
      importedByName: currentActorName(),
      createdAt: serverTimestamp(),
    });

    await writeAuditLog(
      'batch_import',
      'import',
      logId,
      clampStr(fileName || 'upload.csv', 120),
      `Imported ${importedCount}, updated ${updatedCount}, skipped ${skippedCount} from ${fileName || 'upload.csv'}.`
    );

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
    await writeAuditLog(
      'config_updated',
      'config',
      CONFIG_DOC_ID,
      clampStr(config.schoolName || DEFAULT_SCHOOL_CONFIG.schoolName, 120),
      `Updated school letterhead and signatory settings (${config.schoolId || '302029'}).`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Transcript & Grades Subcollection
// ---------------------------------------------------------------------------

export async function fetchStudentGrades(studentId: string): Promise<GradeEntry[]> {
  const path = `${STUDENTS_COL}/${studentId}/grades`;
  try {
    const q = query(
      collection(db, STUDENTS_COL, studentId, 'grades'),
      orderBy('courseCode', 'asc'),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<GradeEntry, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveGradeEntry(
  studentId: string,
  studentLabel: string,
  input: GradeEntryInput,
  existingGradeId?: string
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in to manage grades.');
  const gradeId =
    existingGradeId ||
    `grd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `${STUDENTS_COL}/${studentId}/grades/${gradeId}`;

  const clean = {
    courseCode: clampStr(input.courseCode.trim().toUpperCase(), FIELD_LIMITS.courseCodeMax) || 'SUBJ',
    courseTitle: clampStr(input.courseTitle.trim(), FIELD_LIMITS.courseTitleMax) || 'Subject',
    schoolYear: clampStr(input.schoolYear.trim(), FIELD_LIMITS.lastSchoolYearMax) || '2025-2026',
    gradeLevel: clampStr(input.gradeLevel.trim(), FIELD_LIMITS.gradeLevelMax) || 'Grade 11',
    credits: Math.min(20, Math.max(0, Number(input.credits) || 0)),
    finalGrade: Math.min(100, Math.max(0, Number(input.finalGrade) || 0)),
    remarks: input.remarks,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingGradeId) {
      await updateDoc(doc(db, STUDENTS_COL, studentId, 'grades', gradeId), clean);
    } else {
      await setDoc(doc(db, STUDENTS_COL, studentId, 'grades', gradeId), {
        ...clean,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    await writeAuditLog(
      'transcript_saved',
      'grade',
      studentId,
      studentLabel || studentId,
      `${existingGradeId ? 'Updated' : 'Added'} ${clean.courseCode} (${clean.finalGrade}, ${clean.remarks}) for ${clean.schoolYear} · ${clean.gradeLevel}.`
    );
    return gradeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteGradeEntry(
  studentId: string,
  studentLabel: string,
  gradeId: string,
  courseLabel: string
): Promise<void> {
  const path = `${STUDENTS_COL}/${studentId}/grades/${gradeId}`;
  try {
    await deleteDoc(doc(db, STUDENTS_COL, studentId, 'grades', gradeId));
    await writeAuditLog(
      'transcript_deleted',
      'grade',
      studentId,
      studentLabel || studentId,
      `Removed grade entry ${courseLabel} from transcript.`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Supporting Documents Subcollection (SHA-256 metadata + versions)
// ---------------------------------------------------------------------------

export interface GlobalSupportingDocument extends SupportingDocument {
  studentId: string;
}

export async function fetchAllSupportingDocuments(
  maxDocs = 200
): Promise<GlobalSupportingDocument[]> {
  const path = 'documents (collection group)';
  try {
    const q = query(collectionGroup(db, 'documents'), limit(maxDocs));
    const snap = await getDocs(q);
    const list: GlobalSupportingDocument[] = snap.docs.map((d) => ({
      id: d.id,
      studentId: d.ref.parent.parent?.id || '',
      ...(d.data() as Omit<SupportingDocument, 'id'>),
    }));
    list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchStudentDocuments(studentId: string): Promise<SupportingDocument[]> {
  const path = `${STUDENTS_COL}/${studentId}/documents`;
  try {
    const q = query(
      collection(db, STUDENTS_COL, studentId, 'documents'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SupportingDocument, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSupportingDocument(
  studentId: string,
  studentLabel: string,
  meta: {
    id?: string;
    fileName: string;
    fileSizeBytes: number;
    mimeType: string;
    category: DocumentCategory;
    checksumSha256: string;
    version: string;
    versionNumber: number;
    notes: string;
  }
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in to upload documents.');
  const docId =
    meta.id || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `${STUDENTS_COL}/${studentId}/documents/${docId}`;
  const safeName = clampStr(meta.fileName || 'document.pdf', FIELD_LIMITS.fileNameMax) || 'document.pdf';

  try {
    await setDoc(doc(db, STUDENTS_COL, studentId, 'documents', docId), {
      fileName: safeName,
      fileSizeBytes: Math.min(52428800, Math.max(0, Math.round(meta.fileSizeBytes || 0))),
      mimeType: clampStr(meta.mimeType || 'application/octet-stream', 120) || 'application/octet-stream',
      category: meta.category,
      checksumSha256: meta.checksumSha256.toLowerCase().slice(0, 64).padEnd(64, '0'),
      version: clampStr(meta.version || 'v1.0', 16) || 'v1.0',
      versionNumber: Math.min(999, Math.max(1, Math.round(meta.versionNumber || 1))),
      notes: clampStr(meta.notes || '', FIELD_LIMITS.docNotesMax),
      ownerId: uid,
      uploadedByName: currentActorName(),
      createdAt: serverTimestamp(),
    });
    await writeAuditLog(
      'document_uploaded',
      'document',
      studentId,
      studentLabel || studentId,
      `Uploaded ${safeName} (${meta.category}, ${meta.version}, SHA-256 ${meta.checksumSha256.slice(0, 10)}…).`
    );
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSupportingDocument(
  studentId: string,
  studentLabel: string,
  docId: string,
  fileName: string
): Promise<void> {
  const path = `${STUDENTS_COL}/${studentId}/documents/${docId}`;
  try {
    await deleteDoc(doc(db, STUDENTS_COL, studentId, 'documents', docId));
    await writeAuditLog(
      'document_deleted',
      'document',
      studentId,
      studentLabel || studentId,
      `Removed document record ${fileName}.`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Immutable Audit Log
// ---------------------------------------------------------------------------

export async function fetchAuditLogs(maxDocs = 120): Promise<AuditLogEntry[]> {
  try {
    const q = query(
      collection(db, AUDIT_LOGS_COL),
      orderBy('createdAt', 'desc'),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AuditLogEntry, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, AUDIT_LOGS_COL);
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
