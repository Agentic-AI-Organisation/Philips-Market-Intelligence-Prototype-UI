import { splitLinks } from '~/utils/links';

const LINK_CLASS =
  'text-brand-600 underline decoration-brand-200 underline-offset-2 [overflow-wrap:anywhere] hover:text-brand-800';

/** Plain text whose http(s) links are clickable (open in a new tab). */
export function LinkifiedText({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((part, i) =>
        part.kind === 'link' ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            className={LINK_CLASS}
          >
            {part.text}
          </a>
        ) : (
          part.text
        )
      )}
    </>
  );
}
