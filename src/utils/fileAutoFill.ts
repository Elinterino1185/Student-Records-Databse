import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { StudentFormInput } from '../types';
import {
  autoMapHeaders,
  formatNamePart,
  normalizeDateOfBirth,
  normalizeGradeLevel,
  normalizeSchoolYear,
  normalizeSex,
  normalizeStatus,
  sanitizeLrn,
} from './studentHelpers';
import { parsePdfStudentRecords, splitCombinedName } from './pdfParser';

export interface SmartGridResult {
  rows: Record<string, string>[];
  metadata: {
    schoolYear: string;
    gradeLevel: string;
    section: string;
  };
}

export interface AutoFillStudentResult {
  partial: Partial<StudentFormInput>;
  filledFields: number;
  totalRowsInFile: number;
  sourceName: string;
  warning?: string;
}

const HEADER_MATCH_TERMS = [
  'lrn',
  'learner',
  'last name',
  'surname',
  'first name',
  'given name',
  'middle',
  'name',
  'birth',
  'dob',
  'sex',
  'gender',
  'school year',
  'grade',
  'section',
  'remarks',
];

const MAX_SHEET_ROWS = 5000;
const MAX_SHEET_COLS = 60;
const MAX_PROFILE_SCAN_ROWS = 250;

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return normalizeDateOfBirth(val);
  }
  try {
    return String(val).trim();
  } catch {
    return '';
  }
}

export function readWorkbookSafe(buffer: ArrayBuffer): XLSX.WorkBook {
  return XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    sheetStubs: false,
  });
}

function getSafeSheetRange(sheet: XLSX.WorkSheet): XLSX.Range | null {
  const ref = sheet?.['!ref'];
  if (!ref || typeof ref !== 'string') return null;
  let range: XLSX.Range;
  try {
    range = XLSX.utils.decode_range(ref);
  } catch {
    return null;
  }
  if (
    !Number.isFinite(range.s.r) ||
    !Number.isFinite(range.e.r) ||
    !Number.isFinite(range.s.c) ||
    !Number.isFinite(range.e.c) ||
    range.e.r < range.s.r ||
    range.e.c < range.s.c
  ) {
    return null;
  }
  return {
    s: { r: range.s.r, c: range.s.c },
    e: {
      r: Math.min(range.e.r, range.s.r + MAX_SHEET_ROWS - 1),
      c: Math.min(range.e.c, range.s.c + MAX_SHEET_COLS - 1),
    },
  };
}

function readSheetGridSafe(sheet: XLSX.WorkSheet): unknown[][] {
  const clampedRange = getSafeSheetRange(sheet);
  if (!clampedRange) return [];
  const rawGrid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
    range: clampedRange,
    blankrows: false,
  });
  return Array.isArray(rawGrid) ? rawGrid.slice(0, MAX_SHEET_ROWS) : [];
}

export function inferMetadataFromPath(relativePath: string): {
  schoolYear: string;
  gradeLevel: string;
} {
  const normalized = relativePath.replace(/\\/g, ' ');
  const syMatch = normalized.match(/\b(20\d{2})\s*[-–]\s*(20\d{2})\b/);
  const gradeMatch = normalized.match(/\b(?:grade|gr\.?|g)\s*[-_]?\s*(7|8|9|10|11|12)\b/i);
  return {
    schoolYear: syMatch ? `${syMatch[1]}-${syMatch[2]}` : '',
    gradeLevel: gradeMatch ? `Grade ${gradeMatch[1]}` : '',
  };
}

export function parseStudentInfoFromFilename(fileName: string): {
  lrn: string;
  lastName: string;
  firstName: string;
  middleName: string;
} {
  const baseName = fileName.replace(/\.[^/.]+$/, '');
  const lrnMatch = baseName.match(/\b(\d{12})\b/);
  const lrn = lrnMatch ? lrnMatch[1] : '';

  const namePart = baseName
    .replace(/\b\d{12}\b/g, '')
    .replace(/^[-_\s()\[\]]+|[-_\s()\[\]]+$/g, '');

  let lastName = '';
  let firstName = '';
  let middleName = '';

  if (namePart.includes(',')) {
    const parts = namePart.split(',');
    lastName = formatNamePart(parts[0]);
    const rest = formatNamePart(parts.slice(1).join(' '));
    const restParts = rest.split(/\s+/);
    if (restParts.length > 0) firstName = restParts[0];
    if (restParts.length > 1) middleName = restParts.slice(1).join(' ');
  } else if (namePart) {
    const parts = namePart.split(/\s+/);
    if (parts.length >= 2) {
      lastName = formatNamePart(parts[parts.length - 1]);
      firstName = formatNamePart(parts.slice(0, parts.length - 1).join(' '));
    } else {
      firstName = formatNamePart(namePart);
    }
  }

  return { lrn, lastName, firstName, middleName };
}

function extractPreambleMetadata(rows: unknown[][], maxScanRows: number): {
  schoolYear: string;
  gradeLevel: string;
  section: string;
} {
  let schoolYear = '';
  let gradeLevel = '';
  let section = '';

  const limit = Math.min(rows.length, maxScanRows);
  for (let r = 0; r < limit; r++) {
    const lineText = (rows[r] || []).map(cellToString).filter(Boolean).join(' ');
    if (!lineText) continue;

    if (!schoolYear) {
      const syMatch =
        lineText.match(/(?:School\s*Year|S\.?\s*Y\.?)[:\s-]*(\d{4}\s*[-–]\s*\d{4})/i) ||
        lineText.match(/\b(20\d{2}\s*[-–]\s*20\d{2})\b/);
      if (syMatch) schoolYear = normalizeSchoolYear(syMatch[1]);
    }

    if (!gradeLevel) {
      const gMatch = lineText.match(
        /(?:Grade\s*Level|Year\s*Level|Grade)[:\s-]*(?:Grade\s*)?(\b(?:7|8|9|10|11|12)\b)/i
      );
      if (gMatch) gradeLevel = normalizeGradeLevel(gMatch[1]);
    }

    if (!section) {
      const secMatch = lineText.match(
        /Section[:\s-]+([A-Za-z0-9][A-Za-z0-9\s\-&'.]{1,40}?)(?=\s+(?:School\s*Year|Grade|Track|Strand|Adviser|S\.Y\.|$)|$)/i
      );
      if (secMatch) section = secMatch[1].trim();
    }
  }

  return { schoolYear, gradeLevel, section };
}

function findBestHeaderRowIndex(grid: unknown[][]): number {
  let bestIdx = 0;
  let bestScore = -1;
  const maxRows = Math.min(grid.length, 25);

  for (let r = 0; r < maxRows; r++) {
    const cells = (grid[r] || []).map(cellToString).filter(Boolean);
    if (cells.length < 2) continue;

    let score = 0;
    const joined = cells.join(' ').toLowerCase();
    // Skip rows that already look like student data containing 12-digit LRNs
    if (/\b\d{12}\b/.test(joined)) continue;

    for (const cell of cells) {
      const lower = cell.toLowerCase();
      if (HEADER_MATCH_TERMS.some((term) => lower.includes(term))) {
        score++;
      }
    }

    if (joined.includes('lrn')) score += 1.5;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }

  return bestScore >= 2 ? bestIdx : 0;
}

function detectSexSubheaderRow(cells: string[]): 'Male' | 'Female' | null {
  const nonEmpty = cells.filter(Boolean);
  if (nonEmpty.length === 0 || nonEmpty.length > 2) return null;
  const clean = nonEmpty[0].toUpperCase().replace(/[^A-Z]/g, '');
  if (clean === 'MALE' || clean === 'BOYS') return 'Male';
  if (clean === 'FEMALE' || clean === 'GIRLS') return 'Female';
  return null;
}

function isSummaryOrFooterRow(cells: string[]): boolean {
  const text = cells.filter(Boolean).join(' ').toLowerCase();
  if (!text) return true;
  return (
    text.startsWith('total male') ||
    text.startsWith('total female') ||
    text.startsWith('combined total') ||
    text.startsWith('prepared by') ||
    text.startsWith('certified correct') ||
    text.startsWith('noted by')
  );
}

/**
 * Reads any 2D spreadsheet/CSV grid, locates the true table header row (skipping
 * DepEd banner rows), preserves SF1 MALE/FEMALE subheaders, splits combined names,
 * and fills missing School Year / Grade / Section from preamble/folder hints.
 */
export function extractTableFromGrid(
  grid: unknown[][],
  pathHints?: { schoolYear?: string; gradeLevel?: string }
): SmartGridResult {
  if (grid.length === 0) {
    return { rows: [], metadata: { schoolYear: '', gradeLevel: '', section: '' } };
  }

  const headerIdx = findBestHeaderRowIndex(grid);
  const preamble = extractPreambleMetadata(grid, Math.max(headerIdx, 12));
  const effectiveMeta = {
    schoolYear: preamble.schoolYear || pathHints?.schoolYear || '',
    gradeLevel: preamble.gradeLevel || pathHints?.gradeLevel || '',
    section: preamble.section || '',
  };

  const maxColsDetected = Math.min(
    MAX_SHEET_COLS,
    grid.reduce((max, row) => Math.max(max, Array.isArray(row) ? row.length : 0), 0)
  );
  const headerSource = Array.isArray(grid[headerIdx]) ? grid[headerIdx] : [];
  const colIndices: number[] = [];
  for (let c = 0; c < maxColsDetected; c++) {
    const hasHeader = cellToString(headerSource[c]) !== '';
    if (hasHeader) {
      colIndices.push(c);
      continue;
    }
    let hasSampleData = false;
    const scanLimit = Math.min(grid.length, headerIdx + 30);
    for (let r = headerIdx + 1; r < scanLimit; r++) {
      if (cellToString(grid[r]?.[c]) !== '') {
        hasSampleData = true;
        break;
      }
    }
    if (hasSampleData) colIndices.push(c);
  }
  if (colIndices.length === 0) {
    return { rows: [], metadata: effectiveMeta };
  }

  const rawHeaders = colIndices.map((colIdx) => {
    const label = cellToString(headerSource[colIdx]);
    return label || `Column_${colIdx + 1}`;
  });

  // Deduplicate header labels cleanly
  const seenHeaderCounts = new Map<string, number>();
  const uniqueHeaders = rawHeaders.map((h) => {
    const count = seenHeaderCounts.get(h) ?? 0;
    seenHeaderCounts.set(h, count + 1);
    return count === 0 ? h : `${h} (${count + 1})`;
  });

  const hasSeparateNameCols = uniqueHeaders.some((h) => /last\s*name|surname/i.test(h));
  const combinedNameKey = uniqueHeaders.find(
    (h) =>
      /^(learner'?s?\s*)?(full\s*)?name/i.test(h.trim()) ||
      (/name/i.test(h) && !/last|first|middle|ext|parent|guardian|adviser|school/i.test(h))
  );

  const outputRows: Record<string, string>[] = [];
  let currentSexContext: 'Male' | 'Female' | null = null;

  for (let r = headerIdx + 1; r < grid.length; r++) {
    const rawCells = Array.isArray(grid[r]) ? grid[r] : [];
    const strCells = colIndices.map((colIdx) => cellToString(rawCells[colIdx]));

    if (strCells.every((c) => c === '')) continue;

    const sexDiv = detectSexSubheaderRow(strCells);
    if (sexDiv) {
      currentSexContext = sexDiv;
      continue;
    }

    if (isSummaryOrFooterRow(strCells)) continue;

    const row: Record<string, string> = {};
    uniqueHeaders.forEach((h, idx) => {
      if (!/^Column_\d+$/.test(h) || strCells[idx]) {
        row[h] = strCells[idx];
      }
    });

    if (!hasSeparateNameCols && combinedNameKey && row[combinedNameKey]) {
      const split = splitCombinedName(row[combinedNameKey]);
      row['Last Name'] = split.lastName;
      row['First Name'] = split.firstName;
      row['Middle Name'] = split.middleName;
      if (split.nameExtension) row['Name Extension'] = split.nameExtension;
    }

    const keys = Object.keys(row);
    const hasSexVal = keys.some((k) => /sex|gender/i.test(k) && row[k]);
    if (!hasSexVal && currentSexContext) {
      row['Sex'] = currentSexContext;
    }

    if (effectiveMeta.schoolYear) {
      const syKey = keys.find((k) => /school\s*year|\bsy\b/i.test(k));
      if (!syKey) row['School Year'] = effectiveMeta.schoolYear;
      else if (!row[syKey]) row[syKey] = effectiveMeta.schoolYear;
    }

    if (effectiveMeta.gradeLevel) {
      const gradeKey = keys.find((k) => /grade|year\s*level/i.test(k));
      if (!gradeKey) row['Grade Level'] = effectiveMeta.gradeLevel;
      else if (!row[gradeKey]) row[gradeKey] = effectiveMeta.gradeLevel;
    }

    if (effectiveMeta.section) {
      const secKey = keys.find((k) => /section/i.test(k));
      if (!secKey) row['Section'] = effectiveMeta.section;
      else if (!row[secKey]) row[secKey] = effectiveMeta.section;
    }

    outputRows.push(row);
  }

  return { rows: outputRows, metadata: effectiveMeta };
}

export async function parseCsvOrTsvSmart(
  file: File,
  pathHints?: { schoolYear?: string; gradeLevel?: string }
): Promise<SmartGridResult> {
  const text = await file.text();
  const parsed = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: true,
    preview: MAX_SHEET_ROWS,
  });
  const grid = Array.isArray(parsed.data) ? parsed.data : [];
  const table = extractTableFromGrid(grid, pathHints);
  let rows = table.rows;
  if (rows.length === 0) {
    const profileRow = extractProfileFromKeyValueGrid(grid, pathHints);
    if (profileRow) rows = [profileRow];
  }

  const fileInfo = parseStudentInfoFromFilename(file.name);
  if (rows.length === 0 && (fileInfo.lrn || fileInfo.lastName || fileInfo.firstName)) {
    rows = [{
      'LRN': fileInfo.lrn,
      'Last Name': fileInfo.lastName,
      'First Name': fileInfo.firstName,
      'Middle Name': fileInfo.middleName,
      'Sex': 'Male',
      'Last School Year': table.metadata.schoolYear || pathHints?.schoolYear || '2024-2025',
      'Grade Level': table.metadata.gradeLevel || pathHints?.gradeLevel || 'Grade 10',
      'Section Attended': table.metadata.section || 'Rizal',
      'Status': 'Completed',
    }];
  } else if (rows.length > 0) {
    rows = rows.map((r) => {
      const next = { ...r };
      const lrnKey = Object.keys(next).find((k) => /lrn/i.test(k));
      const lastKey = Object.keys(next).find((k) => /last\s*name|surname/i.test(k));
      const firstKey = Object.keys(next).find((k) => /first\s*name|given/i.test(k));

      if ((!lrnKey || !next[lrnKey]) && fileInfo.lrn) next['LRN'] = fileInfo.lrn;
      if ((!lastKey || !next[lastKey]) && fileInfo.lastName) next['Last Name'] = fileInfo.lastName;
      if ((!firstKey || !next[firstKey]) && fileInfo.firstName) next['First Name'] = fileInfo.firstName;
      return next;
    });
  }

  return {
    rows,
    metadata: {
      schoolYear: rows[0]?.['Last School Year'] || table.metadata.schoolYear || pathHints?.schoolYear || '',
      gradeLevel: rows[0]?.['Grade Level'] || table.metadata.gradeLevel || pathHints?.gradeLevel || '',
      section: rows[0]?.['Section Attended'] || table.metadata.section || '',
    },
  };
}

export function parseWorkbookSheetSmart(
  sheet: XLSX.WorkSheet,
  pathHints?: { schoolYear?: string; gradeLevel?: string },
  fileName?: string
): SmartGridResult {
  const grid = readSheetGridSafe(sheet);
  const table = extractTableFromGrid(grid, pathHints);
  let rows = table.rows;
  if (rows.length === 0) {
    const profileRow = extractProfileFromKeyValueGrid(grid, pathHints);
    if (profileRow) rows = [profileRow];
  }

  if (fileName) {
    const fileInfo = parseStudentInfoFromFilename(fileName);
    if (rows.length === 0 && (fileInfo.lrn || fileInfo.lastName || fileInfo.firstName)) {
      rows = [{
        'LRN': fileInfo.lrn,
        'Last Name': fileInfo.lastName,
        'First Name': fileInfo.firstName,
        'Middle Name': fileInfo.middleName,
        'Sex': 'Male',
        'Last School Year': table.metadata.schoolYear || pathHints?.schoolYear || '2024-2025',
        'Grade Level': table.metadata.gradeLevel || pathHints?.gradeLevel || 'Grade 10',
        'Section Attended': table.metadata.section || 'Rizal',
        'Status': 'Completed',
      }];
    } else if (rows.length > 0) {
      rows = rows.map((r) => {
        const next = { ...r };
        const lrnKey = Object.keys(next).find((k) => /lrn/i.test(k));
        const lastKey = Object.keys(next).find((k) => /last\s*name|surname/i.test(k));
        const firstKey = Object.keys(next).find((k) => /first\s*name|given/i.test(k));

        if ((!lrnKey || !next[lrnKey]) && fileInfo.lrn) next['LRN'] = fileInfo.lrn;
        if ((!lastKey || !next[lastKey]) && fileInfo.lastName) next['Last Name'] = fileInfo.lastName;
        if ((!firstKey || !next[firstKey]) && fileInfo.firstName) next['First Name'] = fileInfo.firstName;
        return next;
      });
    }
  }

  return {
    rows,
    metadata: {
      schoolYear: rows[0]?.['Last School Year'] || table.metadata.schoolYear || pathHints?.schoolYear || '',
      gradeLevel: rows[0]?.['Grade Level'] || table.metadata.gradeLevel || pathHints?.gradeLevel || '',
      section: rows[0]?.['Section Attended'] || table.metadata.section || '',
    },
  };
}

export function mapRawRowToPartialStudent(
  raw: Record<string, string>,
  mapping: Record<keyof StudentFormInput, string>
): Partial<StudentFormInput> {
  const get = (key: keyof StudentFormInput) => {
    const col = mapping[key];
    return col ? String(raw[col] ?? '').trim() : '';
  };

  const out: Partial<StudentFormInput> = {};
  const lrn = sanitizeLrn(get('lrn'));
  if (lrn) out.lrn = lrn;

  const lastName = formatNamePart(get('lastName'));
  if (lastName) out.lastName = lastName;

  const firstName = formatNamePart(get('firstName'));
  if (firstName) out.firstName = firstName;

  const middleName = formatNamePart(get('middleName'));
  if (middleName) out.middleName = middleName;

  const nameExtension = formatNamePart(get('nameExtension'));
  if (nameExtension) out.nameExtension = nameExtension;

  const dob = normalizeDateOfBirth(get('dateOfBirth'));
  if (dob) out.dateOfBirth = dob;

  const rawSex = get('sex');
  if (rawSex) out.sex = normalizeSex(rawSex);

  const sy = normalizeSchoolYear(get('lastSchoolYear'));
  if (sy) out.lastSchoolYear = sy;

  const grade = normalizeGradeLevel(get('gradeLevel'));
  if (grade) out.gradeLevel = grade;

  const section = formatNamePart(get('sectionAttended'));
  if (section) out.sectionAttended = section;

  const rawStatus = get('status');
  if (rawStatus) out.status = normalizeStatus(rawStatus);

  const remarks = get('remarks');
  if (remarks) out.remarks = remarks;

  return out;
}

export async function extractSingleLearnerFromFile(
  file: File
): Promise<AutoFillStudentResult> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const pathHints = inferMetadataFromPath(file.name);
  let candidateRows: Record<string, string>[] = [];

  if (ext === 'pdf') {
    const parsed = await parsePdfStudentRecords(file);
    if (parsed.rawTextLength === 0) {
      throw new Error(
        `"${file.name}" appears to be a scanned image PDF without selectable text.`
      );
    }
    candidateRows = parsed.rows;
  } else if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
    const parsed = await parseCsvOrTsvSmart(file, pathHints);
    candidateRows = parsed.rows;
    if (candidateRows.length === 0) {
      const text = await file.text();
      const rawGrid = Papa.parse<string[]>(text, { header: false }).data;
      const profileRow = extractProfileFromKeyValueGrid(rawGrid, pathHints);
      if (profileRow) candidateRows = [profileRow];
    }
  } else if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
    const buffer = await file.arrayBuffer();
    const wb = readWorkbookSafe(buffer);
    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      if (!sheet) continue;
      const parsed = parseWorkbookSheetSmart(sheet, pathHints);
      if (parsed.rows.length > 0) {
        candidateRows = parsed.rows;
        break;
      }
    }
    if (candidateRows.length === 0) {
      for (const sheetName of wb.SheetNames) {
        const sheet = wb.Sheets[sheetName];
        if (!sheet) continue;
        const grid = readSheetGridSafe(sheet);
        const profileRow = extractProfileFromKeyValueGrid(grid, pathHints);
        if (profileRow) {
          candidateRows = [profileRow];
          break;
        }
      }
    }
  } else {
    throw new Error('Unsupported file type. Upload a PDF, Excel (.xlsx/.xls), CSV, or TSV file.');
  }

  if (candidateRows.length === 0) {
    throw new Error(`No student fields could be recognized inside "${file.name}".`);
  }

  const headers = Array.from(new Set(candidateRows.flatMap((r) => Object.keys(r))));
  const mapping = autoMapHeaders(headers);

  // Pick the richest extracted row (prefers one with LRN + Name)
  let bestPartial: Partial<StudentFormInput> = {};
  let bestCount = -1;

  for (const row of candidateRows.slice(0, 10)) {
    const partial = mapRawRowToPartialStudent(row, mapping);
    const count = Object.values(partial).filter((v) => Boolean(v)).length;
    if (count > bestCount) {
      bestCount = count;
      bestPartial = partial;
    }
  }

  return {
    partial: bestPartial,
    filledFields: Math.max(0, bestCount),
    totalRowsInFile: candidateRows.length,
    sourceName: file.name,
    warning:
      candidateRows.length > 1
        ? `Found ${candidateRows.length} learners in "${file.name}" — auto-filled the first record. Use Import Files to batch-upload all rows.`
        : undefined,
  };
}

function extractProfileFromKeyValueGrid(
  grid: unknown[][],
  pathHints?: { schoolYear?: string; gradeLevel?: string }
): Record<string, string> | null {
  const scanGrid = grid.slice(0, MAX_PROFILE_SCAN_ROWS);
  const rowTexts = scanGrid
    .map((r) => (Array.isArray(r) ? r.slice(0, 30) : []).map(cellToString).filter(Boolean).join(' '))
    .filter(Boolean);
  const fullText = rowTexts.join('\n');
  if (!fullText.trim()) return null;

  const findAdjacentOrInlineValue = (labelPattern: RegExp): string => {
    for (let r = 0; r < scanGrid.length; r++) {
      const row = Array.isArray(scanGrid[r]) ? scanGrid[r].slice(0, 30) : [];
      const cells = row.map(cellToString);
      for (let c = 0; c < cells.length; c++) {
        const cell = cells[c];
        if (!cell) continue;
        if (labelPattern.test(cell)) {
          const inlineMatch = cell.match(/[:]\s*(.+)$/);
          if (inlineMatch && inlineMatch[1].trim()) return inlineMatch[1].trim();
          // Look right along the same row for next non-empty cell
          for (let nc = c + 1; nc < Math.min(c + 5, cells.length); nc++) {
            if (cells[nc]) return cells[nc];
          }
          // Look one cell directly below (common in Form 137 Excel templates)
          const below = cellToString(scanGrid[r + 1]?.[c]);
          if (below) return below;
        }
      }
    }
    return '';
  };

  const lrnRaw =
    findAdjacentOrInlineValue(/^(?:learner(?:'s)?\s*reference\s*number|lrn)\b/i) ||
    (fullText.match(/\b(\d{12})\b/)?.[1] ?? '');
  const lrn = sanitizeLrn(lrnRaw);

  let lastName = findAdjacentOrInlineValue(/^last\s*name\b/i);
  let firstName = findAdjacentOrInlineValue(/^first\s*name\b/i);
  let middleName = findAdjacentOrInlineValue(/^middle\s*name/i);
  let nameExtension = findAdjacentOrInlineValue(/^(?:name\s*extension|ext\.?)\b/i);

  if (!lastName && !firstName) {
    const combined = findAdjacentOrInlineValue(
      /^(?:name\s*of\s*learner|learner(?:'s)?\s*name|student\s*name|name)\b/i
    );
    if (combined) {
      const split = splitCombinedName(combined);
      lastName = split.lastName;
      firstName = split.firstName;
      middleName = split.middleName;
      if (!nameExtension) nameExtension = split.nameExtension;
    }
  }

  const dob = normalizeDateOfBirth(
    findAdjacentOrInlineValue(/^(?:date\s*of\s*birth|birthdate|birth\s*date|dob)\b/i)
  );
  const sexRaw = findAdjacentOrInlineValue(/^(?:sex|gender)\b/i);
  const sex = sexRaw ? normalizeSex(sexRaw) : '';
  const syRaw =
    findAdjacentOrInlineValue(/^(?:last\s*)?(?:school\s*year|s\.?\s*y\.?)\b/i) ||
    (fullText.match(/\b(20\d{2}\s*[-–]\s*20\d{2})\b/)?.[1] ?? '') ||
    pathHints?.schoolYear ||
    '';
  const gradeRaw =
    findAdjacentOrInlineValue(/^(?:grade\s*level|year\s*level|grade)\b/i) ||
    (fullText.match(/\b(?:Grade|Gr\.?)\s*(7|8|9|10|11|12)\b/i)?.[0] ?? '') ||
    pathHints?.gradeLevel ||
    '';
  const section = findAdjacentOrInlineValue(/^section\b/i);

  if (!lrn && !lastName && !firstName) return null;

  return {
    LRN: lrn,
    'Last Name': lastName,
    'First Name': firstName,
    'Middle Name': middleName,
    'Name Extension': nameExtension,
    'Date of Birth': dob,
    Sex: sex,
    'Last School Year': syRaw ? normalizeSchoolYear(syRaw) : '',
    'Grade Level': gradeRaw ? normalizeGradeLevel(gradeRaw) : '',
    'Section Attended': section,
  };
}
