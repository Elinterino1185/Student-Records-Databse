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
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0b1521]/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Uploaded file raw data preview"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-4xl bg-[#162434] border border-[#25374a] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-[#0b1521] text-white flex items-center justify-between gap-3 shrink-0">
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
            <thead className="sticky top-0 bg-[#0e1722] text-slate-300 font-semibold border-b border-[#25374a]">
              <tr>
                <th className="px-3 py-2.5 w-12 text-center border-r border-[#25374a]">#</th>
                {displayHeaders.map((h) => (
                  <th key={h} className="px-3 py-2.5 border-r border-[#25374a] whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f3144]">
              {displayRows.map((row, idx) => (
                <tr key={idx} className="even:bg-[#111d2a]/80">
                  <td className="px-3 py-2 text-center font-mono text-slate-400 border-r border-[#25374a] tabular-nums">
                    {idx + 1}
                  </td>
                  {displayHeaders.map((h) => (
                    <td key={h} className="px-3 py-2 text-slate-200 border-r border-[#1f3144] truncate max-w-[220px]" title={row[h] || ''}>
                      {row[h] || '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-[#111d2a] border-t border-[#25374a] flex items-center justify-between gap-3 text-xs text-slate-400 shrink-0">
          <span>
            {displayRows.length < rawRows.length
              ? `Showing first ${displayRows.length} of ${rawRows.length.toLocaleString()} rows.`
              : `Showing all ${rawRows.length.toLocaleString()} rows.`}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] transition-colors cursor-pointer"
          >
            Close Preview
          </button>
        </div>
      </div>
    </div>
  );
}
