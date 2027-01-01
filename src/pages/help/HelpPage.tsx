import { Link, useSearchParams } from 'react-router';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { Card, PageHeader, Tabs } from '@/components/ui';
import type { HelpLink, HelpStep, HelpTopic } from './helpTypes';
import { start } from './topics/start';
import { service } from './topics/service';
import { inventory } from './topics/inventory';
import { accounts } from './topics/accounts';
import { workforce } from './topics/workforce';
import { spares } from './topics/spares';

// One tab per module. Whenever a screen changes, update its topic file too (English only).
const TOPICS: HelpTopic[] = [start, service, inventory, accounts, workforce, spares];

/** How to use each part of the app, step by step, with a button to every screen. */
export default function HelpPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const allowed = (ability?: string | string[]) => !ability || (Array.isArray(ability) ? ability.some(can) : can(ability));
  const topics = TOPICS.filter((t) => !t.abilities || t.abilities.some(can));
  const topic = topics.find((t) => t.id === params.get('topic')) ?? topics[0]!;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Help" description="How to use each part of the app, step by step. Press a button to open that screen." />
      <Tabs className="mb-6" value={topic.id} onChange={(v) => setParams(v === topics[0]!.id ? {} : { topic: v }, { replace: true })} tabs={topics.map((t) => ({ value: t.id, label: t.title }))} />
      <TopicView topic={topic} allowed={allowed} />
    </div>
  );
}

function TopicView({ topic, allowed }: { topic: HelpTopic; allowed: (a?: string | string[]) => boolean }) {
  let n = 0;
  return (
    <>
      <p className="mb-4 text-sm text-slate-600">{topic.intro}</p>
      {topic.sections.length > 1 && (
        <nav className="mb-6 flex flex-wrap gap-2" aria-label="Sections">
          {topic.sections.map((s, i) => (
            <a key={s.id} href={`#${topic.id}-${s.id}`} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-700 hover:border-brand-300 hover:text-brand-700">
              {i + 1}. {s.title}
            </a>
          ))}
        </nav>
      )}
      {topic.sections.map((s) => (
        <section key={s.id} id={`${topic.id}-${s.id}`} className="mb-8 scroll-mt-6">
          <h2 className="mb-3 text-lg font-semibold text-slate-900">{s.title}</h2>
          <ol className="space-y-3">
            {s.steps.map((step) => (
              <StepCard key={step.title} n={++n} step={step} links={step.links.filter((l) => allowed(l.ability))} />
            ))}
          </ol>
        </section>
      ))}
      {topic.questions.length > 0 && (
        <Card title="Common questions" className="mb-6">
          <div className="divide-y divide-slate-100">
            {topic.questions.map((x) => (
              <details key={x.q} className="group py-3 first:pt-0 last:pb-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-slate-900">
                  {x.q}
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-2 text-sm text-slate-600">{x.a}</p>
              </details>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}

function StepCard({ n, step, links }: { n: number; step: HelpStep; links: HelpLink[] }) {
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
      <div className="flex items-start gap-4">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">{n}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 className="text-base font-semibold text-slate-900">{step.title}</h3>
            <span className="text-xs text-slate-500">{step.who}</span>
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
            {step.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          {links.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {links.map((l) => (
                <Link key={l.to + l.label} to={l.to} className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-100">
                  Open {l.label} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
