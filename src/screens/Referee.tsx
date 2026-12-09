import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { refereeHash, timeOf, useTeams } from '../state/selectors';
import { Button, MatchStatusBadge, Modal, Notice, PageTitle, Panel, ShuttleMark, cx } from '../components/ui';
import * as sc from '../logic/scoring';
import { STAGE_LABEL } from '../logic/knockout';
import {
  addPoint,
  decodePayload,
  finalizeMatch,
  removePoint,
  resultCode,
  undoPoint,
  type RefereePayload,
} from '../logic/tournament';
import type { Match, Side } from '../logic/types';
import { absoluteUrl, go, MANAGE_PATH } from '../state/route';
import { sendScore } from '../cloud/firebase';

interface PanelTeam {
  name: string;
  players: [string, string];
}

interface ScoreView {
  match: Match;
  a: PanelTeam;
  b: PanelTeam;
  time: string | null;
}

function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock
      ?.request('screen')
      .then((l) => (lock = l))
      .catch(() => undefined);
    return () => {
      lock?.release().catch(() => undefined);
    };
  }, []);
}

function RefereeScorePanel({
  team,
  score,
  side,
  disabled,
  leading,
  winner,
  onAdd,
  onRemove,
}: {
  team: PanelTeam;
  score: number;
  side: Side;
  disabled: boolean;
  leading: boolean;
  winner: boolean;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const isA = side === 'A';
  return (
    <section
      className={cx(
        'relative flex min-h-0 flex-1 flex-col border-t-[6px] px-4 pb-4 pt-3',
        isA ? 'border-electric-500 bg-[#0d1d45]' : 'border-lime-400 bg-[#13240f]',
        winner && 'ring-4 ring-inset ring-gold-400',
      )}
      aria-label={`Đội ${team.name}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={cx('text-[11px] font-bold uppercase tracking-[0.2em]', isA ? 'text-electric-300' : 'text-lime-300')}>
            {isA ? 'Đội A' : 'Đội B'} {leading && !winner && '· Dẫn điểm'}
            {winner && <span className="text-gold-300"> · Thắng</span>}
          </div>
          <div className="truncate font-display text-2xl font-bold uppercase leading-tight text-white sm:text-3xl">{team.name}</div>
          <div className="truncate text-sm text-slate-300">{team.players.filter(Boolean).join(' · ') || '—'}</div>
        </div>
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled || score === 0}
          className="h-14 w-16 shrink-0 border-2 border-white/30 font-display text-2xl font-bold text-white transition-colors hover:bg-white/10 active:bg-white/20 disabled:opacity-30"
          aria-label={`Trừ 1 điểm ${team.name}`}
        >
          −1
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <span
          className={cx(
            'tabular font-display font-extrabold leading-none',
            'text-[min(34vw,22vh)] landscape:text-[min(22vw,34vh)]',
            winner ? 'text-gold-300' : 'text-white',
          )}
          aria-live="polite"
        >
          {score}
        </span>
      </div>
      <button
        type="button"
        onClick={onAdd}
        disabled={disabled}
        className={cx(
          'h-[min(16vh,120px)] min-h-20 w-full font-display text-4xl font-extrabold uppercase tracking-wide transition-transform active:scale-[0.98] disabled:opacity-30',
          isA ? 'bg-electric-500 text-white active:bg-electric-600' : 'bg-lime-400 text-navy-950 active:bg-lime-500',
        )}
        aria-label={`Cộng 1 điểm ${team.name}`}
      >
        +1 điểm
      </button>
    </section>
  );
}

function ScoreBoard({
  view,
  mode,
  onAdd,
  onRemove,
  onUndo,
  onFinalize,
  extra,
  syncInfo,
}: {
  view: ScoreView;
  mode: 'local' | 'remote';
  onAdd: (s: Side) => string | null;
  onRemove: (s: Side) => string | null;
  onUndo: () => string | null;
  onFinalize: () => string | null;
  extra?: React.ReactNode;
  syncInfo?: React.ReactNode;
}) {
  useWakeLock();
  const { match, a, b } = view;
  const rules = sc.rulesFor(match.stage);
  const over = sc.isGameOver(match.scoreA, match.scoreB, rules);
  const completed = match.status === 'completed';
  const blocked = sc.canScore(match);
  const [confirming, setConfirming] = useState(false);
  const [swap, setSwap] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setConfirming(over && !completed);
  }, [over, completed]);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3500);
    return () => clearTimeout(t);
  }, [error]);

  const act = (fn: () => string | null) => {
    const e = fn();
    setError(e);
    if (!e) (navigator as Navigator & { vibrate?: (n: number) => void }).vibrate?.(15);
  };
  const w = sc.winnerOf(match.scoreA, match.scoreB, rules);
  const golden = !over && match.scoreA === rules.cap - 1 && match.scoreB === rules.cap - 1;
  const gamePoint =
    !over &&
    !golden &&
    [match.scoreA + 1, match.scoreB + 1].some((x, i) =>
      sc.isValidFinalScore(i === 0 ? x : match.scoreA, i === 1 ? x : match.scoreB, rules),
    );

  const panels = [
    { side: 'A' as const, team: a, score: match.scoreA },
    { side: 'B' as const, team: b, score: match.scoreB },
  ];
  if (swap) panels.reverse();
  const disabled = !!blocked || over;

  return (
    <div className="flex h-[100dvh] flex-col bg-navy-950 text-white">
      <header className="flex items-center gap-2 border-b border-navy-700 bg-navy-900 px-3 py-2">
        <ShuttleMark className="h-7 w-7 text-lime-400" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-display text-lg font-bold uppercase leading-none">
            {match.code}
            <span className="text-sm font-semibold text-slate-400">
              {match.group ? `Bảng ${match.group}` : STAGE_LABEL[match.stage]}
            </span>
          </div>
          <div className="tabular text-[11px] uppercase tracking-wider text-slate-400">
            {match.court ? `Sân ${match.court}` : 'Chưa xếp sân'} · {view.time ?? '--:--'} · {rules.target} điểm, tối đa {rules.cap}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <MatchStatusBadge status={match.status} dark />
          {syncInfo}
        </div>
      </header>

      {(golden || gamePoint) && !completed && (
        <div className={cx('py-1 text-center text-xs font-bold uppercase tracking-[0.25em]', golden ? 'bg-gold-400 text-navy-950' : 'bg-white/10 text-gold-300')}>
          {golden ? `Điểm vàng – điểm tiếp theo thắng (${rules.cap})` : 'Điểm quyết định'}
        </div>
      )}
      {completed && (
        <div className="bg-lime-400 py-1.5 text-center text-sm font-bold uppercase tracking-widest text-navy-950">
          Trận đã kết thúc · {match.scoreA}–{match.scoreB}
        </div>
      )}
      {blocked && !completed && (
        <div className="bg-amber-400 py-1.5 text-center text-sm font-bold text-navy-950">{blocked}</div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-1 landscape:flex-row">
        {panels.map((p) => (
          <RefereeScorePanel
            key={p.side}
            team={p.team}
            score={p.score}
            side={p.side}
            disabled={disabled}
            leading={p.score > (p.side === 'A' ? match.scoreB : match.scoreA)}
            winner={completed ? match.winner === p.side : false}
            onAdd={() => act(() => onAdd(p.side))}
            onRemove={() => act(() => onRemove(p.side))}
          />
        ))}
      </div>

      <footer className="flex items-center gap-2 border-t border-navy-700 bg-navy-900 px-3 py-2">
        <Button variant="dark" size="lg" className="flex-1" disabled={!!blocked || match.history.length === 0} onClick={() => act(onUndo)}>
          Hoàn tác điểm cuối
        </Button>
        <Button variant="dark" size="lg" onClick={() => setSwap((s) => !s)} aria-label="Đổi bên hiển thị">
          Đổi bên
        </Button>
        {over && !completed && (
          <Button variant="lime" size="lg" onClick={() => setConfirming(true)}>
            Xác nhận
          </Button>
        )}
        {mode === 'local' && (
          <Button variant="ghost" size="lg" className="text-slate-300 hover:bg-white/10" onClick={() => go('/trong-tai')}>
            Thoát
          </Button>
        )}
      </footer>
      {error && (
        <div className="fixed inset-x-3 bottom-20 border-l-4 border-red-500 bg-white px-4 py-3 text-sm font-semibold text-red-800" role="alert">
          {error}
        </div>
      )}
      {extra}

      <Modal open={confirming} onClose={() => setConfirming(false)} title="Xác nhận kết quả" dark>
        <div className="text-center">
          <div className="text-sm uppercase tracking-widest text-slate-400">Đội thắng</div>
          <div className="mt-1 font-display text-4xl font-extrabold uppercase text-gold-300">{w === 'A' ? a.name : b.name}</div>
          <div className="tabular mt-2 font-display text-6xl font-bold">
            {match.scoreA} – {match.scoreB}
          </div>
          <p className="mt-3 text-sm text-slate-300">Sau khi xác nhận, trọng tài không thể ghi thêm điểm. Chỉ BTC có thể mở lại trận.</p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button
              variant="dark"
              size="lg"
              onClick={() => {
                act(onUndo);
                setConfirming(false);
              }}
            >
              Hoàn tác điểm cuối
            </Button>
            <Button
              variant="lime"
              size="lg"
              onClick={() => {
                act(onFinalize);
                setConfirming(false);
              }}
            >
              Xác nhận kết quả
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------- Chế độ cùng thiết bị (dữ liệu chính) ----------------
function LocalReferee({ match }: { match: Match }) {
  const { state, run } = useStore();
  const teams = useTeams();
  const t = (id: string | null): PanelTeam => {
    const x = id ? teams.get(id) : undefined;
    return x ? { name: x.name, players: x.players } : { name: 'Chưa xác định', players: ['', ''] };
  };
  const exec = (op: Parameters<typeof run>[0]) => {
    const r = run(op);
    return r.ok ? null : r.error;
  };
  return (
    <ScoreBoard
      mode="local"
      view={{ match, a: t(match.teamA), b: t(match.teamB), time: timeOf(match, state) }}
      onAdd={(s) => exec((st) => addPoint(st, match.id, s))}
      onRemove={(s) => exec((st) => removePoint(st, match.id, s))}
      onUndo={() => exec((st) => undoPoint(st, match.id))}
      onFinalize={() => exec((st) => finalizeMatch(st, match.id))}
    />
  );
}

// ---------------- Chế độ điện thoại trọng tài (độc lập) ----------------
function remoteKey(p: RefereePayload) {
  return `tbc2026:ref:${p.id}:${p.token}`;
}

function initialRemote(p: RefereePayload): Match {
  try {
    const raw = localStorage.getItem(remoteKey(p));
    if (raw) return JSON.parse(raw) as Match;
  } catch {
    /* ignore */
  }
  return {
    id: p.id,
    code: p.code,
    stage: p.stage,
    group: /^[AB]\d/.test(p.code) ? (p.code[0] as 'A' | 'B') : null,
    round: 0,
    order: 0,
    teamA: 'A',
    teamB: 'B',
    scoreA: 0,
    scoreB: 0,
    history: [],
    status: 'ready',
    court: p.court,
    start: null,
    token: p.token,
    winner: null,
  };
}

function RemoteReferee({ payload }: { payload: RefereePayload }) {
  const [match, setMatch] = useState<Match>(() => initialRemote(payload));
  const { notify } = useStore();
  const [sent, setSent] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const seq = useRef(0);
  const push = (m: Match) => {
    const my = ++seq.current;
    setSent('sending');
    sendScore(m)
      .then(() => my === seq.current && setSent('sent'))
      .catch(() => my === seq.current && setSent('failed'));
  };
  const save = (m: Match) => {
    setMatch(m);
    localStorage.setItem(remoteKey(payload), JSON.stringify(m));
    push(m);
  };
  const exec = (r: sc.ScoreResult) => {
    if (!r.ok) return r.error;
    save(r.match);
    return null;
  };
  const code = match.status === 'completed' ? resultCode(match, match.scoreA, match.scoreB) : null;
  const importUrl = code ? absoluteUrl(`/nhap-ket-qua?c=${code}`, MANAGE_PATH) : '';
  const share = async () => {
    if (!code) return;
    const text = `Kết quả trận ${match.code}: ${payload.a[0]} ${match.scoreA}–${match.scoreB} ${payload.b[0]}. Mã: ${code}`;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    try {
      if (nav.share) await nav.share({ title: `Kết quả ${match.code}`, text, url: importUrl });
      else {
        await navigator.clipboard.writeText(`${text}\n${importUrl}`);
        notify('ok', 'Đã sao chép kết quả.');
      }
    } catch {
      /* người dùng hủy chia sẻ */
    }
  };
  return (
    <ScoreBoard
      mode="remote"
      view={{
        match,
        a: { name: payload.a[0], players: [payload.a[1], payload.a[2]] },
        b: { name: payload.b[0], players: [payload.b[1], payload.b[2]] },
        time: payload.time,
      }}
      onAdd={(s) => exec(sc.addPoint(match, s))}
      onRemove={(s) => exec(sc.removePoint(match, s))}
      onUndo={() => exec(sc.undoPoint(match))}
      onFinalize={() => exec(sc.finalizeMatch(match))}
      syncInfo={
        <button
          type="button"
          onClick={() => sent === 'failed' && push(match)}
          className={cx(
            'text-[10px] font-semibold uppercase tracking-wider',
            sent === 'sent' && 'text-lime-400',
            sent === 'sending' && 'text-amber-300',
            sent === 'failed' && 'text-red-400 underline',
            sent === 'idle' && 'text-slate-500',
          )}
        >
          {sent === 'sent' ? 'Đã gửi BTC' : sent === 'sending' ? 'Đang gửi…' : sent === 'failed' ? 'Chưa gửi được · thử lại' : 'Chưa có điểm'}
        </button>
      }
      extra={
        code ? (
          <div className="fixed inset-x-0 bottom-0 z-40 border-t-4 border-lime-400 bg-navy-900 px-4 pb-5 pt-4 text-center">
            <div className="text-xs font-bold uppercase tracking-[0.25em] text-slate-400">Mã kết quả gửi BTC</div>
            <div className="tabular mt-1 select-all font-display text-4xl font-extrabold tracking-wider text-lime-400">{code}</div>
            <p className="mx-auto mt-1 max-w-sm text-xs text-slate-400">
              {sent === 'sent'
                ? 'Kết quả đã tự động gửi tới BTC. Mã này chỉ dùng dự phòng nếu BTC chưa nhận được.'
                : 'Chưa gửi được qua mạng. Gửi mã này cho BTC (Zalo, tin nhắn); BTC nhập ở mục “Quản lý trận”.'}
            </p>
            <Button variant="lime" size="lg" className="mt-3 w-full max-w-sm" onClick={share}>
              Gửi kết quả
            </Button>
          </div>
        ) : null
      }
    />
  );
}

export function RefereeScreen({ matchId, query }: { matchId: string; query: URLSearchParams }) {
  const { state } = useStore();
  const token = query.get('t') ?? '';
  const local = state.matches.find((m) => m.id === matchId && m.token === token);
  if (local) return <LocalReferee match={local} />;
  const payload = decodePayload(query.get('d') ?? '');
  if (payload && payload.id === matchId && payload.token === token) return <RemoteReferee payload={payload} />;
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-navy-950 p-6 text-center text-white">
      <ShuttleMark className="h-14 w-14 text-lime-400" />
      <h1 className="font-display text-3xl font-bold uppercase">Liên kết trọng tài không hợp lệ</h1>
      <p className="max-w-sm text-slate-300">
        Mã truy cập của trận không đúng hoặc lịch thi đấu đã được tạo lại. Hãy quét lại mã QR mới từ BTC.
      </p>
    </div>
  );
}

/** Chọn trận thủ công khi không quét được QR (trên máy có dữ liệu giải) */
export function RefereeSelect() {
  const { state, notify } = useStore();
  const teams = useTeams();
  const [link, setLink] = useState('');
  const playable = state.matches
    .filter((m) => m.teamA && m.teamB && m.status !== 'cancelled')
    .sort((a, b) => {
      const rank = (s: Match['status']) => ({ live: 0, ready: 1, scheduled: 2, suspended: 3, completed: 4, cancelled: 5 })[s];
      return rank(a.status) - rank(b.status) || (a.start ?? 9999) - (b.start ?? 9999);
    });
  const openLink = () => {
    const i = link.indexOf('#/trong-tai/');
    if (i < 0) {
      const m = state.matches.find((x) => x.code.toUpperCase() === link.trim().toUpperCase());
      if (m) return go(refereeHash(m, state));
      notify('error', 'Không nhận ra liên kết hoặc mã trận.');
      return;
    }
    window.location.hash = link.slice(i + 1);
  };
  return (
    <div className="space-y-5">
      <PageTitle title="Chọn trận để chấm điểm" sub="Dùng khi không quét được QR. Chọn trận trong danh sách hoặc dán liên kết trọng tài." />
      <Panel title="Mở bằng liên kết hoặc mã trận">
        <form
          className="flex flex-wrap gap-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            openLink();
          }}
        >
          <input className="min-w-0 flex-1" placeholder="Dán liên kết trọng tài, hoặc nhập mã trận (vd: A05)" value={link} onChange={(e) => setLink(e.target.value)} />
          <Button type="submit" variant="primary" disabled={!link.trim()}>Mở</Button>
        </form>
      </Panel>
      {!playable.length ? (
        <Notice>Chưa có trận nào đủ hai đội trên thiết bị này.</Notice>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {playable.map((m) => (
            <button
              key={m.id}
              onClick={() => go(refereeHash(m, state))}
              className="flex items-center gap-3 border border-slate-200 bg-white p-3 text-left transition-colors hover:border-electric-500"
            >
              <span className="w-12 font-display text-xl font-bold">{m.code}</span>
              <span className="min-w-0 flex-1 text-sm">
                <span className="block truncate font-semibold">{teams.get(m.teamA!)?.name}</span>
                <span className="block truncate font-semibold">{teams.get(m.teamB!)?.name}</span>
              </span>
              <span className="flex flex-col items-end gap-1 text-xs text-slate-500">
                <MatchStatusBadge status={m.status} />
                {timeOf(m, state) ?? ''} {m.court ? `· Sân ${m.court}` : ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
