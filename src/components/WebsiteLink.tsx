import { websiteHref } from '~/utils/links';

/**
 * An account's website: a link (new tab) when it looks like one, otherwise
 * the text as it came, or "—" when there is none.
 */
export function WebsiteLink({ website }: { website?: string | null }) {
  const text = website?.trim();
  if (!text) return <>—</>;
  const href = websiteHref(text);
  if (!href) return <>{text}</>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={text}
      className="text-brand-600 hover:text-brand-800 hover:underline"
    >
      {text}
    </a>
  );
}
