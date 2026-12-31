import React, { useState } from 'react';

/**
 * Extracts all referenced post numbers (`>>1004`) from a raw post comment
 * to render clickable backlinks on the quoted posts.
 */
export function extractQuotes(comment: string): number[] {
  const matches = new Set<number>();
  const re = />>(\d{1,9})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(comment)) !== null) {
    const num = Number(m[1]);
    if (Number.isInteger(num) && num > 0) {
      matches.add(num);
    }
  }
  return Array.from(matches);
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function SpoilerSpan({ children }: { children: React.ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      role="button"
      tabIndex={0}
      data-revealed={revealed ? 'true' : 'false'}
      onClick={() => setRevealed((v) => !v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setRevealed((v) => !v);
        }
      }}
      className="chan-spoiler"
      title="Click or hover to reveal spoiler"
    >
      {children}
    </span>
  );
}

interface RenderInlineOptions {
  onQuoteClick?: (postNo: number) => void;
  onQuoteHover?: (postNo: number, rect: DOMRect) => void;
  onQuoteLeave?: () => void;
  knownPostNos?: Set<number>;
  myPostNos?: Set<number>;
}

function renderInline(text: string, opts: RenderInlineOptions, keyPrefix: string): React.ReactNode[] {
  // Tokenize quotes, spoilers, bold, inline code, and safe http/https URLs without innerHTML.
  const pattern =
    /(>>\d{1,9}|\[spoiler\][\s\S]*?\[\/spoiler\]|\*\*[^*\n]+\*\*|`[^`\n]+`|https?:\/\/[^\s<]+)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (token.startsWith('>>')) {
      const no = Number(token.slice(2));
      const exists = !opts.knownPostNos || opts.knownPostNos.has(no);
      const isYou = Boolean(opts.myPostNos?.has(no));
      parts.push(
        <button
          key={key}
          type="button"
          onClick={() => opts.onQuoteClick?.(no)}
          onMouseEnter={(e) =>
            opts.onQuoteHover?.(no, e.currentTarget.getBoundingClientRect())
          }
          onMouseLeave={() => opts.onQuoteLeave?.()}
          className={`inline font-mono-tabular underline decoration-dotted underline-offset-2 cursor-pointer transition-colors ${
            isYou
              ? 'text-[var(--text-title)] font-semibold'
              : exists
                ? 'text-[var(--text-link)] hover:text-[var(--text-link-hover)]'
                : 'text-[var(--text-muted)] line-through'
          }`}
        >
          {`>>${no}${isYou ? ' (You)' : ''}`}
        </button>
      );
    } else if (token.startsWith('[spoiler]') && token.endsWith('[/spoiler]')) {
      const inner = token.slice(9, -10);
      parts.push(
        <SpoilerSpan key={key}>
          {renderInline(inner, opts, `${key}-sp`)}
        </SpoilerSpan>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key}
          className="font-mono-tabular text-[0.9em] px-1 py-0.5 bg-[var(--bg-page)] border border-[var(--border-hairline)] rounded-[2px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (isSafeHttpUrl(token)) {
      parts.push(
        <a
          key={key}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--text-link)] hover:text-[var(--text-link-hover)] underline break-all"
        >
          {token}
        </a>
      );
    } else {
      parts.push(token);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function FormattedComment({
  comment,
  ...opts
}: { comment: string } & RenderInlineOptions) {
  if (!comment) return null;
  const lines = comment.split('\n');

  return (
    <div className="space-y-0.5 break-words leading-[1.55] text-[14.5px] max-w-[74ch]">
      {lines.map((line, i) => {
        if (!line.trim()) {
          return <div key={i} className="h-2.5" aria-hidden="true" />;
        }
        const isGreentext = line.startsWith('>') && !line.startsWith('>>');
        return (
          <p
            key={i}
            className={`m-0 ${isGreentext ? 'text-[var(--text-greentext)]' : ''}`}
          >
            {renderInline(line, opts, `l${i}`)}
          </p>
        );
      })}
    </div>
  );
}
