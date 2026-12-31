import React from 'react';
import type { Board, ModlogEntry } from '../../shared/types';
import { formatTimestamp } from '../lib/format';

export function ModlogView({ entries }: { entries: ModlogEntry[] }) {
  return (
    <div className="max-w-[1040px] mx-auto px-4 py-8 space-y-5">
      <header className="pb-4 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-title)] m-0">
          Public Moderation Log
        </h1>
        <p className="text-[13.5px] text-[var(--text-muted)] m-0 mt-1">
          Every deletion, ban, sticky, lock, and configuration change is recorded transparently without exposing raw poster IPs.
        </p>
      </header>

      <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-x-auto">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead className="bg-[var(--bg-header)] border-b border-[var(--border-hairline)] text-[12px] text-[var(--text-muted)]">
            <tr>
              <th className="px-3.5 py-2.5 font-semibold">Timestamp</th>
              <th className="px-3.5 py-2.5 font-semibold">Actor</th>
              <th className="px-3.5 py-2.5 font-semibold">Action</th>
              <th className="px-3.5 py-2.5 font-semibold">Target</th>
              <th className="px-3.5 py-2.5 font-semibold">Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {entries.map((e) => (
              <tr key={e.id} className="hover:bg-[var(--bg-surface-alt)]">
                <td className="px-3.5 py-2.5 font-mono-tabular text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                  {formatTimestamp(e.timestamp)}
                </td>
                <td className="px-3.5 py-2.5 font-mono-tabular text-[12.5px]">
                  {e.actor} <span className="text-[var(--text-muted)]">({e.role})</span>
                </td>
                <td className="px-3.5 py-2.5 font-medium">{e.action.replace('_', ' ')}</td>
                <td className="px-3.5 py-2.5 font-mono-tabular text-[var(--text-subject)]">
                  {e.target}
                </td>
                <td className="px-3.5 py-2.5 text-[var(--text-muted)]">{e.reason || '—'}</td>
              </tr>
            ))}
            {entries.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-[var(--text-muted)]">
                  No moderation actions logged yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export function RulesView({ boards }: { boards: Board[] }) {
  return (
    <div className="max-w-[960px] mx-auto px-4 py-8 space-y-6">
      <header className="pb-4 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-title)] m-0">
          Rules, Formatting &amp; Public JSON API
        </h1>
        <p className="text-[13.5px] text-[var(--text-muted)] m-0 mt-1">
          Board guidelines, safe markup syntax, privacy guarantees, and vichan-compatible read-only endpoints.
        </p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2.5">
          <h2 className="text-[15px] font-semibold text-[var(--text-subject)] m-0">
            Global Posting Rules
          </h2>
          <ol className="pl-5 space-y-1.5 text-[13.5px] text-[var(--text-primary)] m-0 leading-relaxed">
            <li>Respect each board’s topic and image rules.</li>
            <li>No spam, flooding, or automated posting scripts.</li>
            <li>Do not share private keys, raw credentials, or personal data.</li>
            <li>Use the report flag instead of bumping rule-breaking threads.</li>
            <li>Staff actions appear in the public modlog for transparency.</li>
          </ol>
        </section>

        <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2.5">
          <h2 className="text-[15px] font-semibold text-[var(--text-subject)] m-0">
            Safe Markup &amp; Tripcodes
          </h2>
          <div className="space-y-2 text-[13px] text-[var(--text-primary)] font-mono-tabular">
            <div>&gt;quote line → greentext</div>
            <div>&gt;&gt;1001 → quote link &amp; hover preview</div>
            <div>[spoiler]text[/spoiler] → hover/click reveal</div>
            <div>**bold** · `inline code`</div>
            <div>Name#secret → salted SHA-256 tripcode (!…)</div>
            <div>Name##secret → server HMAC tripcode (!!…)</div>
          </div>
          <p className="text-[12px] text-[var(--text-muted)] m-0 pt-1">
            All posts are tokenized into safe React nodes — raw HTML injection is impossible.
          </p>
        </section>
      </div>

      <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
        <h2 className="text-[15px] font-semibold text-[var(--text-subject)] m-0">
          Per-Board Guidelines
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {boards.map((b) => (
            <div key={b.slug} className="space-y-1">
              <div className="font-mono-tabular text-[13.5px] font-semibold text-[var(--text-title)]">
                /{b.slug}/ — {b.title}
              </div>
              <ul className="pl-5 text-[12.5px] text-[var(--text-primary)] space-y-0.5 m-0">
                {b.rules.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
        <h2 className="text-[15px] font-semibold text-[var(--text-subject)] m-0">
          Read-Only JSON API (vichan-style)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12.5px] font-mono-tabular text-[var(--text-primary)]">
          <div className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)]">
            GET /api/boards.json
          </div>
          <div className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)]">
            GET /api/:board/catalog.json
          </div>
          <div className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)]">
            GET /api/:board/threads.json
          </div>
          <div className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)]">
            GET /api/:board/thread/:id.json
          </div>
        </div>
      </section>
    </div>
  );
}
