import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApiMutation, useLookups } from '@/lib/hooks';
import { label } from '@/lib/format';
import { compressImage } from '@/lib/utils';
import type { Job } from '@/lib/types';
import { Button, ConfirmDialog, Field, Modal, Select, toast } from '@/components/ui';

/**
 * The job's photos, added or removed from the office: the technician forgot one, or the customer only had the
 * document later. Each change is saved straight away and written to the job's activity. Works on a completed job too.
 */
export function JobPhotosEditor({ job }: { job: Job }) {
  const { data: lookups } = useLookups();
  const qc = useQueryClient();
  const sections = lookups?.photo_types?.length ? lookups.photo_types : [{ key: 'other', label: 'Other' }];
  const [type, setType] = useState(sections[0].key);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const photos = job.images?.filter((i) => i.type !== 'signature') ?? [];
  const photoLabel = (key: string) => lookups?.photo_types?.find((p) => p.key === key)?.label ?? lookups?.photo_labels?.[key] ?? label(key);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['job', String(job.id)] });
    qc.invalidateQueries({ queryKey: ['jobs'] });
  };

  const upload = async (files: File[]) => {
    let added = 0;
    setUploading({ done: 0, total: files.length });
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('type', type);
        fd.append('image', await compressImage(file));
        await api.post(`/jobs/${job.id}/photos`, fd);
        added += 1;
        setUploading({ done: added, total: files.length });
      }
      toast.success(added === 1 ? 'Photo added.' : `${added} photos added.`);
    } catch (e) {
      toast.error(`${added ? `${added} of ${files.length} photos added. ` : ''}${e instanceof Error ? e.message : 'The photo could not be added.'}`);
    } finally {
      setUploading(null);
      if (added) refresh();
    }
  };

  const remove = useApiMutation((imageId: number) => api.delete(`/jobs/${job.id}/photos/${imageId}`), {
    onSuccess: () => {
      setRemoving(null);
      refresh();
    },
  });

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) upload(files);
        }}
      />
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Section" className="w-full sm:w-56">
          <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Photo section">
            {sections.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
        <Button variant="secondary" icon={<ImagePlus className="h-4 w-4" />} loading={!!uploading} onClick={() => input.current?.click()}>
          {uploading ? `Adding ${uploading.done + 1} of ${uploading.total}…` : 'Add photos'}
        </Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">Photos are saved as soon as you add or remove them. The job’s activity shows who changed them.</p>
      {photos.length ? (
        <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
          {photos.map((img) => (
            <div key={img.id} className="relative overflow-hidden rounded-lg border border-slate-200">
              <a href={img.url} target="_blank" rel="noopener noreferrer">
                <img src={img.url} alt={photoLabel(img.type)} loading="lazy" className="aspect-square w-full object-cover" />
              </a>
              <p className="truncate bg-white px-2 py-1 text-xs text-slate-600">{photoLabel(img.type)}</p>
              <button
                type="button"
                className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-red-600 shadow hover:bg-white"
                onClick={() => setRemoving(img.id)}
                aria-label={`Remove ${photoLabel(img.type)} photo`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate-500">No photos on this job yet.</p>
      )}
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="Remove this photo?"
        message="It is deleted from the job for everyone, the technician included."
        confirmLabel="Remove photo"
        loading={remove.isPending}
        onConfirm={() => removing !== null && remove.mutate(removing)}
      />
    </div>
  );
}

/** Opened from the Photos card: the same editor on its own, for any job status. */
export function JobPhotosDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`Photos of ${job.crm_call_id}`}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <JobPhotosEditor job={job} />
    </Modal>
  );
}
