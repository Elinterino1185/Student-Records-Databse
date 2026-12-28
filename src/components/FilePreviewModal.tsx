import { FileSpreadsheet, FileText, X } from 'lucide-react';

interface FilePreviewModalProps {
  open: boolean;
  fileName: string;
  headers: string[];
  rawRows: Record<string, string>[];
  onClose: () => void;
}

export function FilePreviewModal({
  open,
  fileName,
  headers,
  rawRows,
  onClose,
}: FilePreviewModalProps) {
  if (!open) return null;

  const displayHeaders = headers.slice(0, 10);
  const displayRows = rawRows.slice(0, 30);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-school-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Uploaded file raw data preview"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-4xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-school-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-gold-300 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-white truncate">
                Raw File Data: {fileName}
              </h3>
              <p className="text-xs text-slate-300 tabular-nums">
                {rawRows.length.toLocaleString()} total rows · {headers.length} columns detected
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white rounded-md transition-colors cursor-pointer"
            aria-label="Close preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Table Body */}
        <div className="flex-1 overflow-auto archive-scroll p-0">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 w-12 text-center border-r border-slate-200">#</th>
                {displayHeaders.map((h) => (
                  <th key={h} className="px-3 py-2.5 border-r border-slate-200 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayRows.map((row, idx) => (
                <tr key={idx} className="even:bg-slate-50/50">
                  <td className="px-3 py-2 text-center font-mono text-slate-500 border-r border-slate-200 tabular-nums">
                    {idx + 1}
                  </td>
                  {displayHeaders.map((h) => (
                    <td key={h} className="px-3 py-2 text-slate-800 border-r border-slate-100 truncate max-w-[220px]" title={row[h] || ''}>
                      {row[h] || '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 text-xs text-slate-500 shrink-0">
          <span>
            {displayRows.length < rawRows.length
              ? `Showing first ${displayRows.length} of ${rawRows.length.toLocaleString()} rows.`
              : `Showing all ${rawRows.length.toLocaleString()} rows.`}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 transition-colors cursor-pointer"
          >
            Close Preview
          </button>
        </div>
      </div>
    </div>
  );
}
