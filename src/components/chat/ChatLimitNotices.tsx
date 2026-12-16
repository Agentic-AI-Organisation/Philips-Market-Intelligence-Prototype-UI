import {
  AlertTriangle,
  BarChart3,
  Lock,
  MessageSquarePlus,
  Plus,
  X,
} from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import {
  chatLimitReachedText,
  chatLimitWarningText,
  messageCount,
} from '~/utils/chatLimit';

import type { ChatLimitState } from './useChatLimit';

type Tone = 'normal' | 'warning' | 'reached';

function toneOf(limit: ChatLimitState): Tone {
  return limit.reached ? 'reached' : limit.warning ? 'warning' : 'normal';
}

const TONE_STROKE: Record<Tone, string> = {
  normal: 'stroke-emerald-500',
  warning: 'stroke-amber-500',
  reached: 'stroke-red-500',
};

const TONE_BAR: Record<Tone, string> = {
  normal: 'bg-emerald-500',
  warning: 'bg-amber-500',
  reached: 'bg-red-500',
};

const TONE_TEXT: Record<Tone, string> = {
  normal: 'text-emerald-700',
  warning: 'text-amber-700',
  reached: 'text-red-700',
};

function usageSummary(limit: ChatLimitState): string {
  return limit.reached
    ? 'This chat is full'
    : `${limit.percentUsed}% used · ${messageCount(limit.remaining)} left in this chat`;
}

/** A small ring that fills as the chat's messages are used. */
function ProgressRing({ limit, tone }: { limit: ChatLimitState; tone: Tone }) {
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  // Always show a sliver, so an empty chat still reads as a ring.
  const filled = Math.max(limit.percentUsed, 4) / 100;
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      className="-rotate-90 shrink-0"
      aria-hidden="true"
    >
      <circle
        cx="8"
        cy="8"
        r={radius}
        fill="none"
        strokeWidth="2.5"
        className="stroke-slate-200"
      />
      <circle
        cx="8"
        cy="8"
        r={radius}
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - filled)}
        className={`transition-all ${TONE_STROKE[tone]}`}
      />
    </svg>
  );
}

/**
 * Header indicator: a colour-coded ring (green → amber → red) that reveals
 * "% used" on hover or focus and opens the usage details on click.
 */
export function ChatUsageIndicator({ limit }: { limit: ChatLimitState }) {
  const tone = toneOf(limit);
  const summary = usageSummary(limit);
  return (
    <button
      type="button"
      onClick={limit.showUsage}
      title={summary}
      aria-label={`Chat usage: ${summary}. Show details`}
      className="group flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <ProgressRing limit={limit} tone={tone} />
      <span
        aria-hidden="true"
        className={`max-w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:max-w-[5rem] group-focus-visible:max-w-[5rem] ${TONE_TEXT[tone]}`}
      >
        {limit.percentUsed}% used
      </span>
    </button>
  );
}

/** Usage details: messages used, remaining, and the per-chat limit. */
function UsageMeter({ limit, tone }: { limit: ChatLimitState; tone: Tone }) {
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-slate-600">Messages used in this chat</span>
        <span className="text-base font-semibold text-slate-900">
          {limit.used}/{limit.limit}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Messages used in this chat"
        aria-valuemin={0}
        aria-valuemax={limit.limit}
        aria-valuenow={limit.used}
        aria-valuetext={`${limit.used} of ${limit.limit} messages used`}
        className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={`h-full rounded-full transition-all ${TONE_BAR[tone]}`}
          style={{ width: `${limit.percentUsed}%` }}
        />
      </div>
      <div className="mt-2 flex items-baseline justify-between text-xs">
        <span className="text-slate-500">
          {messageCount(limit.remaining)} remaining
        </span>
        <span className={`text-sm font-semibold ${TONE_TEXT[tone]}`}>
          {limit.percentUsed}%
        </span>
      </div>
    </div>
  );
}

// Same buttons as the app's dialogs (admin/ConfirmDialog).
const PRIMARY_BTN =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1';
const SECONDARY_BTN =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1';

/**
 * The chat-limit popup: usage details (from the header indicator), the
 * warning, and — when the chat is full or the user asks for a new chat —
 * a prompt to start a fresh chat. Nothing from this chat is carried over.
 */
export function ChatLimitDialog({
  limit,
  onStartNewChat,
}: {
  limit: ChatLimitState;
  /** Starts a new, blank chat. */
  onStartNewChat?: () => void;
}) {
  const primaryRef = useRef<HTMLButtonElement>(null);
  const { dialog, closeDialog, showNewChatOptions } = limit;
  const choosing =
    Boolean(onStartNewChat) && (dialog === 'reached' || dialog === 'choose');

  useEffect(() => {
    if (!dialog) return;
    primaryRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDialog();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dialog, closeDialog]);

  if (!dialog || typeof document === 'undefined') return null;

  const tone = toneOf(limit);
  const offerNewChat = Boolean(onStartNewChat) && limit.used > 0;

  let icon: ReactNode;
  let title: string;
  let text: string;
  if (dialog === 'reached') {
    icon = (
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-100 text-red-600">
        <Lock size={18} aria-hidden="true" />
      </span>
    );
    title = 'Chat limit reached';
    text = `${chatLimitReachedText(limit)} This conversation stays available to read.`;
  } else if (dialog === 'choose') {
    icon = (
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
        <MessageSquarePlus size={18} aria-hidden="true" />
      </span>
    );
    title = 'Start a new chat';
    text =
      'The new chat starts fresh, without this conversation. This conversation stays available to read.';
  } else if (dialog === 'warning') {
    icon = (
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-600">
        <AlertTriangle size={18} aria-hidden="true" />
      </span>
    );
    title = "You're running low on your chat limit!";
    text = chatLimitWarningText(limit);
  } else {
    icon = (
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
        <BarChart3 size={18} aria-hidden="true" />
      </span>
    );
    title = 'Chat usage';
    text = `Each chat holds up to ${messageCount(limit.limit)} from you. When one is full, start a new chat to keep going.`;
  }

  const confirm = () => {
    closeDialog();
    onStartNewChat?.();
  };

  let actions: ReactNode;
  if (choosing) {
    actions = (
      <>
        <button type="button" onClick={closeDialog} className={SECONDARY_BTN}>
          Not now
        </button>
        <button
          ref={primaryRef}
          type="button"
          onClick={confirm}
          className={PRIMARY_BTN}
        >
          <Plus size={16} aria-hidden="true" />
          Start new chat
        </button>
      </>
    );
  } else if (dialog === 'warning' && offerNewChat) {
    actions = (
      <>
        <button type="button" onClick={closeDialog} className={SECONDARY_BTN}>
          Maybe later
        </button>
        <button
          ref={primaryRef}
          type="button"
          onClick={showNewChatOptions}
          className={PRIMARY_BTN}
        >
          <Plus size={16} aria-hidden="true" />
          Start new chat
        </button>
      </>
    );
  } else {
    actions = (
      <>
        {dialog === 'usage' &&
          offerNewChat &&
          (limit.warning || limit.reached) && (
            <button
              type="button"
              onClick={showNewChatOptions}
              className={SECONDARY_BTN}
            >
              <Plus size={16} aria-hidden="true" />
              Start new chat
            </button>
          )}
        <button
          ref={primaryRef}
          type="button"
          onClick={closeDialog}
          className={PRIMARY_BTN}
        >
          Got it
        </button>
      </>
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="chat-limit-title"
      aria-describedby="chat-limit-text"
    >
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={closeDialog}
        aria-hidden="true"
      />
      <div className="dialog-enter relative max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 shadow-xl">
        <button
          type="button"
          onClick={closeDialog}
          aria-label="Close"
          className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <X size={18} aria-hidden="true" />
        </button>

        {icon}
        <h2
          id="chat-limit-title"
          className="mt-3 pr-8 text-base font-semibold text-gray-900"
        >
          {title}
        </h2>
        <p id="chat-limit-text" className="mt-1.5 text-sm text-slate-600">
          {text}
        </p>

        {dialog === 'usage' && (
          <div className="mt-5">
            <UsageMeter limit={limit} tone={tone} />
          </div>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2">{actions}</div>
      </div>
    </div>,
    document.body
  );
}

function LinkButton({
  label,
  onClick,
  className,
}: {
  label: string;
  onClick: () => void;
  className: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`ml-auto shrink-0 font-semibold underline underline-offset-2 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 ${className}`}
    >
      {label}
    </button>
  );
}

/**
 * Inline notice above the composer: "running low" from the warning level,
 * and the limit message once the chat is full. Nothing below the warning.
 */
export function ChatLimitBanner({
  limit,
  className = '',
}: {
  limit: ChatLimitState;
  className?: string;
}) {
  if (limit.reached) {
    return (
      <div
        role="status"
        className={`flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 ${className}`}
      >
        <Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{chatLimitReachedText(limit)}</span>
        <LinkButton
          label="Start new chat"
          onClick={limit.showNewChatOptions}
          className="text-red-800 hover:text-red-900"
        />
      </div>
    );
  }
  if (!limit.warning) return null;
  return (
    <div
      role="status"
      className={`flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 ${className}`}
    >
      <AlertTriangle
        size={16}
        className="mt-0.5 shrink-0"
        aria-hidden="true"
      />
      <span>
        You're running low: {messageCount(limit.remaining)} left in this chat.
      </span>
      <LinkButton
        label="View usage"
        onClick={limit.showUsage}
        className="text-amber-900 hover:text-amber-950"
      />
    </div>
  );
}
