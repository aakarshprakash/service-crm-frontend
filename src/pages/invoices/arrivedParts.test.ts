import { describe, expect, it } from 'vitest';
import type { Job, JobPart } from '@/lib/types';
import { arrivedParts } from './arrivedParts';

const part = (id: number, part_name: string, status: JobPart['status'] = 'received') => ({ id, part_name, status }) as JobPart;
const job = (x: object) => x as unknown as Job;
const names = (j: Job) => arrivedParts(j).map((p) => p.part_name);

describe('arrivedParts', () => {
  it('takes only parts that are here', () => {
    expect(names(job({ parts: [part(1, 'PCB'), part(2, 'Fan', 'partly_received'), part(3, 'Coil', 'ordered'), part(4, 'Gas', 'to_order'), part(5, 'Knob', 'returned'), part(6, 'Belt', 'cancelled')] }))).toEqual(['PCB', 'Fan']);
    expect(names(job({}))).toEqual([]);
  });

  it('leaves out parts already on a visit, by link or by name', () => {
    const visits = [{ charges: [{ type: 'part', job_part_id: 1, description: 'Board' }, { type: 'part', description: ' fan ' }, { type: 'service', description: 'Coil' }], inventory_usage: [{ item: { name: 'Belt' } }] }];
    expect(names(job({ parts: [part(1, 'PCB'), part(2, 'Fan'), part(3, 'Coil'), part(4, 'Belt')], visits }))).toEqual(['Coil']);
  });

  it('leaves out parts already on another invoice of the job', () => {
    const invoices = [{ items: [{ type: 'part', description: 'PCB' }, { type: 'part', description: 'Fan motor (FM-01)' }, { type: 'service', description: 'Coil' }] }];
    expect(names(job({ parts: [part(1, 'pcb'), part(2, 'Fan motor'), part(3, 'Coil')], invoices }))).toEqual(['Coil']);
  });
});
