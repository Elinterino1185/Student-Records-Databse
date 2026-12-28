import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  normalizeDateOfBirth,
  normalizeGradeLevel,
  normalizeSchoolYear,
  sanitizeLrn,
} from './studentHelpers';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PositionedItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

interface TextLine {
  y: number;
  items: PositionedItem[];
  text: string;
}

interface HeaderColumn {
  name: string;
  xStart: number;
  xEnd: number;
  xCenter: number;
}

export interface PdfMetadata {
  schoolYear: string;
  gradeLevel: string;
  section: string;
  pageCount: number;
}

export interface PdfParseResult {
  rows: Record<string, string>[];
  metadata: PdfMetadata;
  rawTextLength: number;
}

const NAME_EXTENSIONS = new Set([
  'jr',
  'jr.',
  'sr',
  'sr.',
  'ii',
  'iii',
  'iv',
  'v',
  'vi',
]);

export function splitCombinedName(fullName: string): {
  lastName: string;
  firstName: string;
  middleName: string;
  nameExtension: string;
} {
  const cleaned = fullName.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { lastName: '', firstName: '', middleName: '', nameExtension: '' };
  }

  let nameExtension = '';
  let working = cleaned;

  // Extract trailing extension like ", Jr." or " III"
  const extMatch = working.match(/(?:,?\s+)(Jr\.?|Sr\.?|II|III|IV|V|VI)$/i);
  if (extMatch) {
    nameExtension = extMatch[1];
    working = working.slice(0, extMatch.index).trim().replace(/,$/, '').trim();
  }

  // Format 1: "LAST NAME, FIRST NAME MIDDLE NAME"
  if (working.includes(',')) {
    const [lastPart, restPart = ''] = working.split(',').map((s) => s.trim());
    const restTokens = restPart.split(/\s+/).filter(Boolean);
    let firstName = '';
    let middleName = '';

    if (restTokens.length === 1) {
      firstName = restTokens[0];
    } else if (restTokens.length >= 2) {
      const lastToken = restTokens[restTokens.length - 1];
      if (NAME_EXTENSIONS.has(lastToken.toLowerCase()) && !nameExtension) {
        nameExtension = lastToken;
        restTokens.pop();
      }
      if (restTokens.length >= 2) {
        middleName = restTokens[restTokens.length - 1];
        firstName = restTokens.slice(0, -1).join(' ');
      } else {
        firstName = restTokens[0] || '';
      }
    }

    return {
      lastName: lastPart,
      firstName,
      middleName,
      nameExtension,
    };
  }

  // Format 2: "First Middle Last"
  const tokens = working.split(/\s+/).filter(Boolean);
  if (tokens.length === 1) {
    return { lastName: tokens[0], firstName: '', middleName: '', nameExtension };
  }
  if (tokens.length === 2) {
    return { lastName: tokens[1], firstName: tokens[0], middleName: '', nameExtension };
  }
  return {
    firstName: tokens[0],
    middleName: tokens.slice(1, -1).join(' '),
    lastName: tokens[tokens.length - 1],
    nameExtension,
  };
}

function groupIntoLines(items: PositionedItem[]): TextLine[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextLine[] = [];
  const buckets = new Map<number, TextLine[]>();
  const Y_TOLERANCE = 3.5;

  for (const item of sorted) {
    if (!item.str.trim()) continue;
    const bucketKey = Math.round(item.y / Y_TOLERANCE);
    let targetLine: TextLine | undefined;
    for (let offset = -1; offset <= 1 && !targetLine; offset++) {
      const bucket = buckets.get(bucketKey + offset);
      if (!bucket) continue;
      for (const candidate of bucket) {
        if (Math.abs(candidate.y - item.y) <= Y_TOLERANCE) {
          targetLine = candidate;
          break;
        }
      }
    }
    if (!targetLine) {
      targetLine = { y: item.y, items: [], text: '' };
      lines.push(targetLine);
      const list = buckets.get(bucketKey);
      if (list) list.push(targetLine);
      else buckets.set(bucketKey, [targetLine]);
    }
    targetLine.items.push(item);
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = line.items.map((i) => i.str.trim()).join(' ').replace(/\s+/g, ' ').trim();
  }

  return lines;
}

function extractPageMetadata(lines: TextLine[]): {
  schoolYear: string;
  gradeLevel: string;
  section: string;
} {
  let schoolYear = '';
  let gradeLevel = '';
  let section = '';

  const topText = lines
    .slice(0, 15)
    .map((l) => l.text)
    .join('\n');

  const syMatch = topText.match(/(?:School\s*Year|S\.?\s*Y\.?)[:\s-]*(\d{4}\s*[-–]\s*\d{4})/i);
  if (syMatch) {
    schoolYear = normalizeSchoolYear(syMatch[1]);
  } else {
    const bareSy = topText.match(/\b(20\d{2}\s*[-–]\s*20\d{2})\b/);
    if (bareSy) schoolYear = normalizeSchoolYear(bareSy[1]);
  }

  const gradeMatch = topText.match(
    /(?:Grade\s*Level|Year\s*Level|Grade)[:\s-]*(?:Grade\s*)?(\b(?:7|8|9|10|11|12)\b)/i
  );
  if (gradeMatch) {
    gradeLevel = normalizeGradeLevel(gradeMatch[1]);
  }

  const secMatch = topText.match(
    /Section[:\s-]+([A-Za-z0-9][A-Za-z0-9\s\-&'.]{1,40}?)(?=\s+(?:School\s*Year|Grade|Track|Strand|Adviser|S\.Y\.|$)|\n|$)/i
  );
  if (secMatch) {
    section = secMatch[1].trim();
  }

  return { schoolYear, gradeLevel, section };
}

const HEADER_KEYWORDS = [
  'lrn',
  'learner',
  'last name',
  'surname',
  'first name',
  'given name',
  'middle',
  'ext',
  'birth',
  'dob',
  'sex',
  'gender',
  'grade',
  'section',
  'school year',
  'name',
  'remarks',
];

function isHeaderLine(line: TextLine): boolean {
  const lower = line.text.toLowerCase();
  if (/\b\d{11,13}\b/.test(lower)) return false; // data row with LRN
  let matches = 0;
  for (const kw of HEADER_KEYWORDS) {
    if (lower.includes(kw)) matches++;
  }
  return matches >= 3 || (lower.includes('lrn') && matches >= 2);
}

function isFooterOrNoiseLine(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return true;
  if (/^page\s+\d+(\s+of\s+\d+)?$/.test(lower)) return true;
  if (
    lower.startsWith('prepared by') ||
    lower.startsWith('certified correct') ||
    lower.startsWith('noted by') ||
    lower.startsWith('total male') ||
    lower.startsWith('total female') ||
    lower.startsWith('combined total') ||
    lower.startsWith('generated on') ||
    lower.startsWith('republic of the philippines') ||
    lower.startsWith('department of education')
  ) {
    return true;
  }
  return false;
}

function detectSexSubheader(text: string): 'Male' | 'Female' | null {
  const clean = text.trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (clean === 'MALE' || clean === 'BOYS') return 'Male';
  if (clean === 'FEMALE' || clean === 'GIRLS') return 'Female';
  return null;
}

function buildColumnsFromHeader(line: TextLine): HeaderColumn[] {
  // Merge adjacent items that are very close horizontally (part of same header label)
  const merged: PositionedItem[] = [];
  for (const item of line.items) {
    const text = item.str.trim();
    if (!text) continue;
    const prev = merged[merged.length - 1];
    if (prev && item.x - (prev.x + prev.width) < 10) {
      prev.str = `${prev.str} ${text}`.trim();
      prev.width = item.x + item.width - prev.x;
    } else {
      merged.push({ ...item, str: text });
    }
  }

  return merged.map((col, idx) => {
    const prev = merged[idx - 1];
    const next = merged[idx + 1];
    const xCenter = col.x + col.width / 2;
    const xStart = prev ? (prev.x + prev.width + col.x) / 2 : 0;
    const xEnd = next ? (col.x + col.width + next.x) / 2 : 10000;
    return {
      name: col.str,
      xStart,
      xEnd,
      xCenter,
    };
  });
}

function assignRowToColumns(
  line: TextLine,
  columns: HeaderColumn[]
): Record<string, string> {
  const row: Record<string, string> = {};
  for (const col of columns) {
    row[col.name] = '';
  }

  for (const item of line.items) {
    const text = item.str.trim();
    if (!text) continue;
    const itemCenter = item.x + item.width / 2;

    let bestCol = columns[0];
    let bestDist = Infinity;

    for (const col of columns) {
      if (itemCenter >= col.xStart && itemCenter <= col.xEnd) {
        bestCol = col;
        break;
      }
      const dist = Math.abs(itemCenter - col.xCenter);
      if (dist < bestDist) {
        bestDist = dist;
        bestCol = col;
      }
    }

    if (bestCol) {
      row[bestCol.name] = row[bestCol.name]
        ? `${row[bestCol.name]} ${text}`.trim()
        : text;
    }
  }

  return row;
}

function normalizeExtractedRow(
  row: Record<string, string>,
  fallbackSex: 'Male' | 'Female' | null,
  pageMeta: { schoolYear: string; gradeLevel: string; section: string }
): Record<string, string> {
  const out = { ...row };
  const keys = Object.keys(out);

  const hasSeparateNameCols = keys.some((k) => /last\s*name|surname/i.test(k));
  const combinedNameKey = keys.find(
    (k) =>
      /^(learner'?s?\s*)?(full\s*)?name$/i.test(k.trim()) ||
      (/name/i.test(k) && !/last|first|middle|ext/i.test(k))
  );

  if (!hasSeparateNameCols && combinedNameKey && out[combinedNameKey]) {
    const split = splitCombinedName(out[combinedNameKey]);
    out['Last Name'] = split.lastName;
    out['First Name'] = split.firstName;
    out['Middle Name'] = split.middleName;
    if (split.nameExtension) out['Name Extension'] = split.nameExtension;
  }

  const hasSexKey = keys.some((k) => /sex|gender/i.test(k) && out[k]);
  if (!hasSexKey && fallbackSex) {
    out['Sex'] = fallbackSex;
  }

  const hasSyKey = keys.some((k) => /school\s*year|\bsy\b/i.test(k) && out[k]);
  if (!hasSyKey && pageMeta.schoolYear) {
    out['Last School Year'] = pageMeta.schoolYear;
  }

  const hasGradeKey = keys.some((k) => /grade/i.test(k) && out[k]);
  if (!hasGradeKey && pageMeta.gradeLevel) {
    out['Grade Level'] = pageMeta.gradeLevel;
  }

  const hasSecKey = keys.some((k) => /section/i.test(k) && out[k]);
  if (!hasSecKey && pageMeta.section) {
    out['Section Attended'] = pageMeta.section;
  }

  return out;
}

function extractFallbackRowsFromLines(
  lines: TextLine[],
  pageMeta: { schoolYear: string; gradeLevel: string; section: string }
): Record<string, string>[] {
  const rows: Record<string, string>[] = [];
  let currentSex: 'Male' | 'Female' | null = null;

  for (const line of lines) {
    const sexHeader = detectSexSubheader(line.text);
    if (sexHeader) {
      currentSex = sexHeader;
      continue;
    }

    // Look for 12-digit DepEd LRN on the line
    const lrnMatch = line.text.match(/\b(\d{12})\b/);
    if (!lrnMatch) continue;

    const lrn = sanitizeLrn(lrnMatch[1]);
    let rest = line.text.replace(lrnMatch[1], ' ').trim();
    // Strip leading row index number like "1." or "12 "
    rest = rest.replace(/^\d{1,3}[.)]?\s+/, '').trim();

    // Extract Sex token
    let sex: string = currentSex || '';
    const sexMatch = rest.match(/\b(Male|Female|M|F)\b/i);
    if (sexMatch) {
      const s = sexMatch[1].toUpperCase();
      sex = s === 'F' || s === 'FEMALE' ? 'Female' : 'Male';
      rest = rest.replace(sexMatch[0], ' ').trim();
    }

    // Extract Date of Birth token
    let dob = '';
    const dobMatch =
      rest.match(/\b(\d{4}[-/]\d{1,2}[-/]\d{1,2})\b/) ||
      rest.match(/\b(\d{1,2}[-/]\d{1,2}[-/]\d{4})\b/) ||
      rest.match(/\b([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})\b/);
    if (dobMatch) {
      dob = normalizeDateOfBirth(dobMatch[1]);
      rest = rest.replace(dobMatch[0], ' ').trim();
    }

    // Extract School Year token
    let sy = pageMeta.schoolYear;
    const syMatch = rest.match(/\b(20\d{2}\s*[-–]\s*20\d{2})\b/);
    if (syMatch) {
      sy = normalizeSchoolYear(syMatch[1]);
      rest = rest.replace(syMatch[0], ' ').trim();
    }

    // Extract Grade token
    let grade = pageMeta.gradeLevel;
    const gradeMatch = rest.match(/\b(?:Grade|Gr\.?)\s*(7|8|9|10|11|12)\b/i);
    if (gradeMatch) {
      grade = normalizeGradeLevel(gradeMatch[1]);
      rest = rest.replace(gradeMatch[0], ' ').trim();
    }

    const cleanName = rest.replace(/\s+/g, ' ').trim();
    const split = splitCombinedName(cleanName);

    rows.push({
      LRN: lrn,
      'Last Name': split.lastName,
      'First Name': split.firstName,
      'Middle Name': split.middleName,
      'Name Extension': split.nameExtension,
      'Date of Birth': dob,
      Sex: sex,
      'Last School Year': sy,
      'Grade Level': grade,
      'Section Attended': pageMeta.section,
    });
  }

  return rows;
}

const MAX_PDF_PAGES = 100;

export async function parsePdfStudentRecords(file: File): Promise<PdfParseResult> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    disableFontFace: true,
    useSystemFonts: false,
  });

  let pdf: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    pdf = await loadingTask.promise;

    const extractedRows: Record<string, string>[] = [];
    let rawTextLength = 0;
    let globalSchoolYear = '';
    let globalGradeLevel = '';
    let globalSection = '';
    let activeColumns: HeaderColumn[] | null = null;
    let currentSexContext: 'Male' | 'Female' | null = null;

    const allPageLines: { lines: TextLine[]; meta: { schoolYear: string; gradeLevel: string; section: string } }[] = [];
    const pageLimit = Math.min(pdf.numPages, MAX_PDF_PAGES);

    for (let p = 1; p <= pageLimit; p++) {
      const page = await pdf.getPage(p);
      let items: PositionedItem[] = [];
      try {
        const content = await page.getTextContent();
        items = [];
        for (const item of content.items) {
          if (!('str' in item)) continue;
          const str = item.str;
          rawTextLength += str.trim().length;
          if (!str.trim()) continue;
          items.push({
            str,
            x: item.transform[4],
            y: item.transform[5],
            width: item.width || str.length * 4,
          });
        }
      } finally {
        page.cleanup();
      }

      const lines = groupIntoLines(items);
      const pageMeta = extractPageMetadata(lines);
      if (!globalSchoolYear && pageMeta.schoolYear) globalSchoolYear = pageMeta.schoolYear;
      if (!globalGradeLevel && pageMeta.gradeLevel) globalGradeLevel = pageMeta.gradeLevel;
      if (!globalSection && pageMeta.section) globalSection = pageMeta.section;

      const effectiveMeta = {
        schoolYear: pageMeta.schoolYear || globalSchoolYear,
        gradeLevel: pageMeta.gradeLevel || globalGradeLevel,
        section: pageMeta.section || globalSection,
      };

      allPageLines.push({ lines, meta: effectiveMeta });

      for (const line of lines) {
        if (isFooterOrNoiseLine(line.text)) continue;

        const sexSubheader = detectSexSubheader(line.text);
        if (sexSubheader) {
          currentSexContext = sexSubheader;
          continue;
        }

        if (isHeaderLine(line)) {
          activeColumns = buildColumnsFromHeader(line);
          continue;
        }

        if (activeColumns && activeColumns.length >= 2) {
          const mapped = assignRowToColumns(line, activeColumns);
          // Validate row actually looks like a learner row (has LRN or non-empty text across >= 2 columns)
          const nonEmptyCols = Object.values(mapped).filter((v) => v.trim() !== '');
          const hasLrnLike = Object.values(mapped).some((v) => /\d{8,14}/.test(v));
          if (hasLrnLike || nonEmptyCols.length >= 3) {
            extractedRows.push(
              normalizeExtractedRow(mapped, currentSexContext, effectiveMeta)
            );
          }
        }
      }
    }

    // Fallback 2: pattern extraction per line if table headers weren't detected
    if (extractedRows.length === 0) {
      for (const pageEntry of allPageLines) {
        const fallback = extractFallbackRowsFromLines(pageEntry.lines, pageEntry.meta);
        for (const row of fallback) {
          extractedRows.push(row);
        }
      }
    }

    // Fallback 3: individual learner form / SF10 / Form 137 label-value layout
    if (extractedRows.length === 0 && allPageLines.length > 0) {
      const profileRow = extractProfileFromLines(
        allPageLines.flatMap((p) => p.lines),
        {
          schoolYear: globalSchoolYear,
          gradeLevel: globalGradeLevel,
          section: globalSection,
        }
      );
      if (profileRow) {
        extractedRows.push(profileRow);
      }
    }

    return {
      rows: extractedRows,
      metadata: {
        schoolYear: globalSchoolYear,
        gradeLevel: globalGradeLevel,
        section: globalSection,
        pageCount: pdf.numPages,
      },
      rawTextLength,
    };
  } finally {
    try {
      await pdf?.cleanup();
    } catch {
      // ignore cleanup errors
    }
    try {
      await loadingTask.destroy();
    } catch {
      // ignore cleanup errors
    }
  }
}

function extractProfileFromLines(
  lines: TextLine[],
  pageMeta: { schoolYear: string; gradeLevel: string; section: string }
): Record<string, string> | null {
  const joined = lines.map((l) => l.text).join('\n');
  if (!joined.trim()) return null;

  const extractAfter = (pattern: RegExp): string => {
    for (const line of lines) {
      const m = line.text.match(pattern);
      if (m && m[1]?.trim()) return m[1].trim();
    }
    return '';
  };

  // LRN (labeled or standalone 12 digits)
  const lrnRaw =
    extractAfter(/(?:Learner(?:'s)?\s*Reference\s*Number|LRN)[:\s#-]*([0-9-]{8,20})/i) ||
    (joined.match(/\b(\d{12})\b/)?.[1] ?? '');
  const lrn = sanitizeLrn(lrnRaw);

  // Separate Last / First / Middle OR combined Name
  let lastName = extractAfter(
    /Last\s*Name[:\s]+([A-Za-zÀ-ÖØ-öø-ÿ'’.\-\s]{1,50}?)(?=\s+(?:First\s*Name|Middle|Ext|Sex|Birth|LRN|$)|$)/i
  );
  let firstName = extractAfter(
    /First\s*Name[:\s]+([A-Za-zÀ-ÖØ-öø-ÿ'’.\-\s]{1,50}?)(?=\s+(?:Middle|Ext|Name\s*Ext|Sex|Birth|LRN|$)|$)/i
  );
  let middleName = extractAfter(
    /Middle\s*Name(?:\s*\/\s*Initial)?[:\s]+([A-Za-zÀ-ÖØ-öø-ÿ'’.\-\s]{1,50}?)(?=\s+(?:Ext|Name\s*Ext|Sex|Birth|LRN|$)|$)/i
  );
  let nameExtension = extractAfter(
    /(?:Name\s*Extension|Ext\.?\s*Name)[:\s]+([A-Za-z0-9.]{1,12})/i
  );

  if (!lastName && !firstName) {
    const combined = extractAfter(
      /(?:Name\s*of\s*Learner|Learner(?:'s)?\s*Name|Student\s*Name)[:\s]+([A-Za-zÀ-ÖØ-öø-ÿ,'’.\-\s]{3,90}?)(?=\s+(?:LRN|Sex|Gender|Birth|Date|Grade|Section|$)|$)/i
    );
    if (combined) {
      const split = splitCombinedName(combined);
      lastName = split.lastName;
      firstName = split.firstName;
      middleName = split.middleName;
      if (!nameExtension) nameExtension = split.nameExtension;
    }
  }

  const rawDob = extractAfter(
    /(?:Date\s*of\s*Birth|Birthdate|Birth\s*Date|DOB)[:\s()a-z/]*([A-Za-z0-9,/\-. ]{6,24})/i
  );
  const dob = normalizeDateOfBirth(rawDob);

  let sex = '';
  const sexRaw = extractAfter(/(?:Sex|Gender)[:\s]+(Male|Female|M|F)\b/i);
  if (sexRaw) {
    const u = sexRaw.toUpperCase();
    sex = u === 'F' || u === 'FEMALE' ? 'Female' : 'Male';
  }

  // Pick latest school year & highest Grade 7-12 mentioned across the form
  const syMatches = Array.from(joined.matchAll(/\b(20\d{2})\s*[-–]\s*(20\d{2})\b/g)).map(
    (m) => `${m[1]}-${m[2]}`
  );
  const sortedSy = Array.from(new Set(syMatches)).sort().reverse();
  const schoolYear = sortedSy[0] || pageMeta.schoolYear;

  const gradeMatches = Array.from(
    joined.matchAll(/\b(?:Grade|Gr\.?)\s*(7|8|9|10|11|12)\b/gi)
  ).map((m) => Number(m[1]));
  let highestGrade = 0;
  for (const g of gradeMatches) {
    if (g > highestGrade) highestGrade = g;
  }
  const gradeLevel = highestGrade ? `Grade ${highestGrade}` : pageMeta.gradeLevel;

  const section =
    extractAfter(
      /Section[:\s]+([A-Za-z0-9][A-Za-z0-9\s\-&'.]{1,40}?)(?=\s+(?:School\s*Year|Grade|Adviser|S\.Y\.|$)|$)/i
    ) || pageMeta.section;

  if (!lrn && !lastName && !firstName) return null;

  return {
    LRN: lrn,
    'Last Name': lastName,
    'First Name': firstName,
    'Middle Name': middleName,
    'Name Extension': nameExtension,
    'Date of Birth': dob,
    Sex: sex,
    'Last School Year': schoolYear,
    'Grade Level': gradeLevel,
    'Section Attended': section,
  };
}

