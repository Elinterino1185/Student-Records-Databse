import { StudentRecord } from '../types';
import { formatDisplayDate } from './studentHelpers';

export type SearchFieldOption =
  | 'all'
  | 'lrn'
  | 'name'
  | 'section'
  | 'schoolYear'
  | 'dateOfBirth'
  | 'remarks';

export const SEARCH_FIELD_OPTIONS: {
  value: SearchFieldOption;
  label: string;
  placeholder: string;
}[] = [
  {
    value: 'all',
    label: 'All Fields',
    placeholder: 'Type anything — name, LRN, file, grade, section, SY, status, or remarks...',
  },
  {
    value: 'lrn',
    label: 'LRN Only',
    placeholder: 'Enter 12-digit LRN or partial digits...',
  },
  {
    value: 'name',
    label: 'Learner Name',
    placeholder: 'Search by last, first, or middle name (any order)...',
  },
  {
    value: 'section',
    label: 'Grade / Section',
    placeholder: 'Search by grade level or section (e.g. Grade 10, Rizal)...',
  },
  {
    value: 'schoolYear',
    label: 'School Year',
    placeholder: 'Search by school year (e.g. 2024-2025 or 2024)...',
  },
  {
    value: 'dateOfBirth',
    label: 'Date of Birth',
    placeholder: 'Search by birthdate (e.g. 2008-05-14 or May 2008)...',
  },
  {
    value: 'remarks',
    label: 'Remarks / Cabinet',
    placeholder: 'Search by remarks, folder, or filing reference...',
  },
];

/**
 * Normalize text for forgiving search:
 * - strip diacritics/accents (e.g. Ñ -> n, é -> e)
 * - lowercase
 * - treat commas, slashes, hyphens, underscores, periods as separators
 * - collapse repeated whitespace
 */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[,/\\|;:()[\]{}]+/g, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compactAlphanumeric(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function tokenizeSearchQuery(query: string): string[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];
  return normalized.split(' ').filter(Boolean);
}

/**
 * Matches when EVERY token in query appears anywhere in haystack
 * (supports out-of-order words, accents, punctuation, and compact digit/LRN matching).
 */
export function matchesTextTokens(
  haystack: string | null | undefined,
  query: string
): boolean {
  const rawTrimmed = query.trim();
  if (!rawTrimmed) return true;

  const tokens = tokenizeSearchQuery(rawTrimmed);
  if (tokens.length === 0) return true;

  const normalizedHaystack = normalizeSearchText(haystack);
  const compactHaystack = compactAlphanumeric(haystack);
  const rawLower = (haystack || '').toLowerCase();

  return tokens.every((token) => {
    if (normalizedHaystack.includes(token)) return true;
    const compactToken = token.replace(/[^a-z0-9]/g, '');
    if (compactToken && compactHaystack.includes(compactToken)) return true;
    // Allow literal extension or punctuation queries like ".xlsx" or ".pdf"
    if (rawLower.includes(rawTrimmed.toLowerCase())) return true;
    return false;
  });
}

function buildStudentHaystack(student: StudentRecord, field: SearchFieldOption): string {
  const formattedDob = formatDisplayDate(student.dateOfBirth);
  const compactLrn = (student.lrn || '').replace(/\D/g, '');
  const compactSy = (student.lastSchoolYear || '').replace(/\D/g, '');
  const gradeShort = (student.gradeLevel || '').replace(/grade\s*/i, 'g');
  const fullNameVariants = `${student.lastName} ${student.firstName} ${student.middleName} ${student.nameExtension}`;

  switch (field) {
    case 'lrn':
      return `${student.lrn} ${compactLrn}`;
    case 'name':
      return fullNameVariants;
    case 'section':
      return `${student.gradeLevel} ${gradeShort} ${student.sectionAttended}`;
    case 'schoolYear':
      return `${student.lastSchoolYear} ${compactSy}`;
    case 'dateOfBirth':
      return `${student.dateOfBirth} ${formattedDob}`;
    case 'remarks':
      return student.remarks;
    case 'all':
    default:
      return `${student.lrn} ${compactLrn} ${fullNameVariants} ${student.sex} ${student.dateOfBirth} ${formattedDob} ${student.lastSchoolYear} ${compactSy} ${student.gradeLevel} ${gradeShort} ${student.sectionAttended} ${student.status} ${student.remarks} ${student.searchKey || ''}`;
  }
}

export function matchesStudentSearch(
  student: StudentRecord,
  query: string,
  field: SearchFieldOption = 'all'
): boolean {
  const q = query.trim();
  if (!q) return true;

  const haystack = buildStudentHaystack(student, field);
  const compactQuery = compactAlphanumeric(q);

  // Fast path: if the user types a contiguous LRN with hyphens/spaces like "1131-0112-0017"
  if (compactQuery.length >= 4 && /^\d+$/.test(compactQuery)) {
    const compactLrn = (student.lrn || '').replace(/\D/g, '');
    if (compactLrn.includes(compactQuery)) return true;
  }

  return matchesTextTokens(haystack, q);
}

/**
 * Simple relevance ranker so exact LRN and prefix name matches float to the top.
 */
export function rankStudentMatch(student: StudentRecord, query: string): number {
  const q = normalizeSearchText(query);
  if (!q) return 0;
  const compactQ = compactAlphanumeric(query);
  const lrn = (student.lrn || '').replace(/\D/g, '');
  const last = normalizeSearchText(student.lastName);
  const first = normalizeSearchText(student.firstName);

  if (compactQ && lrn === compactQ) return 100;
  if (compactQ && compactQ.length >= 3 && lrn.startsWith(compactQ)) return 85;
  if (last.startsWith(q) || first.startsWith(q)) return 75;
  if (`${last} ${first}`.startsWith(q) || `${first} ${last}`.startsWith(q)) return 70;
  if (compactQ && lrn.includes(compactQ)) return 60;
  if (last.includes(q) || first.includes(q)) return 50;
  return 10;
}
