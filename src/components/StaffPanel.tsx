import React, { useEffect, useState } from 'react';
import {
  Ban as BanIcon,
  Check,
  Filter,
  FolderPlus,
  LogOut,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AuthSessionUser,
  AuthStatus,
  Ban,
  Board,
  ModlogEntry,
  Report,
  StaffRole,
  StaffUser,
  WordFilter,
} from '../../shared/types';
import { api } from '../lib/api';
import { formatTimestamp } from '../lib/format';

interface StaffPanelProps {
  staffUser: AuthSessionUser | null;
  boards: Board[];
  reports: Report[];
  modlog: ModlogEntry[];
  onAuthChange: (token: string | null, user: AuthSessionUser | null) => void;
  onRefreshBoards: () => Promise<void>;
  onRefreshReports: () => Promise<void>;
  onOpenThread: (board: string, threadNo: number) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

type StaffTab = 'reports' | 'bans' | 'boards' | 'filters' | 'staff' | 'modlog';

export function StaffPanel({
  staffUser,
  boards,
  reports,
  modlog,
  onAuthChange,
  onRefreshBoards,
  onRefreshReports,
  onOpenThread,
  onNotify,
}: StaffPanelProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<StaffTab>('reports');
  const [bans, setBans] = useState<Ban[]>([]);
  const [filters, setFilters] = useState<WordFilter[]>([]);
  const [staffList, setStaffList] = useState<StaffUser[]>([]);

  // New board form
  const [newBoard, setNewBoard] = useState({
    slug: '',
    title: '',
    subtitle: '',
    rules: 'Stay on topic.\nNo spam or flooding.',
    imageRequired: false,
    posterIdsEnabled: false,
    bumpLimit: 250,
    maxFileSizeMb: 4,
  });

  // New staff form
  const [newStaff, setNewStaff] = useState<{
    username: string;
    password: string;
    role: StaffRole;
  }>({ username: '', password: '', role: 'janitor' });

  useEffect(() => {
    api
      .getAuthStatus()
      .then(setAuthStatus)
      .catch(() => setAuthStatus({ adminClaimed: true, envPasscodeConfigured: false }));
  }, [staffUser]);

  const canMod = staffUser?.role === 'mod' || staffUser?.role === 'admin';
  const canAdmin = staffUser?.role === 'admin';

  useEffect(() => {
    if (!staffUser) return;
    onRefreshReports();
    if (canMod) {
      api.getBans().then((d) => setBans(d.bans)).catch(() => {});
    }
    if (canAdmin) {
      api.getFilters().then((d) => setFilters(d.filters)).catch(() => {});
      api.getStaff().then((d) => setStaffList(d.staff)).catch(() => {});
    }
  }, [staffUser, canMod, canAdmin]);

  async function handleClaimAdmin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await api.claimAdmin(username.trim() || 'admin', password);
      setPassword('');
      onAuthChange(res.token, res.user);
      onNotify(`Admin account "${res.user.username}" claimed and signed in.`);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await api.login(username.trim(), password);
      setPassword('');
      onAuthChange(res.token, res.user);
      onNotify(`Signed in as ${res.user.username} (${res.user.role}).`);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // Clear local session regardless
    }
    onAuthChange(null, null);
    onNotify('Signed out of staff panel.');
  }

  // ---- Signed Out View ----
  if (!staffUser) {
    const showClaim =
      authStatus && !authStatus.adminClaimed && !authStatus.envPasscodeConfigured;

    return (
      <div className="max-w-[460px] mx-auto px-4 py-12">
        <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[var(--text-title)]">
              <Shield className="w-5 h-5" />
              <h1 className="font-display text-xl font-bold m-0">
                {showClaim ? 'First-Run Admin Setup' : 'Staff Sign In'}
              </h1>
            </div>
            <p className="text-[13px] text-[var(--text-muted)] m-0 leading-relaxed">
              {showClaim
                ? 'No admin account has been configured yet. Create the initial Admin login below — your password is hashed with scrypt and this setup locks permanently once claimed.'
                : 'Sign in with a Janitor, Moderator, or Admin account. Session tokens stay in memory only and are never saved to browser storage.'}
            </p>
          </div>

          <form
            onSubmit={showClaim ? handleClaimAdmin : handleLogin}
            className="space-y-3"
          >
            <label className="block space-y-1 text-[13px]">
              <span className="text-[12px] text-[var(--text-muted)]">Username</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                minLength={3}
                maxLength={24}
                className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-bg)]"
              />
            </label>
            <label className="block space-y-1 text-[13px]">
              <span className="text-[12px] text-[var(--text-muted)]">Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={showClaim ? 8 : 1}
                placeholder={showClaim ? 'Minimum 8 characters' : ''}
                className="w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-bg)]"
              />
            </label>

            {authError && (
              <div
                role="alert"
                className="px-3 py-2 text-[12.5px] text-[var(--text-danger)] bg-[var(--bg-input)] border border-[var(--text-danger)]/50"
              >
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-2.5 min-h-[42px] text-[13.5px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
            >
              {authBusy
                ? 'Please wait…'
                : showClaim
                  ? 'Claim Admin Account'
                  : 'Sign In'}
            </button>
          </form>

          <div className="pt-2 border-t border-[var(--border-hairline)] text-[12px] text-[var(--text-muted)] space-y-1">
            <div>
              <strong>Janitor:</strong> report queue, dismiss reports, delete posts/threads
            </div>
            <div>
              <strong>Moderator:</strong> + timed/permanent hash bans, sticky &amp; lock threads
            </div>
            <div>
              <strong>Admin:</strong> + create/delete boards, word filters, staff accounts
            </div>
          </div>
        </section>
      </div>
    );
  }

  const openReportCount = reports.filter((r) => r.status === 'open').length;

  return (
    <div className="max-w-[1160px] mx-auto px-4 py-6 space-y-5">
      {/* Staff Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
        <div className="space-y-0.5">
          <h1 className="font-display text-2xl font-bold text-[var(--text-title)] m-0">
            Moderation Console
          </h1>
          <p className="text-[13px] text-[var(--text-muted)] m-0 font-mono-tabular">
            Signed in as <strong className="text-[var(--text-primary)]">{staffUser.username}</strong> · role: {staffUser.role}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-[13px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-input)] text-[var(--text-primary)] cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </header>

      {/* Role-Gated Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)] pb-3">
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`px-3 py-1.5 min-h-[38px] text-[13px] font-medium cursor-pointer whitespace-nowrap border ${
            tab === 'reports'
              ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)] border-[var(--accent-bg)]'
              : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface-alt)]'
          }`}
        >
          Reports ({openReportCount})
        </button>
        {canMod && (
          <button
            type="button"
            onClick={() => setTab('bans')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-[13px] font-medium cursor-pointer whitespace-nowrap border ${
              tab === 'bans'
                ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)] border-[var(--accent-bg)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface-alt)]'
            }`}
          >
            <BanIcon className="w-3.5 h-3.5" />
            Bans ({bans.filter((b) => b.active).length})
          </button>
        )}
        {canAdmin && (
          <>
            <button
              type="button"
              onClick={() => setTab('boards')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-[13px] font-medium cursor-pointer whitespace-nowrap border ${
                tab === 'boards'
                  ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)] border-[var(--accent-bg)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface-alt)]'
              }`}
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Boards
            </button>
            <button
              type="button"
              onClick={() => setTab('filters')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-[13px] font-medium cursor-pointer whitespace-nowrap border ${
                tab === 'filters'
                  ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)] border-[var(--accent-bg)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface-alt)]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              Word Filters
            </button>
            <button
              type="button"
              onClick={() => setTab('staff')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-[13px] font-medium cursor-pointer whitespace-nowrap border ${
                tab === 'staff'
                  ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)] border-[var(--accent-bg)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface-alt)]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Staff Accounts
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setTab('modlog')}
          className={`px-3 py-1.5 min-h-[38px] text-[13px] font-medium cursor-pointer whitespace-nowrap border ${
            tab === 'modlog'
              ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)] border-[var(--accent-bg)]'
              : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface-alt)]'
          }`}
        >
          Modlog
        </button>
      </div>

      {/* REPORTS TAB */}
      {tab === 'reports' && (
        <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-[var(--bg-header)] border-b border-[var(--border-hairline)] text-[12px] text-[var(--text-muted)]">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Post</th>
                <th className="px-3 py-2.5 font-semibold">Reason</th>
                <th className="px-3 py-2.5 font-semibold">Snippet</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold">Time</th>
                <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {reports.map((rep) => (
                <tr key={rep.id} className="hover:bg-[var(--bg-surface-alt)]">
                  <td className="px-3 py-2.5 font-mono-tabular whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenThread(rep.board, rep.threadNo)}
                      className="text-[var(--text-link)] hover:underline cursor-pointer"
                    >
                      /{rep.board}/ No.{rep.postNo}
                    </button>
                  </td>
                  <td className="px-3 py-2.5">{rep.reason}</td>
                  <td className="px-3 py-2.5 text-[var(--text-muted)] max-w-[260px] truncate">
                    {rep.snippet}
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[12px]">
                    {rep.status}
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                    {formatTimestamp(rep.createdAt)}
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-2">
                    {rep.status === 'open' && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.deletePost(rep.board, rep.postNo, rep.reason);
                              onRefreshReports();
                              onNotify(`Deleted /${rep.board}/ No.${rep.postNo}.`);
                            } catch (err) {
                              onNotify((err as Error).message, 'error');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[12px] text-[var(--text-danger)] border border-[var(--border-hairline)] bg-[var(--bg-input)] hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.resolveReport(rep.id, 'dismissed');
                              onRefreshReports();
                              onNotify('Report dismissed.');
                            } catch (err) {
                              onNotify((err as Error).message, 'error');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[12px] text-[var(--text-primary)] border border-[var(--border-hairline)] bg-[var(--bg-input)] hover:underline cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Dismiss
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {reports.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[var(--text-muted)]">
                    Report queue is clear. New user reports appear here in real time.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* BANS TAB (Mod+) */}
      {tab === 'bans' && canMod && (
        <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-[var(--bg-header)] border-b border-[var(--border-hairline)] text-[12px] text-[var(--text-muted)]">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Hash Tag</th>
                <th className="px-3 py-2.5 font-semibold">Scope</th>
                <th className="px-3 py-2.5 font-semibold">Reason</th>
                <th className="px-3 py-2.5 font-semibold">Issued By</th>
                <th className="px-3 py-2.5 font-semibold">Expires</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {bans.map((b) => (
                <tr key={b.id} className="hover:bg-[var(--bg-surface-alt)]">
                  <td className="px-3 py-2.5 font-mono-tabular">{b.ipHashPrefix}</td>
                  <td className="px-3 py-2.5 font-mono-tabular">
                    {b.boardScope === 'global' ? 'global' : `/${b.boardScope}/`}
                  </td>
                  <td className="px-3 py-2.5">{b.reason}</td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[12px]">
                    {b.issuedBy} ({b.role})
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                    {b.expiresAt ? formatTimestamp(b.expiresAt) : 'Permanent'}
                  </td>
                  <td className="px-3 py-2.5 text-[12px]">
                    {b.active ? 'Active' : 'Lifted'}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {b.active && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.liftBan(b.id);
                            const updated = await api.getBans();
                            setBans(updated.bans);
                            onNotify(`Lifted ban ${b.id}.`);
                          } catch (err) {
                            onNotify((err as Error).message, 'error');
                          }
                        }}
                        className="px-2.5 py-1 text-[12px] border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-link)] hover:underline cursor-pointer"
                      >
                        Unban
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {bans.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-[var(--text-muted)]">
                    No bans recorded. Use the inline Ban button on any post to issue one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* BOARDS TAB (Admin) */}
      {tab === 'boards' && canAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const created = await api.createBoard(newBoard);
                setNewBoard({
                  slug: '',
                  title: '',
                  subtitle: '',
                  rules: 'Stay on topic.\nNo spam or flooding.',
                  imageRequired: false,
                  posterIdsEnabled: false,
                  bumpLimit: 250,
                  maxFileSizeMb: 4,
                });
                await onRefreshBoards();
                onNotify(`Created board /${created.board.slug}/.`);
              } catch (err) {
                onNotify((err as Error).message, 'error');
              }
            }}
            className="lg:col-span-5 border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
          >
            <h2 className="text-[14px] font-semibold text-[var(--text-subject)] m-0">
              Create New Board
            </h2>
            <div className="grid grid-cols-2 gap-2.5 text-[13px]">
              <input
                type="text"
                placeholder="slug (e.g. diy)"
                value={newBoard.slug}
                onChange={(e) => setNewBoard({ ...newBoard, slug: e.target.value })}
                required
                className="px-2.5 py-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-mono-tabular"
              />
              <input
                type="text"
                placeholder="Title"
                value={newBoard.title}
                onChange={(e) => setNewBoard({ ...newBoard, title: e.target.value })}
                required
                className="px-2.5 py-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
              />
            </div>
            <input
              type="text"
              placeholder="Short description"
              value={newBoard.subtitle}
              onChange={(e) => setNewBoard({ ...newBoard, subtitle: e.target.value })}
              className="w-full px-2.5 py-2 text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
            />
            <textarea
              rows={3}
              placeholder="Rules (one per line)"
              value={newBoard.rules}
              onChange={(e) => setNewBoard({ ...newBoard, rules: e.target.value })}
              className="w-full px-2.5 py-2 text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
            />
            <div className="flex flex-wrap gap-4 text-[12.5px]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newBoard.imageRequired}
                  onChange={(e) =>
                    setNewBoard({ ...newBoard, imageRequired: e.target.checked })
                  }
                />
                <span>Image required for OP</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newBoard.posterIdsEnabled}
                  onChange={(e) =>
                    setNewBoard({ ...newBoard, posterIdsEnabled: e.target.checked })
                  }
                />
                <span>Daily poster IDs</span>
              </label>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Board
            </button>
          </form>

          <section className="lg:col-span-7 border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
            {boards.map((b) => (
              <div key={b.slug} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
                <div>
                  <span className="font-mono-tabular font-semibold text-[var(--text-subject)]">
                    /{b.slug}/
                  </span>{' '}
                  — {b.title}
                  <div className="text-[11.5px] font-mono-tabular text-[var(--text-muted)]">
                    {b.threadCount} threads · {b.postCount} posts · bump limit {b.bumpLimit}
                  </div>
                </div>
                {boards.length > 1 && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.deleteBoard(b.slug);
                        await onRefreshBoards();
                        onNotify(`Deleted board /${b.slug}/.`);
                      } catch (err) {
                        onNotify((err as Error).message, 'error');
                      }
                    }}
                    className="px-2.5 py-1 text-[12px] text-[var(--text-danger)] border border-[var(--border-hairline)] bg-[var(--bg-input)] hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                )}
              </div>
            ))}
          </section>
        </div>
      )}

      {/* WORD FILTERS TAB (Admin) */}
      {tab === 'filters' && canAdmin && (
        <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--text-subject)] m-0">
                Literal Word Filters
              </h2>
              <p className="text-[12px] text-[var(--text-muted)] m-0">
                Uses safe case-insensitive literal matching (no regex ReDoS risk).
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setFilters((prev) => [
                  ...prev,
                  {
                    id: `flt-${Date.now()}`,
                    match: '',
                    action: 'replace',
                    replacement: '',
                    enabled: true,
                  },
                ])
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[12.5px] border border-[var(--border-hairline)] bg-[var(--bg-input)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Rule
            </button>
          </div>

          <div className="space-y-2">
            {filters.map((f, idx) => (
              <div
                key={f.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-[13px]"
              >
                <input
                  type="text"
                  value={f.match}
                  onChange={(e) => {
                    const copy = [...filters];
                    copy[idx] = { ...f, match: e.target.value };
                    setFilters(copy);
                  }}
                  placeholder="Phrase to match"
                  className="sm:col-span-4 px-2.5 py-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                />
                <select
                  value={f.action}
                  onChange={(e) => {
                    const copy = [...filters];
                    copy[idx] = {
                      ...f,
                      action: e.target.value === 'reject' ? 'reject' : 'replace',
                    };
                    setFilters(copy);
                  }}
                  className="sm:col-span-2 px-2 py-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                >
                  <option value="replace">Replace</option>
                  <option value="reject">Reject post</option>
                </select>
                <input
                  type="text"
                  value={f.replacement}
                  disabled={f.action === 'reject'}
                  onChange={(e) => {
                    const copy = [...filters];
                    copy[idx] = { ...f, replacement: e.target.value };
                    setFilters(copy);
                  }}
                  placeholder="Replacement text"
                  className="sm:col-span-4 px-2.5 py-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-50"
                />
                <div className="sm:col-span-2 flex items-center justify-end gap-2">
                  <label className="inline-flex items-center gap-1 text-[12px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={f.enabled}
                      onChange={(e) => {
                        const copy = [...filters];
                        copy[idx] = { ...f, enabled: e.target.checked };
                        setFilters(copy);
                      }}
                    />
                    On
                  </label>
                  <button
                    type="button"
                    onClick={() => setFilters(filters.filter((_, i) => i !== idx))}
                    className="text-[var(--text-danger)] p-1 cursor-pointer"
                    aria-label="Remove filter"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await api.saveFilters(filters);
                  setFilters(res.filters);
                  onNotify('Word filters saved.');
                } catch (err) {
                  onNotify((err as Error).message, 'error');
                }
              }}
              className="px-4 py-2 text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] cursor-pointer"
            >
              Save Filters
            </button>
          </div>
        </section>
      )}

      {/* STAFF TAB (Admin) */}
      {tab === 'staff' && canAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api.createStaff(
                  newStaff.username,
                  newStaff.password,
                  newStaff.role
                );
                setNewStaff({ username: '', password: '', role: 'janitor' });
                const res = await api.getStaff();
                setStaffList(res.staff);
                onNotify('Staff account created.');
              } catch (err) {
                onNotify((err as Error).message, 'error');
              }
            }}
            className="lg:col-span-5 border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
          >
            <h2 className="text-[14px] font-semibold text-[var(--text-subject)] m-0 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4" />
              Add Staff Account
            </h2>
            <input
              type="text"
              placeholder="username (lowercase)"
              value={newStaff.username}
              onChange={(e) => setNewStaff({ ...newStaff, username: e.target.value })}
              required
              className="w-full px-2.5 py-2 text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
            />
            <input
              type="password"
              placeholder="Password (min 8 chars)"
              value={newStaff.password}
              onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
              required
              minLength={8}
              className="w-full px-2.5 py-2 text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
            />
            <select
              value={newStaff.role}
              onChange={(e) =>
                setNewStaff({ ...newStaff, role: e.target.value as StaffRole })
              }
              className="w-full px-2.5 py-2 text-[13px] bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
            >
              <option value="janitor">Janitor (delete &amp; reports)</option>
              <option value="mod">Moderator (+ bans, sticky, lock)</option>
              <option value="admin">Admin (+ boards, filters, staff)</option>
            </select>
            <button
              type="submit"
              className="px-4 py-2 text-[13px] font-semibold bg-[var(--accent-bg)] text-[var(--accent-fg)] cursor-pointer"
            >
              Create Account
            </button>
          </form>

          <section className="lg:col-span-7 border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
            {staffList.map((s) => (
              <div
                key={s.username}
                className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]"
              >
                <div>
                  <span className="font-mono-tabular font-semibold">{s.username}</span>{' '}
                  <span className="text-[var(--text-muted)]">· {s.role}</span>
                  <div className="text-[11.5px] font-mono-tabular text-[var(--text-muted)]">
                    Created {formatTimestamp(s.createdAt)} by {s.createdBy}
                  </div>
                </div>
                {s.username !== staffUser.username && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.deleteStaff(s.username);
                        const res = await api.getStaff();
                        setStaffList(res.staff);
                        onNotify(`Removed staff account ${s.username}.`);
                      } catch (err) {
                        onNotify((err as Error).message, 'error');
                      }
                    }}
                    className="px-2.5 py-1 text-[12px] text-[var(--text-danger)] border border-[var(--border-hairline)] bg-[var(--bg-input)] cursor-pointer"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </section>
        </div>
      )}

      {/* MODLOG TAB */}
      {tab === 'modlog' && (
        <section className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-[var(--bg-header)] border-b border-[var(--border-hairline)] text-[12px] text-[var(--text-muted)]">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Time</th>
                <th className="px-3 py-2.5 font-semibold">Staff</th>
                <th className="px-3 py-2.5 font-semibold">Action</th>
                <th className="px-3 py-2.5 font-semibold">Target</th>
                <th className="px-3 py-2.5 font-semibold">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {modlog.map((m) => (
                <tr key={m.id}>
                  <td className="px-3 py-2 font-mono-tabular text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                    {formatTimestamp(m.timestamp)}
                  </td>
                  <td className="px-3 py-2 font-mono-tabular text-[12px]">
                    {m.actor} ({m.role})
                  </td>
                  <td className="px-3 py-2">{m.action.replace('_', ' ')}</td>
                  <td className="px-3 py-2 font-mono-tabular text-[var(--text-subject)]">
                    {m.target}
                  </td>
                  <td className="px-3 py-2 text-[var(--text-muted)]">
                    {m.reason || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
