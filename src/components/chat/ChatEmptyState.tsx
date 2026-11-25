import {
  Activity,
  Building2,
  FileText,
  MessageSquare,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';

import type { QuickPrompt } from '~/api/prompts';

export type EmptyStateVariant = 'choose-account' | 'ready';

interface ChatEmptyStateProps {
  variant: EmptyStateVariant;
  /** Quick prompts from GET /quick-prompts — the card grid. */
  prompts: QuickPrompt[];
  promptsLoading: boolean;
  /** Called with the chosen prompt's text (what gets sent to /query). */
  onPickPrompt: (promptText: string) => void;
}

const THEMES = [
  {
    bg: 'bg-emerald-50 text-emerald-600',
    icon: Users,
    defaultDesc: 'Staffing ratios & seasonal capacity',
  },
  {
    bg: 'bg-sky-50 text-sky-600',
    icon: TrendingUp,
    defaultDesc: 'New clinics, tenders & capital plans',
  },
  {
    bg: 'bg-violet-50 text-violet-600',
    icon: FileText,
    defaultDesc: 'Executive summary & pain points',
  },
  {
    bg: 'bg-indigo-50 text-indigo-600',
    icon: Sparkles,
    defaultDesc: 'Key account intelligence & metrics',
  },
  {
    bg: 'bg-amber-50 text-amber-600',
    icon: Building2,
    defaultDesc: 'Competitive overview & RFP analysis',
  },
  {
    bg: 'bg-rose-50 text-rose-600',
    icon: Activity,
    defaultDesc: 'Clinical insights & department signals',
  },
];

const DEFAULT_PROMPTS = [
  {
    id: 'default-1',
    name: 'Workforce & patient volume',
    desc: 'Staffing ratios & seasonal capacity',
    prompt_text:
      'What are the workforce capacity, patient volume, and staffing ratio signals for this account?',
  },
  {
    id: 'default-2',
    name: 'Growth & expansion signals',
    desc: 'New clinics, tenders & capital plans',
    prompt_text:
      'Summarize recent growth, expansion signals, new clinics, and capital investment plans.',
  },
  {
    id: 'default-3',
    name: 'Pre-call briefing: full snapshot',
    desc: 'Executive summary & pain points',
    prompt_text:
      'Provide a complete executive pre-call briefing with account snapshot, key challenges, and pain points.',
  },
];

/**
 * Enterprise AI Healthcare Assistant Workspace empty state:
 * Hero icon badge, main greeting heading, descriptive copy,
 * and prompt cards / suggestion chips in a 3-column responsive grid.
 */
export function ChatEmptyState({
  variant,
  prompts,
  promptsLoading,
  onPickPrompt,
}: ChatEmptyStateProps) {
  const chooseAccount = variant === 'choose-account';

  const displayPrompts =
    prompts.length > 0
      ? prompts.slice(0, 6)
      : DEFAULT_PROMPTS;

  return (
    <div
      className="my-auto max-w-2xl mx-auto w-full text-center flex flex-col items-center justify-center pt-2 pb-6"
      data-purpose="empty-state-greeting"
    >
      {/* Hero Icon Badge */}
      <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-brand-600 shadow-xs shadow-indigo-100/50 mb-6 group cursor-default transition-transform hover:scale-105 duration-200">
        <MessageSquare className="w-8 h-8 stroke-[1.8]" />
      </div>

      {/* Main Greeting Heading */}
      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mb-2.5">
        {chooseAccount ? 'Choose a target account' : 'Ready when you are'}
      </h1>

      {/* Subtitle / Descriptive Copy */}
      <p className="text-sm text-slate-500 max-w-md mx-auto mb-8 font-normal leading-relaxed">
        {chooseAccount
          ? 'Select a target account from the dropdown above to unlock clinical metrics, signals, and intelligence.'
          : 'Ask questions about your selected account, explore clinical metrics, or pick a suggested brief below.'}
      </p>

      {/* Prompt Cards / Suggestion Chips Grid */}
      {!chooseAccount && promptsLoading && (
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full"
          data-purpose="prompt-suggestion-chips"
        >
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="flex flex-col items-start p-4 bg-white border border-slate-200/90 rounded-xl text-left shadow-xs animate-pulse"
            >
              <div className="w-8 h-8 rounded-lg bg-slate-100 mb-2.5" />
              <div className="h-3.5 w-3/4 rounded bg-slate-200 mb-2" />
              <div className="h-2.5 w-1/2 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      )}

      {!chooseAccount && !promptsLoading && (
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full"
          data-purpose="prompt-suggestion-chips"
        >
          {displayPrompts.map((prompt, idx) => {
            const theme = THEMES[idx % THEMES.length];
            const Icon = theme.icon;
            const desc =
              'desc' in prompt && typeof prompt.desc === 'string'
                ? prompt.desc
                : prompt.prompt_text.length > 40
                  ? prompt.prompt_text
                  : theme.defaultDesc;

            return (
              <button
                key={prompt.id}
                type="button"
                onClick={() => onPickPrompt(prompt.prompt_text)}
                title={prompt.prompt_text}
                className="group flex flex-col items-start p-4 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-brand-300 rounded-xl text-left transition-all duration-150 shadow-xs hover:shadow-md"
              >
                <div
                  className={`w-8 h-8 rounded-lg ${theme.bg} flex items-center justify-center mb-2.5 group-hover:scale-110 transition-transform`}
                >
                  <Icon className="w-4 h-4 stroke-2" />
                </div>
                <span className="text-xs font-semibold text-slate-800 group-hover:text-brand-600 transition-colors">
                  {prompt.name}
                </span>
                <span className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                  {desc}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
