import React, { useState } from 'react';
import {
  Ban as BanIcon,
  Eye,
  EyeOff,
  Flag,
  ImageOff,
  Lock,
  Pin,
  Trash2,
  Unlock,
} from 'lucide-react';
import type {
  Attachment,
  AuthSessionUser,
  Post,
  ThreadStyle,
} from '../../shared/types';
import {
  formatBytes,
  formatDuration,
  formatRelativeTime,
  formatTimestamp,
  getThumbUrl,
  isVideoAttachment,
  posterIdColor,
} from '../lib/format';
import { FormattedComment } from '../lib/markup';

interface PostCardProps {
  post: Post;
  isOp?: boolean;
  threadStyle?: ThreadStyle;
  backlinks?: number[];
  knownPostNos?: Set<number>;
  myPostNos?: Set<number>;
  isYou?: boolean;
  highlighted?: boolean;
  isHidden?: boolean;
  filteredBy?: string | null;
  relativeTimestamps?: boolean;
  compactMode?: boolean;
  forceExpanded?: boolean;
  showThreadMasks?: boolean;
  showBoardTag?: boolean;
  staffUser?: AuthSessionUser | null;
  onQuoteNumber: (postNo: number) => void;
  onQuoteClick: (postNo: number) => void;
  onQuoteHover: (postNo: number, rect: DOMRect) => void;
  onQuoteLeave: () => void;
  onImageHover?: (post: Post, rect: DOMRect) => void;
  onImageLeave?: () => void;
  onToggleHide?: (postNo: number) => void;
  onReport?: (post: Post) => void;
  onOpenLightbox?: (post: Post, attachment?: Attachment) => void;
  onStaffDelete?: (post: Post) => void;
  onStaffBan?: (post: Post) => void;
  onStaffToggleFlag?: (post: Post, flag: 'sticky' | 'locked') => void;
  extraOpActions?: React.ReactNode;
}

export function PostImage({
  post,
  expanded,
  threadStyle = 'classic',
  onToggleExpand,
  onOpenLightbox,
  onImageHover,
  onImageLeave,
}: {
  post: Post;
  expanded: boolean;
  threadStyle?: ThreadStyle;
  onToggleExpand: () => void;
  onOpenLightbox?: (post: Post, attachment?: Attachment) => void;
  onImageHover?: (post: Post, rect: DOMRect) => void;
  onImageLeave?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const [spoilerRevealed, setSpoilerRevealed] = useState(!post.attachment?.spoiler);
  const att = post.attachment;
  if (!att) return null;
  const isVideo = isVideoAttachment(att);
  const isFeed = threadStyle === 'feed';

  if (failed) {
    return (
      <div className="flex flex-col items-center justify-center w-44 h-32 bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] text-[var(--text-muted)] text-xs p-3 text-center shrink-0">
        <ImageOff className="w-5 h-5 mb-1.5 opacity-70" />
        <span className="truncate max-w-full">{att.originalName}</span>
      </div>
    );
  }

  if (isVideo) {
    return (
      <div className={expanded ? 'w-full mb-2' : 'float-none sm:float-left sm:mr-4 mb-2 shrink-0'}>
        <div
          className={`relative border border-[var(--border-hairline)] bg-black overflow-hidden ${
            expanded
              ? 'max-w-full'
              : isFeed
                ? 'max-w-[320px] sm:max-w-[340px]'
                : 'max-w-[260px] sm:max-w-[240px]'
          }`}
        >
          {!spoilerRevealed ? (
            <button
              type="button"
              onClick={() => setSpoilerRevealed(true)}
              className="w-48 h-32 flex flex-col items-center justify-center gap-1 bg-[var(--bg-surface-alt)] text-[var(--text-primary)] text-xs cursor-pointer"
            >
              <span>Spoiler video</span>
              <span className="text-[11px] text-[var(--text-muted)]">Click to reveal</span>
            </button>
          ) : (
            <video
              src={att.url}
              poster={att.thumbnailUrl}
              controls
              loop
              muted
              playsInline
              preload="metadata"
              onError={() => setFailed(true)}
              className={`block ${
                expanded
                  ? 'max-w-full max-h-[75vh] w-auto h-auto'
                  : isFeed
                    ? 'max-w-[320px] sm:max-w-[340px] max-h-[280px] w-auto h-auto'
                    : 'max-w-[260px] sm:max-w-[240px] max-h-[210px] w-auto h-auto'
              }`}
            />
          )}
        </div>
        <div className="mt-1 flex items-center gap-2 text-[11px] font-mono-tabular text-[var(--text-muted)]">
          <span className="uppercase">{att.mime === 'video/webm' ? 'WEBM' : 'MP4'}</span>
          {att.durationSec ? <span>{formatDuration(att.durationSec)}</span> : null}
          {spoilerRevealed && onOpenLightbox && (
            <button
              type="button"
              onClick={() => onOpenLightbox(post, att)}
              className="text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline cursor-pointer font-sans"
            >
              Full view
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={expanded ? 'w-full mb-2' : 'float-none sm:float-left sm:mr-4 mb-2 shrink-0'}>
      <button
        type="button"
        onClick={() => {
          if (!spoilerRevealed) {
            setSpoilerRevealed(true);
            return;
          }
          onToggleExpand();
        }}
        onContextMenu={(e) => {
          if (onOpenLightbox && spoilerRevealed) {
            e.preventDefault();
            onOpenLightbox(post, att);
          }
        }}
        onMouseEnter={(e) => {
          if (spoilerRevealed && !expanded) {
            onImageHover?.(post, e.currentTarget.getBoundingClientRect());
          }
        }}
        onMouseLeave={() => onImageLeave?.()}
        className={`group block text-left cursor-pointer border border-[var(--border-hairline)] bg-[var(--bg-input)] overflow-hidden transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-bg)] ${
          expanded
            ? 'max-w-full'
            : isFeed
              ? 'max-w-[280px] sm:max-w-[300px]'
              : 'max-w-[220px] sm:max-w-[200px]'
        }`}
        title={
          !spoilerRevealed
            ? 'Click to reveal spoiler image'
            : expanded
              ? 'Click to shrink image'
              : 'Click to expand inline'
        }
      >
        <img
          src={expanded ? att.url : getThumbUrl(att)}
          alt={att.originalName}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className={`block transition-opacity duration-150 ${
            expanded
              ? 'max-w-full max-h-[75vh] w-auto h-auto object-contain'
              : isFeed
                ? 'w-auto h-auto max-w-[280px] sm:max-w-[300px] max-h-[260px] object-cover'
                : 'w-auto h-auto max-w-[220px] sm:max-w-[200px] max-h-[190px] object-cover'
          } ${!spoilerRevealed ? 'blur-xl scale-105 opacity-70' : ''}`}
        />
        {!spoilerRevealed && (
          <div className="px-2 py-1 text-[11px] font-medium text-center text-[var(--text-primary)] bg-[var(--bg-surface)]">
            Spoiler image — click to view
          </div>
        )}
      </button>
      {spoilerRevealed && onOpenLightbox && (
        <button
          type="button"
          onClick={() => onOpenLightbox(post, att)}
          className="mt-1 text-[11px] text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline cursor-pointer"
        >
          Full view
        </button>
      )}
    </div>
  );
}

function MultiPostImages({
  post,
  attachments,
  expanded,
  onOpenLightbox,
  onImageHover,
  onImageLeave,
}: {
  post: Post;
  attachments: Attachment[];
  expanded: boolean;
  onOpenLightbox?: (post: Post, attachment?: Attachment) => void;
  onImageHover?: (post: Post, rect: DOMRect) => void;
  onImageLeave?: () => void;
}) {
  const [revealedAll, setRevealedAll] = useState(
    !attachments.some((a) => a.spoiler)
  );
  return (
    <div
      className={`grid gap-2 mb-2.5 ${
        expanded
          ? 'grid-cols-1 sm:grid-cols-2'
          : attachments.length === 2
            ? 'grid-cols-2 max-w-[420px]'
            : 'grid-cols-2 sm:grid-cols-4 max-w-[680px]'
      }`}
    >
      {attachments.map((att, idx) => {
        const isVideo = isVideoAttachment(att);
        return (
          <button
            key={`${att.filename}-${idx}`}
            type="button"
            onClick={() => {
              if (!revealedAll) {
                setRevealedAll(true);
                return;
              }
              onOpenLightbox?.(post, att);
            }}
            onMouseEnter={(e) => {
              if (revealedAll && !expanded && idx === 0 && !isVideo) {
                onImageHover?.(post, e.currentTarget.getBoundingClientRect());
              }
            }}
            onMouseLeave={() => onImageLeave?.()}
            className={`group relative overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-input)] cursor-pointer ${
              expanded ? 'max-h-[70vh]' : 'aspect-square'
            }`}
            title={`${att.originalName} (${att.width}×${att.height})`}
          >
            {isVideo && !att.thumbnailUrl ? (
              <video
                src={att.url}
                muted
                playsInline
                preload="metadata"
                className={`w-full h-full object-cover ${!revealedAll ? 'blur-lg opacity-70' : ''}`}
              />
            ) : (
              <img
                src={expanded && !isVideo ? att.url : getThumbUrl(att)}
                alt={att.originalName}
                referrerPolicy="no-referrer"
                loading="lazy"
                className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-150 ${
                  !revealedAll ? 'blur-lg opacity-70' : ''
                }`}
              />
            )}
            {isVideo && (
              <span className="absolute top-1 left-1 px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold bg-black/80 text-white uppercase">
                {att.mime === 'video/webm' ? 'WEBM' : 'MP4'}
                {att.durationSec ? ` · ${formatDuration(att.durationSec)}` : ''}
              </span>
            )}
            {!revealedAll && (
              <span className="absolute inset-0 flex items-center justify-center text-[11px] font-medium text-white bg-black/45">
                Spoiler
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function PostCard({
  post,
  isOp = false,
  threadStyle = 'classic',
  backlinks = [],
  knownPostNos,
  myPostNos,
  isYou = false,
  highlighted = false,
  isHidden = false,
  filteredBy = null,
  relativeTimestamps = false,
  compactMode = false,
  forceExpanded = false,
  showThreadMasks = true,
  showBoardTag = false,
  staffUser,
  onQuoteNumber,
  onQuoteClick,
  onQuoteHover,
  onQuoteLeave,
  onImageHover,
  onImageLeave,
  onToggleHide,
  onReport,
  onOpenLightbox,
  onStaffDelete,
  onStaffBan,
  onStaffToggleFlag,
  extraOpActions,
}: PostCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [filterRevealed, setFilterRevealed] = useState(false);
  const isImgExpanded = expanded || forceExpanded;

  const canDelete = Boolean(staffUser);
  const canMod = staffUser?.role === 'mod' || staffUser?.role === 'admin';

  if (filteredBy && !filterRevealed && !isOp) {
    return (
      <div
        id={`p${post.no}`}
        className="flex items-center gap-3 px-3 py-1.5 text-xs text-[var(--text-muted)] bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)]"
      >
        <span className="font-mono-tabular">No.{post.no}</span>
        <span>Filtered ({filteredBy})</span>
        <button
          type="button"
          onClick={() => setFilterRevealed(true)}
          className="inline-flex items-center gap-1 text-[var(--text-link)] hover:underline cursor-pointer ml-auto"
        >
          <Eye className="w-3.5 h-3.5" />
          Show
        </button>
      </div>
    );
  }

  if (isHidden && !isOp) {
    return (
      <div
        id={`p${post.no}`}
        className="flex items-center gap-3 px-3 py-1.5 text-xs text-[var(--text-muted)] bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)]"
      >
        <span className="font-mono-tabular">No.{post.no}</span>
        <span>Post hidden</span>
        {onToggleHide && (
          <button
            type="button"
            onClick={() => onToggleHide(post.no)}
            className="inline-flex items-center gap-1 text-[var(--text-link)] hover:underline cursor-pointer ml-auto"
          >
            <Eye className="w-3.5 h-3.5" />
            Show
          </button>
        )}
      </div>
    );
  }

  const wrapperClass = (() => {
    const padOp = compactMode ? 'p-2.5' : 'p-3.5 sm:p-4';
    const padReply = compactMode ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5';
    const flashClass = highlighted ? 'post-flash' : '';

    if (threadStyle === 'wide') {
      return isOp
        ? `w-full ${padOp} bg-[var(--bg-surface-alt)]/55 border border-[var(--border-hairline)] ${flashClass}`
        : `w-full ${compactMode ? 'px-3 py-2' : 'px-4 py-3'} bg-[var(--bg-surface)] border border-[var(--border-hairline)] ${flashClass}`;
    }
    if (threadStyle === 'feed') {
      return isOp
        ? `w-full ${compactMode ? 'p-3' : 'p-4'} bg-[var(--bg-surface)] border border-[var(--border-strong)] ${flashClass}`
        : `w-full ${compactMode ? 'p-3' : 'p-4'} bg-[var(--bg-surface)] border border-[var(--border-hairline)] ${flashClass}`;
    }
    if (threadStyle === 'split') {
      return isOp
        ? `w-full ${compactMode ? 'p-3' : 'p-3.5'} bg-[var(--bg-surface)] border border-[var(--border-hairline)] ${flashClass}`
        : `w-full ${padReply} bg-[var(--bg-surface)] border border-[var(--border-hairline)] ${flashClass}`;
    }
    // Classic Futaba/vichan layout
    return isOp
      ? `${compactMode ? 'p-2.5' : 'p-3 sm:p-4'} border border-transparent ${highlighted ? 'post-flash border-[var(--highlight-border)]' : ''}`
      : `inline-block w-full sm:w-auto sm:min-w-[340px] max-w-full ${padReply} bg-[var(--bg-surface)] border border-[var(--border-hairline)] ${flashClass}`;
  })();

  return (
    <article id={`p${post.no}`} className={wrapperClass}>
      {/* Metadata Header — Zero-pill clean unboxed typography */}
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] mb-1.5">
        {showBoardTag && (
          <span className="font-mono-tabular text-[12px] font-semibold text-[var(--text-link)]">
            /{post.board}/
          </span>
        )}
        {post.subject && (
          <span className="font-semibold text-[var(--text-subject)]">{post.subject}</span>
        )}
        <span className="font-semibold text-[var(--text-name)]">{post.name}</span>
        {isYou && (
          <span className="text-[11.5px] font-semibold text-[var(--text-title)]">(You)</span>
        )}
        {showThreadMasks && post.maskName && (
          <span
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-muted)]"
            title="Per-thread anonymous mask (rotates across threads)"
          >
            <span
              className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: post.maskColor || '#38bdf8' }}
            />
            <span>{post.maskName}</span>
          </span>
        )}
        {post.tripcode && (
          <span className="font-mono-tabular text-[12px] text-[var(--text-name)] opacity-90">
            {post.tripcode}
          </span>
        )}
        {post.capcode && (
          <span className="font-semibold text-[12px] text-[var(--text-title)]">
            ## {post.capcode.charAt(0).toUpperCase() + post.capcode.slice(1)}
          </span>
        )}
        {post.posterId && (
          <span className="text-[11.5px] font-mono-tabular text-[var(--text-muted)]">
            ID:{' '}
            <span
              className="px-1 py-0.5 text-white rounded-[2px]"
              style={{ backgroundColor: posterIdColor(post.posterId) }}
            >
              {post.posterId}
            </span>
          </span>
        )}
        {post.options.sage && (
          <span className="text-[11.5px] font-medium text-[var(--text-warn)]">sage</span>
        )}
        {post.sticky && (
          <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-title)]">
            <Pin className="w-3 h-3" />
            Sticky
          </span>
        )}
        {post.locked && (
          <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-muted)]">
            <Lock className="w-3 h-3" />
            Locked
          </span>
        )}
        <span
          className="text-[12px] font-mono-tabular text-[var(--text-muted)]"
          title={formatTimestamp(post.createdAt)}
        >
          {relativeTimestamps
            ? formatRelativeTime(post.createdAt)
            : formatTimestamp(post.createdAt)}
        </span>
        <button
          type="button"
          onClick={() => onQuoteNumber(post.no)}
          className="font-mono-tabular text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text-link-hover)] cursor-pointer"
          title="Click to quote this post"
        >
          No.{post.no}
        </button>

        {/* Actions */}
        <div className="inline-flex items-center gap-2 ml-auto sm:ml-2">
          {onToggleHide && !isOp && (
            <button
              type="button"
              onClick={() => onToggleHide(post.no)}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 cursor-pointer"
              title="Hide post"
              aria-label={`Hide post ${post.no}`}
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          )}
          {onReport && (
            <button
              type="button"
              onClick={() => onReport(post)}
              className="text-[var(--text-muted)] hover:text-[var(--text-danger)] p-0.5 cursor-pointer"
              title="Report post"
              aria-label={`Report post ${post.no}`}
            >
              <Flag className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && onStaffDelete && (
            <button
              type="button"
              onClick={() => onStaffDelete(post)}
              className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[var(--text-danger)] hover:underline cursor-pointer"
              title={isOp ? 'Delete entire thread' : 'Delete post'}
            >
              <Trash2 className="w-3 h-3" />
              Del
            </button>
          )}
          {canMod && onStaffBan && (
            <button
              type="button"
              onClick={() => onStaffBan(post)}
              className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[var(--text-danger)] hover:underline cursor-pointer"
              title="Ban poster hash"
            >
              <BanIcon className="w-3 h-3" />
              Ban
            </button>
          )}
          {canMod && isOp && onStaffToggleFlag && (
            <>
              <button
                type="button"
                onClick={() => onStaffToggleFlag(post, 'sticky')}
                className="text-[11.5px] font-medium text-[var(--text-link)] hover:underline cursor-pointer"
              >
                {post.sticky ? 'Unpin' : 'Pin'}
              </button>
              <button
                type="button"
                onClick={() => onStaffToggleFlag(post, 'locked')}
                className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[var(--text-link)] hover:underline cursor-pointer"
              >
                {post.locked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                {post.locked ? 'Unlock' : 'Lock'}
              </button>
            </>
          )}
          {extraOpActions}
        </div>
      </header>

      {/* File Info Line */}
      {(() => {
        const atts =
          Array.isArray(post.attachments) && post.attachments.length > 0
            ? post.attachments
            : post.attachment
              ? [post.attachment]
              : [];
        if (atts.length === 0) return null;
        if (atts.length === 1) {
          const single = atts[0];
          return (
            <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] font-mono-tabular text-[var(--text-muted)] mb-1.5">
              <span>File:</span>
              <span className="truncate max-w-[220px] text-[var(--text-primary)]">
                {single.originalName}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(single.size)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {single.width}×{single.height}
              </span>
              {single.metadataStripped && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>metadata stripped</span>
                </>
              )}
            </div>
          );
        }
        const totalSize = atts.reduce((sum, a) => sum + a.size, 0);
        return (
          <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] font-mono-tabular text-[var(--text-muted)] mb-1.5">
            <span>{atts.length} images</span>
            <span aria-hidden="true">·</span>
            <span>{formatBytes(totalSize)} total</span>
            <span aria-hidden="true">·</span>
            <span>metadata stripped</span>
          </div>
        );
      })()}

      {/* Body with Image(s) & Safe AST Markup */}
      <div className="flow-root">
        {Array.isArray(post.attachments) && post.attachments.length > 1 ? (
          <MultiPostImages
            post={post}
            attachments={post.attachments}
            expanded={isImgExpanded}
            onOpenLightbox={onOpenLightbox}
            onImageHover={onImageHover}
            onImageLeave={onImageLeave}
          />
        ) : (
          <PostImage
            post={post}
            expanded={isImgExpanded}
            threadStyle={threadStyle}
            onToggleExpand={() => setExpanded((v) => !v)}
            onOpenLightbox={onOpenLightbox}
            onImageHover={onImageHover}
            onImageLeave={onImageLeave}
          />
        )}

        <div
          className={`text-[var(--text-primary)] ${
            threadStyle === 'wide' ? 'max-w-[78ch]' : ''
          }`}
        >
          <FormattedComment
            comment={post.comment}
            knownPostNos={knownPostNos}
            myPostNos={myPostNos}
            onQuoteClick={onQuoteClick}
            onQuoteHover={onQuoteHover}
            onQuoteLeave={onQuoteLeave}
          />
          {post.bannedNotice && (
            <p className="mt-2.5 text-[13px] font-bold text-[var(--text-danger)]">
              {post.bannedNotice}
            </p>
          )}
        </div>
      </div>

      {/* Backlinks (who quoted this post) */}
      {backlinks.length > 0 && (
        <div className="mt-2 pt-1.5 border-t border-[var(--border-hairline)]/60 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] font-mono-tabular text-[var(--text-muted)]">
          <span>Replies:</span>
          {backlinks.map((bNo) => (
            <button
              key={bNo}
              type="button"
              onClick={() => onQuoteClick(bNo)}
              onMouseEnter={(e) =>
                onQuoteHover(bNo, e.currentTarget.getBoundingClientRect())
              }
              onMouseLeave={onQuoteLeave}
              className="text-[var(--text-link)] hover:text-[var(--text-link-hover)] hover:underline cursor-pointer"
            >
              {`>>${bNo}`}
            </button>
          ))}
        </div>
      )}

      {staffUser && post.posterHashPreview && (
        <div className="mt-1 text-[11px] font-mono-tabular text-[var(--text-muted)]">
          Staff hash tag: {post.posterHashPreview}
        </div>
      )}
    </article>
  );
}
