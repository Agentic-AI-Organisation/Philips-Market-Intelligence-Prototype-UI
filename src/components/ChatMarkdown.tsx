import { Component, type ReactNode } from "react";
import "./chat-markdown.css";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class MarkdownErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback ?? (
          <div className="chat-md-error">
            Unable to render formatting. Raw text:
            <pre className="mt-1 whitespace-pre-wrap text-[11px]">
              {String(this.state.error?.message ?? "Unknown error")}
            </pre>
          </div>
        )
      );
    }
    return this.props.children;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

import { Link } from "~/prototype/router";

import { type ChatSource } from "~/api/client";
import { noteSourceHref, sourcesForToken, sourceUrl } from "~/utils/chatSources";
import { BARE_URL_PATTERN, safeHref, splitTrailingPunctuation } from "~/utils/links";
import {
  type NestedItem,
  type ParsedBlock,
  parseBlocks,
  splitListItemContent,
  stripEmoji,
} from "~/utils/chatMarkdownBlocks";

import { SourceChip } from "./chat/SourceChip";

const CITE_BADGE_CLASS =
  "inline-flex h-4 min-w-4 items-center justify-center rounded bg-brand-100 px-1 text-[10px] font-bold text-brand-700 no-underline";
const CITE_LINK_CLASS = `chat-cite ${CITE_BADGE_CLASS} transition-colors hover:bg-brand-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500`;

/**
 * [n] citation badge. Links like the Sources list (ChatSourceItem): a note
 * opens in the app, other sources with a url open in a new tab; a source
 * without a link stays a plain badge.
 */
function CitationBadge({ index, sources }: { index: number; sources?: ChatSource[] }) {
  const source = sources?.find((s) => s.index === index);
  const title = source?.title || `Source ${index}`;
  const noteHref = source ? noteSourceHref(source) : null;
  const url = source && !noteHref ? sourceUrl(source) : null;
  return (
    <sup>
      {noteHref ? (
        <Link to={noteHref} className={CITE_LINK_CLASS} title={title}>
          {index}
        </Link>
      ) : url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className={CITE_LINK_CLASS} title={title}>
          {index}
        </a>
      ) : (
        <span className={CITE_BADGE_CLASS} title={title}>
          {index}
        </span>
      )}
    </sup>
  );
}

function parseInline(text: string, sources?: ChatSource[]): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const lines = text.split("\n");
  // [[src:1,4,7]] is a paragraph's source token (citation_style
  // "paragraph") — one chip, numbers never shown. The last alternative is a
  // bare http(s) link in the text, which becomes clickable (group 12).
  const inline =
    /\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|\*(.+?)\*|__(.+?)__|_(.+?)_|`([^`]+)`|\[(\d+)\]|\[([^\]]+)\]\(([^)]+)\)|\[\[src:(\d+(?:,\d+)*)\]\]/.source;
  const pattern = new RegExp(`(${inline}|(${BARE_URL_PATTERN}))`, "g");

  lines.forEach((line, lineIndex) => {
    if (lineIndex > 0) {
      tokens.push(<br key={`br${lineIndex}`} />);
    }

    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = pattern.exec(line)) !== null) {
      if (match.index > lastIndex) {
        tokens.push(<span key={`t${lineIndex}-${lastIndex}`}>{line.slice(lastIndex, match.index)}</span>);
      }

      if (match[2]) {
        tokens.push(
          <strong key={`s${lineIndex}-${match.index}`} className="font-semibold">
            <em>{match[2]}</em>
          </strong>,
        );
      } else if (match[3]) {
        tokens.push(
          <strong key={`s${lineIndex}-${match.index}`} className="font-semibold">
            {match[3]}
          </strong>,
        );
      } else if (match[4]) {
        tokens.push(
          <em key={`e${lineIndex}-${match.index}`} className="italic">
            {match[4]}
          </em>,
        );
      } else if (match[5]) {
        tokens.push(
          <strong key={`s${lineIndex}-${match.index}`} className="font-semibold">
            {match[5]}
          </strong>,
        );
      } else if (match[6]) {
        tokens.push(
          <em key={`e${lineIndex}-${match.index}`} className="italic">
            {match[6]}
          </em>,
        );
      } else if (match[7]) {
        tokens.push(
          <code key={`c${lineIndex}-${match.index}`} className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-xs text-brand-800">
            {match[7]}
          </code>,
        );
      } else if (match[8]) {
        const citationIndex = parseInt(match[8], 10);
        tokens.push(
          <CitationBadge key={`ref${lineIndex}-${match.index}`} index={citationIndex} sources={sources} />,
        );
      } else if (match[11]) {
        tokens.push(
          <SourceChip key={`src${lineIndex}-${match.index}`} sources={sourcesForToken(match[11], sources)} />,
        );
      } else if (match[12]) {
        const { url, trailing } = splitTrailingPunctuation(match[12]);
        tokens.push(
          <a
            key={`u${lineIndex}-${match.index}`}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-600 underline decoration-brand-100 underline-offset-2 transition-colors [overflow-wrap:anywhere] hover:text-brand-700"
          >
            {url}
          </a>,
        );
        if (trailing) tokens.push(<span key={`ut${lineIndex}-${match.index}`}>{trailing}</span>);
      } else if (match[9] && match[10] && !safeHref(match[10])) {
        // A script/data link from the answer: show its text, never link it.
        tokens.push(<span key={`a${lineIndex}-${match.index}`}>{match[9]}</span>);
      } else if (match[9] && match[10]) {
        tokens.push(
          <a
            key={`a${lineIndex}-${match.index}`}
            href={match[10]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-600 underline decoration-brand-100 underline-offset-2 transition-colors hover:text-brand-700"
          >
            {match[9]}
          </a>,
        );
      }

      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < line.length) {
      tokens.push(<span key={`t${lineIndex}-${lastIndex}`}>{line.slice(lastIndex)}</span>);
    }
  });

  return tokens.length > 0 ? tokens : [text];
}

function renderNestedList(items: NestedItem[], inline: (text: string) => React.ReactNode): React.ReactNode {
  return (
    <ul>
      {items.map((item, idx) => (
        <li key={idx}>
          {inline(item.content)}
          {item.children.length > 0 && renderNestedList(item.children, inline)}
        </li>
      ))}
    </ul>
  );
}

function renderBlock(
  block: ParsedBlock,
  key: string | number,
  sources?: ChatSource[],
): React.ReactNode {
  const inline = (text: string) => parseInline(text, sources);
  switch (block.type) {
    case "heading": {
      const content = inline(block.content);
      const cls = `chat-markdown h${block.level}`;
      switch (block.level) {
        case 1:
          return <h1 key={key} className={cls}>{content}</h1>;
        case 2:
          return <h2 key={key} className={cls}>{content}</h2>;
        case 3:
          return <h3 key={key} className={cls}>{content}</h3>;
        case 4:
          return <h4 key={key} className={cls}>{content}</h4>;
        case 5:
          return <h5 key={key} className={cls}>{content}</h5>;
        default:
          return <h6 key={key} className={cls}>{content}</h6>;
      }
    }
    case "paragraph":
      return (
        <p key={key} className="chat-markdown">
          {inline(block.content)}
        </p>
      );
    case "code":
      return (
        <pre key={key} className="chat-markdown">
          <code>{block.content}</code>
        </pre>
      );
    case "ul":
      return (
        <ul key={key} className="chat-markdown">
          {block.items?.map((item, idx) => {
            const { mainContent, nestedItems } = splitListItemContent(item);
            return (
              <li key={idx}>
                {inline(mainContent)}
                {nestedItems.length > 0 && renderNestedList(nestedItems, inline)}
              </li>
            );
          })}
        </ul>
      );
    case "ol":
      return (
        <ol key={key} className="chat-markdown">
          {block.items?.map((item, idx) => {
            const { mainContent, nestedItems } = splitListItemContent(item);
            return (
              <li key={idx}>
                {inline(mainContent)}
                {nestedItems.length > 0 && renderNestedList(nestedItems, inline)}
              </li>
            );
          })}
        </ol>
      );
    case "blockquote":
      return (
        <blockquote key={key} className="chat-markdown">
          {inline(block.content)}
        </blockquote>
      );
    case "hr":
      return <hr key={key} className="chat-markdown" />;
    case "table": {
      const [header, ...body] = block.rows ?? [];
      return (
        <div key={key} className="my-2 overflow-x-auto">
          <table className="chat-markdown min-w-full">
            <thead>
              <tr>
                {header?.map((cell, ci) => (
                  <th key={ci}>{inline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci}>{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    default:
      return null;
  }
}

interface ChatMarkdownProps {
  content: string;
  className?: string;
  sources?: ChatSource[];
}

export function ChatMarkdown({ content, className = "", sources }: ChatMarkdownProps) {
  const safeContent = stripEmoji(content ?? "");

  let blocks: ParsedBlock[];
  try {
    blocks = parseBlocks(safeContent);
  } catch {
    return (
      <div className={`chat-markdown ${className}`}>
        <div className="chat-md-error">Failed to parse markdown. Showing raw text.</div>
        <p className="mt-1 text-sm">{escapeHtml(safeContent)}</p>
      </div>
    );
  }

  return (
    <MarkdownErrorBoundary
      fallback={
        <div className={`chat-markdown ${className}`}>
          <div className="chat-md-error">Formatting error. Showing raw text.</div>
          <p className="mt-1 text-sm">{escapeHtml(safeContent)}</p>
        </div>
      }
    >
      <div className={`chat-markdown ${className}`}>
        {blocks.map((block, idx) => renderBlock(block, idx, sources))}
      </div>
    </MarkdownErrorBoundary>
  );
}
