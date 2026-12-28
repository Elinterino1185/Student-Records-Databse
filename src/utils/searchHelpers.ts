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
    placeholder: 'Search by LRN, last name, first name, section, or school year...',
  },
  {
    value: 'lrn',
    label: 'LRN Only',
    placeholder: 'Enter 12-digit LRN or partial LRN...',
  },
  {
    value: 'name',
    label: 'Learner Name',
    placeholder: 'Search by last name, first name, or middle name...',
  },
  {
    value: 'section',
    label: 'Grade / Section',
    placeholder: 'Search by grade level or section name...',
  },
  {
    value: 'schoolYear',
    label: 'School Year',
    placeholder: 'Search by school year (e.g. 2024-2025)...',
  },
  {
    value: 'dateOfBirth',
    label: 'Date of Birth',
    placeholder: 'Search by birthdate (e.g. 2008-05-14 or May 14, 2008)...',
  },
  {
    value: 'remarks',
    label: 'Remarks / Cabinet',
    placeholder: 'Search by remarks, folder, or filing reference...',
  },
];

export function matchesStudentSearch(
  student: StudentRecord,
  query: string,
  field: SearchFieldOption = 'all'
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  let haystack = '';
  switch (field) {
    case 'lrn':
      haystack = student.lrn;
      break;
    case 'name':
      haystack = `${student.lastName} ${student.firstName} ${student.middleName} ${student.nameExtension}`;
      break;
    case 'section':
      haystack = `${student.gradeLevel} ${student.sectionAttended}`;
      break;
    case 'schoolYear':
      haystack = student.lastSchoolYear;
      break;
    case 'dateOfBirth':
      haystack = `${student.dateOfBirth} ${formatDisplayDate(student.dateOfBirth)}`;
      break;
    case 'remarks':
      haystack = student.remarks;
      break;
    case 'all':
    default:
      haystack = `${student.lrn} ${student.lastName} ${student.firstName} ${student.middleName} ${student.nameExtension} ${student.dateOfBirth} ${formatDisplayDate(student.dateOfBirth)} ${student.lastSchoolYear} ${student.gradeLevel} ${student.sectionAttended} ${student.status} ${student.remarks}`;
      break;
  }

  const normalized = haystack.toLowerCase();
  return tokens.every((token) => normalized.includes(token));
}
