/** A screen a help step opens; shown only to people allowed to open it. */
export interface HelpLink {
  to: string;
  label: string;
  ability?: string | string[];
}

export interface HelpStep {
  title: string;
  /** Who does it, e.g. "Admin" or "Staff ask, HR approves". */
  who: string;
  points: string[];
  links: HelpLink[];
}

export interface HelpTopic {
  id: string;
  title: string;
  /** One line under the title. */
  intro: string;
  /** Shown to anyone with one of these; none = everyone. */
  abilities?: string[];
  sections: { id: string; title: string; steps: HelpStep[] }[];
  questions: { q: string; a: string }[];
}
