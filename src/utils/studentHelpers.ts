import * as XLSX from 'xlsx';
import {
  DOB_PATTERN,
  FIELD_LIMITS,
  LRN_PATTERN,
  RecordStatus,
  SexOption,
  STATUS_OPTIONS,
  StudentFormInput,
  StudentRecord,
  ValidationResult,
} from '../types';

export function clampStr(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function sanitizeLrn(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[^a-zA-Z0-9-]/g, '')
    .slice(0, FIELD_LIMITS.lrnMax);
}

export function formatNamePart(raw: string): string {
  return String(raw ?? '').trim().replace(/\s+/g, ' ');
}

export function formatFullName(record: Pick<StudentFormInput, 'lastName' | 'firstName' | 'middleName' | 'nameExtension'>): string {
  const last = record.lastName.trim().toUpperCase();
  const first = record.firstName.trim();
  const middle = record.middleName.trim();
  const ext = record.nameExtension.trim();
  const parts = [first];
  if (middle) parts.push(middle);
  if (ext) parts.push(ext);
  return `${last}, ${parts.join(' ')}`;
}

export function buildSearchKey(input: StudentFormInput): string {
  return [
    input.lrn,
    input.lastName,
    input.firstName,
    input.middleName,
    input.nameExtension,
    input.lastSchoolYear,
    input.gradeLevel,
    input.sectionAttended,
    input.remarks,
  ]
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, FIELD_LIMITS.searchKeyMax);
}

export function normalizeSex(raw: string): SexOption {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'f' || v === 'female' || v === 'girl' || v === 'babae') return 'Female';
  return 'Male';
}

export function isValidSexInput(raw: string): boolean {
  const v = String(raw ?? '').trim().toLowerCase();
  return ['m', 'f', 'male', 'female', 'boy', 'girl', 'lalaki', 'babae'].includes(v);
}

export function normalizeGradeLevel(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/(?:grade|gr\.?|g|year)?\s*(\d{1,2})/i);
  if (match) {
    const num = Number(match[1]);
    if (num >= 7 && num <= 12) return `Grade ${num}`;
  }
  return clampStr(trimmed, FIELD_LIMITS.gradeLevelMax);
}

export function normalizeSchoolYear(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/^s\.?\s*y\.?\s*/i, '')
    .replace(/\s*[–—/]\s*/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ');
  return clampStr(cleaned, FIELD_LIMITS.lastSchoolYearMax);
}

export function normalizeStatus(raw: string): RecordStatus {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v.includes('grad')) return 'Graduated';
  if (v.includes('trans')) return 'Transferred Out';
  if (v.includes('drop') || v.includes('inactive')) return 'Dropped';
  if (v.includes('enroll') || v.includes('active')) return 'Enrolled';
  return 'Completed';
}

export function normalizeDateOfBirth(raw: string | number | Date | null | undefined): string {
  if (raw === null || raw === undefined || raw === '') return '';

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  const str = String(raw).trim();
  if (!str) return '';

  // Excel serial date number (e.g. 40213)
  if (/^\d{4,5}(\.\d+)?$/.test(str)) {
    const serial = Number(str);
    if (serial > 1000 && serial < 70000) {
      const utcDays = Math.floor(serial - 25569);
      const date = new Date(utcDays * 86400 * 1000);
      if (!Number.isNaN(date.getTime())) {
        const y = date.getUTCFullYear();
        const m = String(date.getUTCMonth() + 1).padStart(2, '0');
        const d = String(date.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    }
  }

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  // YYYY/MM/DD
  const ymdSlash = str.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (ymdSlash) {
    const [, y, m, d] = ymdSlash;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // MM/DD/YYYY or DD/MM/YYYY (default MM/DD/YYYY per Philippine DepEd SF1 standard)
  const mdy = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (mdy) {
    let part1 = Number(mdy[1]);
    let part2 = Number(mdy[2]);
    const year = mdy[3];
    if (part1 > 12 && part2 <= 12) {
      const tmp = part1;
      part1 = part2;
      part2 = tmp;
    }
    if (part1 >= 1 && part1 <= 12 && part2 >= 1 && part2 <= 31) {
      return `${year}-${String(part1).padStart(2, '0')}-${String(part2).padStart(2, '0')}`;
    }
  }

  // Natural language dates like "March 15, 2008" or "15 Mar 2008"
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    if (y >= 1950 && y <= 2035) {
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  return '';
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

export function formatTimestamp(ts?: { seconds: number; nanoseconds: number } | null): string {
  if (!ts) return '—';
  return new Date(ts.seconds * 1000).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function validateStudentInput(input: StudentFormInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (!input.lrn.trim()) {
    errors.lrn = 'Learner Information System (LRN) is required.';
  } else if (input.lrn.length > FIELD_LIMITS.lrnMax) {
    errors.lrn = `LRN must be ${FIELD_LIMITS.lrnMax} characters or fewer.`;
  } else if (!LRN_PATTERN.test(input.lrn)) {
    errors.lrn = 'LRN may only contain letters, numbers, and hyphens.';
  }

  if (!input.lastName.trim()) {
    errors.lastName = 'Last name is required.';
  } else if (input.lastName.length > FIELD_LIMITS.lastNameMax) {
    errors.lastName = `Last name must be ${FIELD_LIMITS.lastNameMax} characters or fewer.`;
  }

  if (!input.firstName.trim()) {
    errors.firstName = 'First name is required.';
  } else if (input.firstName.length > FIELD_LIMITS.firstNameMax) {
    errors.firstName = `First name must be ${FIELD_LIMITS.firstNameMax} characters or fewer.`;
  }

  if (input.middleName.length > FIELD_LIMITS.middleNameMax) {
    errors.middleName = `Middle name must be ${FIELD_LIMITS.middleNameMax} characters or fewer.`;
  }

  if (input.nameExtension.length > FIELD_LIMITS.nameExtensionMax) {
    errors.nameExtension = `Extension must be ${FIELD_LIMITS.nameExtensionMax} characters or fewer.`;
  }

  if (input.dateOfBirth && !DOB_PATTERN.test(input.dateOfBirth)) {
    errors.dateOfBirth = 'Use YYYY-MM-DD format.';
  }

  if (input.sex !== 'Male' && input.sex !== 'Female') {
    errors.sex = 'Select Male or Female.';
  }

  if (!input.lastSchoolYear.trim()) {
    errors.lastSchoolYear = 'Last school year is required.';
  } else if (input.lastSchoolYear.length > FIELD_LIMITS.lastSchoolYearMax) {
    errors.lastSchoolYear = `School year must be ${FIELD_LIMITS.lastSchoolYearMax} characters or fewer.`;
  }

  if (!input.gradeLevel.trim()) {
    errors.gradeLevel = 'Grade level is required.';
  } else if (input.gradeLevel.length > FIELD_LIMITS.gradeLevelMax) {
    errors.gradeLevel = `Grade level must be ${FIELD_LIMITS.gradeLevelMax} characters or fewer.`;
  }

  if (!input.sectionAttended.trim()) {
    errors.sectionAttended = 'Section attended is required.';
  } else if (input.sectionAttended.length > FIELD_LIMITS.sectionAttendedMax) {
    errors.sectionAttended = `Section must be ${FIELD_LIMITS.sectionAttendedMax} characters or fewer.`;
  }

  if (input.remarks.length > FIELD_LIMITS.remarksMax) {
    errors.remarks = `Remarks must be ${FIELD_LIMITS.remarksMax} characters or fewer.`;
  }

  if (!STATUS_OPTIONS.includes(input.status)) {
    errors.status = 'Invalid archive status.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function autoMapHeaders(headers: string[]): Record<keyof StudentFormInput, string> {
  const mapping: Record<keyof StudentFormInput, string> = {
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
  };

  const normalized = headers.map((h) => ({
    raw: h,
    clean: h.toLowerCase().replace(/[^a-z0-9]/g, ''),
    full: h.toLowerCase(),
  }));

  const findMatch = (patterns: RegExp[]): string => {
    for (const pat of patterns) {
      const hit = normalized.find(
        (item) =>
          (pat.test(item.clean) || pat.test(item.full)) &&
          !Object.values(mapping).includes(item.raw)
      );
      if (hit) return hit.raw;
    }
    return '';
  };

  mapping.lrn = findMatch([
    /^lrn$/,
    /learner.*ref/,
    /learner.*system/,
    /learner.*id/,
    /lis.*id/,
    /student.*id/,
    /id.*number/,
    /lrn/,
  ]);

  mapping.lastName = findMatch([
    /^lastname$/,
    /^surname$/,
    /^familyname$/,
    /^last$/,
    /last.*name/,
    /surname/,
    /family.*name/,
  ]);

  mapping.firstName = findMatch([
    /^firstname$/,
    /^givenname$/,
    /^first$/,
    /first.*name/,
    /given.*name/,
    /forename/,
  ]);

  mapping.middleName = findMatch([
    /^middlename$/,
    /^middleinitial$/,
    /^mi$/,
    /^middle$/,
    /middle.*name/,
    /middle.*initial/,
  ]);

  mapping.nameExtension = findMatch([
    /^nameextension$/,
    /^extension$/,
    /^ext$/,
    /^suffix$/,
    /name.*ext/,
    /extension/,
    /suffix/,
  ]);

  mapping.dateOfBirth = findMatch([
    /^dateofbirth$/,
    /^birthdate$/,
    /^dob$/,
    /^birthday$/,
    /^bday$/,
    /date.*birth/,
    /birth.*date/,
    /birthday/,
    /dob/,
  ]);

  mapping.sex = findMatch([
    /^sex$/,
    /^gender$/,
    /sex/,
    /gender/,
  ]);

  mapping.lastSchoolYear = findMatch([
    /^lastschoolyear$/,
    /^schoolyear$/,
    /^sy$/,
    /^school.*yr/,
    /last.*school.*year/,
    /school.*year/,
    /\bsy\b/,
  ]);

  mapping.gradeLevel = findMatch([
    /^gradelevel$/,
    /^grade$/,
    /^yearlevel$/,
    /^level$/,
    /grade.*level/,
    /year.*level/,
    /\bgrade\b/,
    /\byear\b/,
  ]);

  mapping.sectionAttended = findMatch([
    /^sectionattended$/,
    /^section$/,
    /^classsection$/,
    /section.*attended/,
    /class.*section/,
    /\bsection\b/,
  ]);

  mapping.status = findMatch([
    /^status$/,
    /record.*status/,
    /archive.*status/,
    /enrollment.*status/,
    /\bstatus\b/,
  ]);

  mapping.remarks = findMatch([
    /^remarks$/,
    /^notes$/,
    /^folder$/,
    /^cabinet$/,
    /^filing/,
    /remarks/,
    /notes/,
    /comment/,
  ]);

  return mapping;
}

export function studentsToExportRows(students: StudentRecord[]) {
  return students.map((s) => ({
    'Learner Information System (LRN)': s.lrn,
    'Last Name': s.lastName,
    'First Name': s.firstName,
    'Middle Name/Initial': s.middleName,
    'Name Extension': s.nameExtension,
    'Date of Birth': s.dateOfBirth,
    Sex: s.sex,
    'Last School Year': s.lastSchoolYear,
    'Grade Level': s.gradeLevel,
    'Section Attended': s.sectionAttended,
    Status: s.status,
    Remarks: s.remarks,
  }));
}

export function exportStudentsToCSV(students: StudentRecord[], fileName = 'TNHS_Student_Records.csv'): void {
  const rows = studentsToExportRows(students);
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(worksheet);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportStudentsToXLSX(students: StudentRecord[], fileName = 'TNHS_Student_Records.xlsx'): void {
  const rows = studentsToExportRows(students);
  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 24 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 10 },
    { wch: 16 },
    { wch: 12 },
    { wch: 18 },
    { wch: 16 },
    { wch: 28 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Permanent Records');
  XLSX.writeFile(workbook, fileName);
}

export function downloadImportTemplate(): void {
  const sampleRows = [
    {
      'Learner Information System (LRN)': '114502190001',
      'Last Name': 'Dela Cruz',
      'First Name': 'Juan',
      'Middle Name/Initial': 'Santos',
      'Name Extension': 'Jr.',
      'Date of Birth': '2008-05-14',
      Sex: 'Male',
      'Last School Year': '2024-2025',
      'Grade Level': 'Grade 10',
      'Section Attended': 'Rizal',
      Status: 'Completed',
      Remarks: 'Box 2025-A, Folder 14',
    },
    {
      'Learner Information System (LRN)': '114502190002',
      'Last Name': 'Reyes',
      'First Name': 'Maria Clara',
      'Middle Name/Initial': 'Bautista',
      'Name Extension': '',
      'Date of Birth': '2009-11-03',
      Sex: 'Female',
      'Last School Year': '2024-2025',
      'Grade Level': 'Grade 9',
      'Section Attended': 'Sampaguita',
      Status: 'Enrolled',
      Remarks: '',
    },
  ];
  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  worksheet['!cols'] = [
    { wch: 26 }, { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 14 },
    { wch: 14 }, { wch: 8 }, { wch: 16 }, { wch: 12 }, { wch: 18 }, { wch: 14 }, { wch: 24 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'TNHS Template');
  XLSX.writeFile(workbook, 'TNHS_Records_Import_Template.xlsx');
}

export function gradeSortValue(grade: string): number {
  const match = grade.match(/\d+/);
  return match ? Number(match[0]) : 99;
}
