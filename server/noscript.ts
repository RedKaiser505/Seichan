import type { Board, Post, ThreadDetail, ThreadSummary } from '../shared/types.js';

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSafeComment(raw: string, validNos?: Set<number>): string {
  const lines = raw.split('\n');
  return lines
    .map((line) => {
      const escaped = escapeHtml(line);
      // Format >>postNo links safely on already-escaped text
      const withQuotes = escaped.replace(/&gt;&gt;(\d{1,12})/g, (_m, num) => {
        const n = Number(num);
        if (validNos && validNos.has(n)) {
          return `<a class="qlink" href="#p${n}">&gt;&gt;${n}</a>`;
        }
        return `<span class="qlink">&gt;&gt;${n}</span>`;
      });
      if (/^&gt;(?!&gt;)/.test(escaped)) {
        return `<span class="greentext">${withQuotes}</span>`;
      }
      return withQuotes;
    })
    .join('<br>\n');
}

function renderMediaHtml(post: Post): string {
  const atts =
    Array.isArray(post.attachments) && post.attachments.length > 0
      ? post.attachments
      : post.attachment
        ? [post.attachment]
        : [];
  if (atts.length === 0) return '';

  return `<div class="media-grid">${atts
    .map((att) => {
      const safeUrl = att.url.startsWith('/uploads/') || att.url.startsWith('/src/assets/')
        ? escapeHtml(att.url)
        : '';
      if (!safeUrl) return '';
      const safeThumb = att.thumbnailUrl && (att.thumbnailUrl.startsWith('/uploads/') || att.thumbnailUrl.startsWith('/src/assets/'))
        ? escapeHtml(att.thumbnailUrl)
        : safeUrl;
      const label = escapeHtml(att.originalName);
      if (att.kind === 'video' || att.mime.startsWith('video/')) {
        return `<figure class="media-item">
          <video controls preload="metadata" poster="${safeThumb}" src="${safeUrl}"></video>
          <figcaption>${label} (${att.width}×${att.height})</figcaption>
        </figure>`;
      }
      return `<figure class="media-item">
        <a href="${safeUrl}" target="_blank" rel="noopener noreferrer">
          <img src="${safeThumb}" alt="${label}" loading="lazy">
        </a>
        <figcaption>${label} (${att.width}×${att.height})</figcaption>
      </figure>`;
    })
    .join('')}</div>`;
}

function renderPostHtml(
  post: Post,
  isOp: boolean,
  validNos?: Set<number>,
  openHref?: string
): string {
  const subjectHtml = post.subject
    ? `<span class="subject">${escapeHtml(post.subject)}</span> `
    : '';
  const nameHtml = `<span class="name">${escapeHtml(post.name)}</span>`;
  const tripHtml = post.tripcode
    ? ` <span class="trip">${escapeHtml(post.tripcode)}</span>`
    : '';
  const maskHtml = post.maskName
    ? ` <span class="mask">[${escapeHtml(post.maskName)}]</span>`
    : '';
  const idHtml = post.posterId
    ? ` <span class="pid">ID:${escapeHtml(post.posterId)}</span>`
    : '';
  const flagsHtml = [
    post.sticky ? '<span class="flag">[Sticky]</span>' : '',
    post.locked ? '<span class="flag">[Locked]</span>' : '',
    post.options?.sage ? '<span class="flag">[sage]</span>' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const timeHtml = `<time datetime="${escapeHtml(post.createdAt)}">${escapeHtml(
    post.createdAt.replace('T', ' ').slice(0, 16)
  )}</time>`;

  return `<article id="p${post.no}" class="post ${isOp ? 'post-op' : 'post-reply'}">
    <header class="post-head">
      ${subjectHtml}${nameHtml}${tripHtml}${maskHtml}${idHtml} ${flagsHtml}
      ${timeHtml}
      <a class="pno" href="#p${post.no}">No.${post.no}</a>
      ${openHref ? `<a class="open-link" href="${escapeHtml(openHref)}">[Open Thread]</a>` : ''}
    </header>
    ${renderMediaHtml(post)}
    <div class="comment">${formatSafeComment(post.comment || '', validNos)}</div>
    ${post.bannedNotice ? `<div class="banned">${escapeHtml(post.bannedNotice)}</div>` : ''}
  </article>`;
}

function layoutShell(title: string, boards: Board[], bodyHtml: string): string {
  const boardLinks = boards
    .map(
      (b) =>
        `<a href="/noscript/${encodeURIComponent(b.slug)}">/${escapeHtml(b.slug)}/</a>`
    )
    .join(' / ');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${escapeHtml(title)} — Seichan No-JS</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: system-ui, -apple-system, sans-serif;
      background: #0c0e13; color: #e2e6ef; font-size: 14px; line-height: 1.5;
    }
    a { color: #7aa7ff; text-decoration: none; }
    a:hover { text-decoration: underline; }
    header.topbar {
      padding: 10px 16px; background: #131720; border-bottom: 1px solid #262c3a;
      display: flex; flex-wrap: wrap; align-items: center; gap: 12px;
    }
    .brand { font-weight: 700; color: #ff8e88; font-size: 16px; }
    .navlinks { font-family: ui-monospace, monospace; font-size: 13px; color: #8c95aa; }
    .right-link { margin-left: auto; font-size: 12.5px; }
    main { max-width: 1040px; margin: 0 auto; padding: 20px 16px 40px; }
    h1 { margin: 0 0 6px; font-size: 22px; color: #ff8e88; }
    .sub { margin: 0 0 18px; color: #9aa3b5; font-size: 13.5px; }
    .card { background: #141822; border: 1px solid #262c3a; padding: 14px; margin-bottom: 14px; }
    .thread-block { border-bottom: 1px solid #262c3a; padding-bottom: 18px; margin-bottom: 20px; }
    .post-reply {
      background: #141822; border: 1px solid #262c3a; padding: 10px 14px;
      margin: 8px 0 0 18px; display: block;
    }
    .post-head { font-size: 13px; margin-bottom: 6px; color: #9aa3b5; display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
    .subject { color: #e2b86d; font-weight: 600; }
    .name { color: #67d49a; font-weight: 600; }
    .trip { color: #67d49a; font-family: ui-monospace, monospace; font-size: 12px; }
    .mask { color: #7aa7ff; font-size: 12px; }
    .pid { font-family: ui-monospace, monospace; font-size: 12px; }
    .flag { color: #ff8e88; font-size: 12px; font-weight: 600; }
    .pno { font-family: ui-monospace, monospace; color: #9aa3b5; }
    .open-link { font-weight: 600; margin-left: auto; }
    .comment { word-break: break-word; }
    .greentext { color: #8ad17a; }
    .qlink { color: #ff8e88; font-family: ui-monospace, monospace; }
    .media-grid { display: flex; flex-wrap: wrap; gap: 10px; margin: 8px 0; }
    .media-item { margin: 0; max-width: 260px; }
    .media-item img, .media-item video { max-width: 240px; max-height: 220px; display: block; border: 1px solid #262c3a; background: #090b0f; }
    .media-item figcaption { font-size: 11px; color: #8c95aa; font-family: ui-monospace, monospace; margin-top: 3px; word-break: break-all; }
    .banned { color: #f87171; font-weight: 700; margin-top: 6px; }
    .omitted { margin: 8px 0 0 18px; font-size: 12.5px; color: #9aa3b5; }
    footer { text-align: center; padding: 18px; border-top: 1px solid #262c3a; color: #8c95aa; font-size: 12px; }
  </style>
</head>
<body>
  <header class="topbar">
    <a class="brand" href="/noscript">Seichan (No-JS Mode)</a>
    <nav class="navlinks">[ ${boardLinks} ]</nav>
    <a class="right-link" href="/">Interactive App →</a>
  </header>
  <main>${bodyHtml}</main>
  <footer>Seichan Static No-JS Reader · Zero client scripts · Strict text escaping</footer>
</body>
</html>`;
}

export function renderNoscriptDirectory(boards: Board[], overboard: ThreadSummary[]): string {
  const boardsHtml = boards
    .map(
      (b) => `<div class="card">
        <div><a href="/noscript/${encodeURIComponent(b.slug)}"><strong>/${escapeHtml(b.slug)}/ — ${escapeHtml(b.title)}</strong></a></div>
        <div class="sub" style="margin:4px 0 6px;">${escapeHtml(b.subtitle)}</div>
        <div class="navlinks">${b.threadCount} themes · ${b.imageCount ?? 0} images · ${b.postCount} posts</div>
      </div>`
    )
    .join('');

  const overHtml = overboard
    .slice(0, 20)
    .map((t) => {
      const href = `/noscript/${encodeURIComponent(t.op.board)}/thread/${t.op.no}`;
      return `<div class="card">
        <div class="post-head">
          <a href="/noscript/${encodeURIComponent(t.op.board)}"><strong>/${escapeHtml(t.op.board)}/</strong></a>
          ${t.op.subject ? `<span class="subject">${escapeHtml(t.op.subject)}</span>` : ''}
          <span class="navlinks">${t.imageCount} img · ${t.replyCount} replies</span>
          <a class="open-link" href="${escapeHtml(href)}">Open Thread →</a>
        </div>
        ${renderMediaHtml(t.op)}
        <div class="comment">${formatSafeComment((t.op.comment || '').slice(0, 320))}</div>
      </div>`;
    })
    .join('');

  return layoutShell(
    'Overboard & Directory',
    boards,
    `<h1>Seichan Directory &amp; Overboard</h1>
     <p class="sub">Pure HTML read-only mode (compatible with Tor Browser Safest / NoScript).</p>
     <h2>Boards</h2>
     ${boardsHtml}
     <h2 style="margin-top:28px;">Recent Overboard Themes</h2>
     ${overHtml}`
  );
}

export function renderNoscriptBoard(
  board: Board,
  boards: Board[],
  threads: ThreadSummary[]
): string {
  const threadsHtml =
    threads.length === 0
      ? '<div class="card">No threads on this board yet.</div>'
      : threads
          .map((t) => {
            const threadHref = `/noscript/${encodeURIComponent(board.slug)}/thread/${t.op.no}`;
            const validNos = new Set([t.op.no, ...t.replies.map((r) => r.no)]);
            const repliesHtml = t.replies
              .map((r) => renderPostHtml(r, false, validNos))
              .join('');
            const omittedHtml =
              t.omittedPosts > 0
                ? `<div class="omitted">${t.omittedPosts} post(s) and ${t.omittedImages} image(s) omitted. <a href="${escapeHtml(threadHref)}">View full theme</a>.</div>`
                : '';
            return `<section class="thread-block">
              ${renderPostHtml(t.op, true, validNos, threadHref)}
              ${omittedHtml}
              ${repliesHtml}
            </section>`;
          })
          .join('');

  return layoutShell(
    `/${board.slug}/ — ${board.title}`,
    boards,
    `<h1>/${escapeHtml(board.slug)}/ — ${escapeHtml(board.title)}</h1>
     <p class="sub">${escapeHtml(board.subtitle)} · ${threads.length} themes</p>
     ${threadsHtml}`
  );
}

export function renderNoscriptThread(
  detail: ThreadDetail,
  boards: Board[]
): string {
  const validNos = new Set([detail.op.no, ...detail.replies.map((r) => r.no)]);
  const repliesHtml = detail.replies
    .map((r) => renderPostHtml(r, false, validNos))
    .join('');

  return layoutShell(
    `/${detail.board.slug}/ No.${detail.op.no}`,
    boards,
    `<p><a href="/noscript/${encodeURIComponent(detail.board.slug)}">← Back to /${escapeHtml(detail.board.slug)}/</a></p>
     <h1>${escapeHtml(detail.op.subject || `Theme No.${detail.op.no}`)}</h1>
     <p class="sub">${detail.imageCount} images · ${detail.replyCount} replies</p>
     ${renderPostHtml(detail.op, true, validNos)}
     ${repliesHtml}`
  );
}
