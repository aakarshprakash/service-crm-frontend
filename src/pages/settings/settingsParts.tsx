import type { ReactNode } from 'react';
import { Button, Card, Input, Toggle } from '@/components/ui';

/* Building blocks shared by the settings screens. */

/**
 * The one way to save a settings page: a bar that appears only when something has changed,
 * so nobody has to hunt for the right Save button (or wonder whether a change was kept).
 */
export function SaveBar({ dirty, saving, onSave, onDiscard }: { dirty: boolean; saving: boolean; onSave: () => void; onDiscard: () => void }) {
  if (!dirty && !saving) return null;
  return (
    <div className="sticky bottom-4 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 shadow-lift animate-fade-in">
      <p className="flex items-center gap-2 text-sm font-medium text-amber-900">
        <span className="h-2 w-2 rounded-full bg-amber-500" /> You have unsaved changes
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={onDiscard} disabled={saving}>
          Discard
        </Button>
        <Button loading={saving} onClick={onSave}>
          Save changes
        </Button>
      </div>
    </div>
  );
}

/** A switch with a plain-language title and explanation. */
export function SettingRow({ title, desc, checked, onChange, disabled, note }: { title: string; desc: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; note?: string }) {
  return (
    <div className="flex items-start justify-between gap-6 py-4 first:pt-0 last:pb-0">
      <div>
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="mt-0.5 text-sm text-slate-500">{desc}</p>
        {note && <p className="mt-1 text-xs font-medium text-amber-700">{note}</p>}
      </div>
      <Toggle checked={checked} onChange={onChange} disabled={disabled} label={title} />
    </div>
  );
}

/** A switch that, when on, takes a time of day (company time). Off saves null. */
export function TimeSettingRow({ title, desc, value, onChange, fallback, error }: { title: string; desc: string; value: string | null | undefined; onChange: (v: string | null) => void; fallback: string; error?: string }) {
  return (
    <div className="flex items-start justify-between gap-6 py-4 first:pt-0 last:pb-0">
      <div>
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="mt-0.5 text-sm text-slate-500">{desc}</p>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {value && <Input type="time" className="w-32" aria-label={`${title} time`} value={value} invalid={!!error} onChange={(ev) => onChange(ev.target.value || fallback)} />}
        <Toggle checked={!!value} onChange={(on) => onChange(on ? fallback : null)} label={title} />
      </div>
    </div>
  );
}

/** A titled group of settings with an icon. */
export function SettingGroup({ icon, title, desc, children }: { icon: ReactNode; title: string; desc: string; children: ReactNode }) {
  return (
    <Card padded={false}>
      <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">{icon}</span>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">{desc}</p>
        </div>
      </div>
      <div className="divide-y divide-slate-100 px-5 py-4">{children}</div>
    </Card>
  );
}
