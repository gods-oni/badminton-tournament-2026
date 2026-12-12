import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { refereeHash, refereeUrl, slotLabels, timeOf, useTeams } from '../state/selectors';
import { Button, CourtBadge, Empty, MatchStatusBadge, Modal, Notice, PageTitle, Panel, STATUS_LABEL, cx } from '../components/ui';
import { QrImage } from '../components/extras';
import { STAGE_ORDER, STAGE_LABEL } from '../logic/knockout';
import { rulesFor, rulesLabel } from '../logic/scoring';
import { parseClock, clockLabel } from '../logic/schedule';
import { importResult, reopenMatch, setResult, setSchedule, setStatus } from '../logic/tournament';
import type { Match, MatchStatus, Stage } from '../logic/types';
import { go } from '../state/route';

const STATUSES: MatchStatus[] = ['scheduled', 'ready', 'live', 'completed', 'cancelled', 'suspended'];

export function QrModal({ match, onClose }: { match: Match | null; onClose: () => void }) {
  const { state, notify } = useStore();
  const teams = useTeams();
  if (!match) return null;
  const url = refereeUrl(match, state);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      notify('ok', 'Đã sao chép liên kết trọng tài.');
    } catch {
      notify('error', 'Không sao chép được – hãy chọn và sao chép thủ công.');
    }
  };
  return (
    <Modal open onClose={onClose} title={`QR trọng tài · ${match.code}`}>
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="text-sm text-slate-600">
          {match.teamA ? teams.get(match.teamA)?.name : slotLabels(match.code, state)?.[0]} vs{' '}
          {match.teamB ? teams.get(match.teamB)?.name : slotLabels(match.code, state)?.[1]} · {timeOf(match, state) ?? '—'} ·{' '}
          {match.court ? `Sân ${match.court}` : 'chưa xếp sân'}
        </div>
        {!match.teamA || !match.teamB ? (
          <Notice tone="warn">Trận chưa đủ hai đội. Hãy tạo QR sau khi đội tham gia đã được xác định.</Notice>
        ) : (
          <>
            <QrImage text={url} size={260} className="border border-slate-200" />
            <div className="tabular font-display text-lg font-bold">Mã truy cập: {match.token}</div>
            <div className="w-full break-all border border-slate-200 bg-slate-50 p-2 text-left text-[11px] text-slate-600">{url}</div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={copy}>Sao chép liên kết</Button>
              <Button variant="dark" onClick={() => go(refereeHash(match, state))}>Chấm trên máy này</Button>
              <Button onClick={() => window.print()}>In</Button>
            </div>
            <p className="text-xs text-slate-500">
              QR chỉ mở màn hình chấm điểm của riêng trận này, không có quyền quản trị. Điểm từ điện thoại trọng tài được gửi trực tiếp
              lên cloud; <strong>mã kết quả</strong> chỉ dùng dự phòng khi mất mạng.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}

function EditModal({ match, onClose }: { match: Match | null; onClose: () => void }) {
  const { state, run } = useStore();
  const teams = useTeams();
  const [a, setA] = useState(String(match?.scoreA ?? 0));
  const [b, setB] = useState(String(match?.scoreB ?? 0));
  const [court, setCourt] = useState(match?.court ? String(match.court) : '');
  const [time, setTime] = useState(match && match.start !== null ? clockLabel(state.settings.startTime, match.start) : '');
  if (!match) return null;
  const rules = rulesFor(match);
  const maxCourt = Math.max(...state.settings.courtWindows.map((w) => w.courts), 1);
  const saveSchedule = () => {
    const start = time ? parseClock(state.settings.startTime, time) : null;
    if (time && start === null) return;
    const r = run((s) => setSchedule(s, match.id, court ? Number(court) : null, start), 'Đã cập nhật sân và giờ.');
    if (r.ok) onClose();
  };
  const saveResult = () => {
    const doIt = () => run((s) => setResult(s, match.id, Number(a), Number(b)), `Đã lưu kết quả ${match.code}.`);
    if (match.status === 'completed') {
      const r = run((s) => {
        const re = reopenMatch(s, match.id);
        return re.ok ? setResult(re.state, match.id, Number(a), Number(b)) : re;
      }, `Đã sửa kết quả ${match.code}.`);
      if (r.ok) onClose();
      return;
    }
    if (doIt().ok) onClose();
  };
  return (
    <Modal open onClose={onClose} title={`Sửa trận ${match.code}`}>
      <div className="space-y-5">
        <section>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Sân & giờ</h4>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs">
              Sân
              <select className="mt-1 block" value={court} onChange={(e) => setCourt(e.target.value)}>
                <option value="">—</option>
                {Array.from({ length: maxCourt }, (_, i) => (
                  <option key={i} value={i + 1}>Sân {i + 1}</option>
                ))}
              </select>
            </label>
            <label className="text-xs">
              Giờ bắt đầu
              <input type="time" className="mt-1 block" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <Button variant="dark" onClick={saveSchedule}>Lưu sân & giờ</Button>
          </div>
        </section>
        <section>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Kết quả ({rulesLabel(rules).toLowerCase()})
          </h4>
          {!match.teamA || !match.teamB ? (
            <Notice tone="warn">Trận chưa đủ hai đội.</Notice>
          ) : (
            <>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <label className="text-sm font-semibold">
                  {teams.get(match.teamA)?.name}
                  <input type="number" min={0} max={rules.cap} className="tabular mt-1 block w-full text-center font-display text-3xl" value={a} onChange={(e) => setA(e.target.value)} />
                </label>
                <span className="pt-5 font-display text-2xl text-slate-400">–</span>
                <label className="text-sm font-semibold">
                  {teams.get(match.teamB)?.name}
                  <input type="number" min={0} max={rules.cap} className="tabular mt-1 block w-full text-center font-display text-3xl" value={b} onChange={(e) => setB(e.target.value)} />
                </label>
              </div>
              {match.status === 'completed' && match.stage !== 'final' && match.stage !== 'third' && (
                <p className="mt-2 text-xs text-amber-700">
                  Lưu ý: nếu đổi đội thắng, các trận knock-out phía sau chưa có điểm sẽ được cập nhật đội; trận đã có điểm được giữ nguyên.
                </p>
              )}
              <Button className="mt-3 w-full" variant="primary" onClick={saveResult}>
                {match.status === 'completed' ? 'Sửa kết quả' : 'Lưu kết quả & kết thúc trận'}
              </Button>
            </>
          )}
        </section>
      </div>
    </Modal>
  );
}

export function MatchesScreen() {
  const { state, run } = useStore();
  const teams = useTeams();
  const [stage, setStage] = useState<Stage | 'all'>('all');
  const stages = STAGE_ORDER.filter((st) => state.matches.some((m) => m.stage === st));
  const [status, setStatusFilter] = useState<MatchStatus | 'all'>('all');
  const [qr, setQr] = useState<Match | null>(null);
  const [edit, setEdit] = useState<Match | null>(null);
  const [code, setCode] = useState('');

  const filtered = useMemo(
    () =>
      state.matches
        .filter((m) => (stage === 'all' || m.stage === stage) && (status === 'all' || m.status === status))
        .sort((x, y) => (x.start ?? 9999) - (y.start ?? 9999) || x.order - y.order),
    [state.matches, stage, status],
  );

  const changeStatus = (m: Match, st: MatchStatus) => {
    if (st === m.status) return;
    if (m.status === 'completed') {
      if (!confirm(`Mở lại trận ${m.code}? Kết quả hiện tại sẽ chưa được tính cho đến khi xác nhận lại.`)) return;
      const r = run((s) => reopenMatch(s, m.id), `Đã mở lại trận ${m.code}.`);
      if (r.ok && st !== 'live') run((s) => setStatus(s, m.id, st));
      return;
    }
    run((s) => setStatus(s, m.id, st), `${m.code}: ${STATUS_LABEL[st]}`);
  };

  const name = (m: Match, side: 'A' | 'B') => {
    const id = side === 'A' ? m.teamA : m.teamB;
    return id ? teams.get(id)?.name : <span className="italic text-slate-400">{slotLabels(m.code, state)?.[side === 'A' ? 0 : 1]}</span>;
  };

  return (
    <div className="space-y-5">
      <PageTitle
        title="Quản lý trận đấu"
        sub="Xem tất cả trận, đổi trạng thái, tạo QR cho trọng tài, nhập/sửa kết quả và mở lại trận khi cần."
        action={<Button variant="dark" onClick={() => go('/trong-tai')}>Chọn trận để chấm điểm</Button>}
      />
      {!state.fixturesGenerated ? (
        <Notice tone="warn">Chưa có lịch thi đấu. Hãy tạo ở mục <a className="underline" href="#/doi">Đội &amp; VĐV</a>.</Notice>
      ) : (
        <>
          <Panel title="Nhập mã kết quả (dự phòng)">
            <form
              className="flex flex-wrap items-center gap-2 p-3"
              onSubmit={(e) => {
                e.preventDefault();
                const r = run((s) => importResult(s, code));
                if (r.ok) setCode('');
              }}
            >
              <input
                className="tabular min-w-0 flex-1 font-display text-lg uppercase tracking-wider"
                placeholder="Mã kết quả, ví dụ A01-15-11-X7K"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                aria-label="Mã kết quả"
              />
              <Button variant="primary" type="submit" disabled={!code.trim()}>Ghi nhận</Button>
              <p className="w-full text-xs text-slate-500">
                Điểm từ điện thoại trọng tài tự cập nhật khi có mạng. Chỉ khi điện thoại trọng tài mất mạng, hãy nhập mã kết quả trọng tài
                gửi (vd qua Zalo) tại đây.
              </p>
            </form>
          </Panel>

          <div className="flex flex-wrap items-center gap-2">
            {(['all', ...stages] as const).map((s) => (
              <button
                key={s}
                onClick={() => setStage(s)}
                className={cx(
                  'border px-3 py-1.5 text-xs font-semibold uppercase tracking-wider',
                  stage === s ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-navy-700',
                )}
              >
                {s === 'all' ? 'Tất cả' : STAGE_LABEL[s]}
              </button>
            ))}
            <select className="ml-auto" value={status} onChange={(e) => setStatusFilter(e.target.value as MatchStatus | 'all')} aria-label="Lọc trạng thái">
              <option value="all">Mọi trạng thái</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </select>
          </div>

          {stages.filter((st) => stage === 'all' || st === stage).map((st) => {
            const list = filtered.filter((m) => m.stage === st);
            if (!list.length) return null;
            return (
              <Panel key={st} title={`${STAGE_LABEL[st]} · ${list.length} trận`}>
                {/* Bảng cho desktop */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="tabular w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                        <th className="px-3 py-2">Trận</th>
                        <th className="px-2 py-2">Giờ</th>
                        <th className="px-2 py-2">Sân</th>
                        <th className="px-2 py-2 text-right">Đội A</th>
                        <th className="px-2 py-2 text-center">Tỉ số</th>
                        <th className="px-2 py-2">Đội B</th>
                        <th className="px-2 py-2">Trạng thái</th>
                        <th className="px-3 py-2 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((m) => (
                        <tr key={m.id} className={cx('border-t border-slate-100', m.status === 'live' && 'bg-red-50/50')}>
                          <td className="px-3 py-2 font-display text-base font-bold">{m.code}</td>
                          <td className="px-2">{timeOf(m, state) ?? '—'}</td>
                          <td className="px-2"><CourtBadge court={m.court} /></td>
                          <td className={cx('px-2 text-right', m.winner === 'A' && 'font-bold')}>{name(m, 'A')}</td>
                          <td className="whitespace-nowrap px-2 text-center font-display text-xl font-bold">
                            {m.status === 'scheduled' || m.status === 'ready' || m.status === 'cancelled' ? (
                              <span className="text-slate-300">– : –</span>
                            ) : (
                              `${m.scoreA} : ${m.scoreB}`
                            )}
                          </td>
                          <td className={cx('px-2', m.winner === 'B' && 'font-bold')}>{name(m, 'B')}</td>
                          <td className="px-2">
                            <div className="flex items-center gap-2">
                              <MatchStatusBadge status={m.status} />
                              <select
                                aria-label={`Trạng thái ${m.code}`}
                                className="py-0.5 text-xs"
                                value={m.status}
                                onChange={(e) => changeStatus(m, e.target.value as MatchStatus)}
                              >
                                {STATUSES.map((s) => (
                                  <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                                ))}
                              </select>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right">
                            <div className="inline-flex gap-1">
                              <Button size="sm" onClick={() => setQr(m)}>QR</Button>
                              <Button size="sm" variant="dark" disabled={!m.teamA || !m.teamB} onClick={() => go(refereeHash(m, state))}>Chấm</Button>
                              <Button size="sm" onClick={() => setEdit(m)}>Sửa</Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* Thẻ cho di động */}
                <div className="grid gap-2 p-2 md:hidden">
                  {list.map((m) => (
                    <div key={m.id} className="border border-slate-200">
                      <div className="flex items-center justify-between gap-2 px-3 py-2">
                        <span className="font-display text-lg font-bold">{m.code}</span>
                        <span className="text-xs text-slate-500">{timeOf(m, state) ?? '—'}</span>
                        <CourtBadge court={m.court} />
                        <MatchStatusBadge status={m.status} />
                      </div>
                      <div className="grid grid-cols-[1fr_auto] gap-x-3 border-t border-slate-100 px-3 py-2 text-sm">
                        <span className={cx(m.winner === 'A' && 'font-bold')}>{name(m, 'A')}</span>
                        <span className="tabular font-display text-lg font-bold">{m.scoreA}</span>
                        <span className={cx(m.winner === 'B' && 'font-bold')}>{name(m, 'B')}</span>
                        <span className="tabular font-display text-lg font-bold">{m.scoreB}</span>
                      </div>
                      <div className="flex flex-wrap gap-1 border-t border-slate-100 px-3 py-2">
                        <select aria-label={`Trạng thái ${m.code}`} className="py-0.5 text-xs" value={m.status} onChange={(e) => changeStatus(m, e.target.value as MatchStatus)}>
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                          ))}
                        </select>
                        <Button size="sm" onClick={() => setQr(m)}>QR</Button>
                        <Button size="sm" variant="dark" disabled={!m.teamA || !m.teamB} onClick={() => go(refereeHash(m, state))}>Chấm</Button>
                        <Button size="sm" onClick={() => setEdit(m)}>Sửa</Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            );
          })}
          {!filtered.length && <Empty>Không có trận phù hợp bộ lọc.</Empty>}
        </>
      )}
      <QrModal match={qr ? state.matches.find((m) => m.id === qr.id) ?? null : null} onClose={() => setQr(null)} />
      {edit && <EditModal key={edit.id} match={state.matches.find((m) => m.id === edit.id) ?? null} onClose={() => setEdit(null)} />}
    </div>
  );
}
