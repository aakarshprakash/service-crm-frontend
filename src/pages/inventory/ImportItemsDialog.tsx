import { useEffect, useState, type DragEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Download, FileSpreadsheet, UploadCloud } from 'lucide-react';
import { api, download, type Envelope } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button, Modal, Spinner, toast } from '@/components/ui';

interface ImportPreview {
  lines: number;
  created: number;
  updated: number;
  rejected: number;
  problems: string[];
}

/**
 * Bulk add/update inventory items from an Excel/CSV sheet, including stock-untracked "common"
 * parts. Choose a file, see exactly what it will do, then confirm — nothing changes before that.
 */
export function ImportItemsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) {
      setFile(null);
      setPreview(null);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const send = (f: File, dryRun: boolean) => {
    const body = new FormData();
    body.append('file', f);
    body.append('dry_run', dryRun ? '1' : '0');
    return api.post<Envelope<ImportPreview>>('/inventory/items/import', body);
  };

  const choose = async (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setPreview(null);
    setError(null);
    setBusy(true);
    try {
      setPreview((await send(f, true)).data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This file could not be read.');
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await send(file, false);
      if (res.message) toast.success(res.message);
      await qc.invalidateQueries({ queryKey: ['inventory-items'] });
      await qc.invalidateQueries({ queryKey: ['inv-categories'] });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void choose(e.dataTransfer.files[0]);
  };

  const nothingToDo = !!preview && preview.created === 0 && preview.updated === 0;
  const confirmLabel = preview
    ? [preview.created ? `Add ${preview.created.toLocaleString('en-IN')} new` : null, preview.updated ? `update ${preview.updated.toLocaleString('en-IN')}` : null]
      .filter(Boolean).join(' and ').replace(/^u/, 'U') + ' items'
    : 'Import';

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Bulk import items"
      description="Add or update many spares, consumables or common (stock-untracked) items at once from an Excel sheet. A code already in the catalogue is updated; any other code adds a new item."
      footer={
        <>
          <Button variant="ghost" className="sm:mr-auto" icon={<Download className="h-4 w-4" />}
            onClick={() => download('/inventory/items/template', 'inventory-items-template.xlsx').catch((e) => toast.error(e.message))}>
            Download blank template
          </Button>
          <Button variant="secondary" onClick={onClose}>{preview ? 'Cancel' : 'Close'}</Button>
          {preview && !nothingToDo && <Button onClick={confirm} loading={busy}>{confirmLabel}</Button>}
        </>
      }
    >
      <div className="space-y-4">
        <label
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 text-center transition-colors focus-within:ring-2 focus-within:ring-brand-500',
            file ? 'py-4' : 'py-10',
            dragging ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:border-brand-400 hover:bg-slate-50',
          )}
        >
          <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => void choose(e.target.files?.[0])} />
          {file ? (
            <span className="flex flex-wrap items-center justify-center gap-2 text-sm text-slate-700">
              <FileSpreadsheet className="h-5 w-5 text-emerald-600" aria-hidden />
              <span className="font-medium">{file.name}</span>
              <span className="text-brand-700">Choose another file</span>
            </span>
          ) : (
            <>
              <UploadCloud className="h-8 w-8 text-slate-400" aria-hidden />
              <span className="text-sm font-medium text-slate-800">Drop the Excel file here, or click to choose it</span>
              <span className="text-xs text-slate-500">.xlsx, .xls or .csv, with "Code" and "Name" columns</span>
            </>
          )}
        </label>

        {busy && !preview && <p className="flex items-center gap-2 text-sm text-slate-600"><Spinner className="h-4 w-4" /> Reading the file…</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {preview && (
          <div className="space-y-4 text-sm text-slate-700">
            <dl className="grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">New items</dt>
                <dd className="text-lg font-semibold tabular-nums text-slate-900">{preview.created.toLocaleString('en-IN')}</dd>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">Updated</dt>
                <dd className="text-lg font-semibold tabular-nums text-slate-900">{preview.updated.toLocaleString('en-IN')}</dd>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">Cannot be read</dt>
                <dd className={cn('text-lg font-semibold tabular-nums', preview.rejected ? 'text-red-700' : 'text-slate-500')}>{preview.rejected.toLocaleString('en-IN')}</dd>
              </div>
            </dl>
            {preview.rejected > 0 && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                <p className="flex items-center gap-2 font-medium text-red-800"><AlertTriangle className="h-4 w-4" aria-hidden /> {preview.rejected} rows cannot be read and will be skipped</p>
                <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto text-red-800">
                  {preview.problems.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
                <p className="mt-1 text-xs text-red-700">Fix them in the Excel and upload it again. The other rows go in now.</p>
              </div>
            )}
            {nothingToDo && <p className="rounded-lg bg-slate-50 px-3 py-3">Everything in this file is already here. Nothing to change.</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
