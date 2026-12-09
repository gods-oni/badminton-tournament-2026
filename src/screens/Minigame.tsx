import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { Button, Modal, Notice, PageTitle, Panel, StatCard, cx } from '../components/ui';
import { PrizeCard, TIER_STYLE, TargetMark } from '../components/extras';
import { athletesOf, remainingOf, totalRemaining } from '../logic/minigame';
import {
  mgAssign,
  mgAwardRandom,
  mgHit,
  mgParticipated,
  mgRevoke,
  updatePrizes,
  updateSettings,
} from '../logic/tournament';
import type { Prize, PrizeTier } from '../logic/types';
import { go } from '../state/route';

export function useMinigameStats() {
  const { state } = useStore();
  return useMemo(() => {
    const e = state.minigame;
    return {
      total: e.length,
      participated: e.filter((x) => x.participated).length,
      hits: e.filter((x) => x.hit).length,
      awarded: e.reduce((n, x) => n + x.prizeIds.length, 0),
      remaining: totalRemaining(state.prizes, e),
    };
  }, [state.minigame, state.prizes]);
}

function PrizeEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, run } = useStore();
  const [list, setList] = useState<Prize[]>(state.prizes);
  useEffect(() => {
    if (open) setList(state.prizes);
  }, [open, state.prizes]);
  const set = (i: number, p: Partial<Prize>) => setList(list.map((x, j) => (i === j ? { ...x, ...p } : x)));
  return (
    <Modal open={open} onClose={onClose} title="Cấu hình phần quà">
      <div className="space-y-2">
        {list.map((p, i) => (
          <div key={p.id} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2">
            <input aria-label="Tên quà" value={p.name} onChange={(e) => set(i, { name: e.target.value })} />
            <select aria-label="Loại" value={p.tier} onChange={(e) => set(i, { tier: e.target.value as PrizeTier })}>
              {(Object.keys(TIER_STYLE) as PrizeTier[]).map((t) => (
                <option key={t} value={t}>{TIER_STYLE[t].label}</option>
              ))}
            </select>
            <input
              aria-label="Số lượng"
              type="number"
              min={0}
              className="tabular w-20"
              value={p.quantity}
              onChange={(e) => set(i, { quantity: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
            />
            <Button size="sm" variant="danger" onClick={() => setList(list.filter((_, j) => j !== i))} aria-label="Xóa">
              Xóa
            </Button>
          </div>
        ))}
        <Button
          size="sm"
          onClick={() =>
            setList([...list, { id: `pz-${Date.now().toString(36)}`, name: 'Quà mới', tier: 'small', quantity: 1 }])
          }
        >
          + Thêm loại quà
        </Button>
        <div className="flex justify-end gap-2 pt-3">
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button
            variant="primary"
            onClick={() => {
              const r = run((s) => updatePrizes(s, list), 'Đã lưu cấu hình quà.');
              if (r.ok) onClose();
            }}
          >
            Lưu
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function RevealModal({ reveal, onClose }: { reveal: { key: string; prizeId: string } | null; onClose: () => void }) {
  const { state } = useStore();
  const [done, setDone] = useState(false);
  const [tick, setTick] = useState(0);
  const athlete = athletesOf(state.teams).find((a) => a.key === reveal?.key);
  const prize = state.prizes.find((p) => p.id === reveal?.prizeId) ?? null;

  useEffect(() => {
    if (!reveal) return;
    setDone(false);
    // Kết quả đã được logic quyết định trước khi mở; hiệu ứng chỉ để trình diễn
    const iv = setInterval(() => setTick((t) => t + 1), 90);
    const to = setTimeout(() => {
      clearInterval(iv);
      setDone(true);
    }, 1800);
    return () => {
      clearInterval(iv);
      clearTimeout(to);
    };
  }, [reveal]);

  if (!reveal) return null;
  const cycling = state.prizes[tick % Math.max(1, state.prizes.length)];
  const tier = prize?.tier ?? 'small';
  return (
    <Modal open onClose={() => done && onClose()} title="Lucky Gift" dark>
      <div className="flex flex-col items-center py-4 text-center">
        <div className="text-sm uppercase tracking-[0.25em] text-slate-400">{athlete?.name}</div>
        <div className="text-xs text-slate-500">{athlete?.teamName}</div>
        {!done ? (
          <div className="mt-6 flex h-44 w-full items-center justify-center border-2 border-dashed border-navy-600">
            <span className="font-display text-4xl font-bold uppercase text-slate-300">{cycling?.name}</span>
          </div>
        ) : (
          <div
            className={cx(
              'mt-6 flex h-44 w-full animate-reveal flex-col items-center justify-center border-4',
              tier === 'special' ? 'border-gold-400 bg-gold-400/15' : tier === 'lucky' ? 'border-lime-400 bg-lime-400/10' : 'border-electric-400 bg-electric-500/15',
            )}
          >
            <span className={cx('px-2 py-0.5 text-xs font-bold uppercase tracking-widest', TIER_STYLE[tier].chip)}>{TIER_STYLE[tier].label}</span>
            <span className={cx('mt-2 font-display text-5xl font-extrabold uppercase', tier === 'special' ? 'text-gold-300' : 'text-white')}>
              {prize?.name}
            </span>
          </div>
        )}
        <Button className="mt-6 w-full" variant="lime" size="lg" onClick={onClose} disabled={!done}>
          {done ? 'Đóng' : 'Đang bốc quà…'}
        </Button>
      </div>
    </Modal>
  );
}

export function MinigameScreen() {
  const { state, run } = useStore();
  const stats = useMinigameStats();
  const [editPrizes, setEditPrizes] = useState(false);
  const [reveal, setReveal] = useState<{ key: string; prizeId: string } | null>(null);
  const draw = (key: string) => {
    const r = run((s) => mgAwardRandom(s, key));
    if (!r.ok) return;
    const e = r.state.minigame.find((x) => x.athleteKey === key)!;
    setReveal({ key, prizeId: e.prizeIds[e.prizeIds.length - 1] });
  };
  const [filter, setFilter] = useState<'all' | 'todo' | 'hit' | 'prize'>('all');
  const athletes = athletesOf(state.teams);
  const byKey = new Map(state.minigame.map((e) => [e.athleteKey, e]));
  const prizeName = (id: string) => state.prizes.find((p) => p.id === id)?.name ?? '—';
  const rows = athletes.filter((a) => {
    const e = byKey.get(a.key);
    if (!e) return false;
    if (filter === 'todo') return !e.participated;
    if (filter === 'hit') return e.hit;
    if (filter === 'prize') return e.prizeIds.length > 0;
    return true;
  });
  const allow = state.settings.allowMultiplePrizes;

  return (
    <div className="space-y-6">
      <PageTitle
        title="Lucky Gift Challenge"
        sub="Mini-game giờ nghỉ: VĐV đánh cầu vào vùng mục tiêu để nhận quà ngẫu nhiên. Không ảnh hưởng tới kết quả thi đấu."
        action={
          <>
            <Button onClick={() => setEditPrizes(true)}>Cấu hình quà</Button>
            <Button variant="lime" onClick={() => go('/tv?p=mg')}>Trình chiếu</Button>
          </>
        }
      />

      <div className="relative overflow-hidden bg-navy-900 p-5 text-white">
        <TargetMark className="absolute -right-6 -top-6 h-40 w-40 text-lime-400/15" />
        <div className="relative grid grid-cols-2 gap-3 sm:grid-cols-5">
          <StatCard label="Tổng VĐV" value={stats.total} tone="navy" />
          <StatCard label="Đã tham gia" value={stats.participated} tone="navy" hint={`${Math.round((stats.participated / Math.max(1, stats.total)) * 100)}%`} />
          <StatCard label="Trúng mục tiêu" value={stats.hits} tone="navy" />
          <StatCard label="Quà đã trao" value={stats.awarded} tone="navy" />
          <StatCard label="Quà còn lại" value={stats.remaining} tone="navy" />
        </div>
        <div className="relative mt-4 h-2 bg-navy-700">
          <div className="h-full bg-lime-400 transition-all" style={{ width: `${(stats.participated / Math.max(1, stats.total)) * 100}%` }} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {state.prizes.map((p) => (
          <PrizeCard key={p.id} prize={p} remaining={remainingOf(p, state.minigame)} />
        ))}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4"
          checked={allow}
          onChange={(e) => run((s) => updateSettings(s, { allowMultiplePrizes: e.target.checked }))}
        />
        Cho phép một VĐV nhận nhiều phần quà
      </label>

      {stats.remaining === 0 && <Notice tone="warn">Đã hết quà trong kho. Thêm số lượng ở “Cấu hình quà” nếu cần.</Notice>}

      <Panel
        title="Danh sách VĐV"
        action={
          <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Lọc">
            <option value="all">Tất cả ({athletes.length})</option>
            <option value="todo">Chưa tham gia</option>
            <option value="hit">Trúng mục tiêu</option>
            <option value="prize">Đã nhận quà</option>
          </select>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <th className="px-3 py-2">VĐV</th>
                <th className="px-2 py-2">Đội</th>
                <th className="px-2 py-2">Tham gia</th>
                <th className="px-2 py-2">Kết quả</th>
                <th className="px-2 py-2">Quà nhận được</th>
                <th className="px-3 py-2 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const e = byKey.get(a.key)!;
                const canAward = e.hit && (allow || e.prizeIds.length === 0) && stats.remaining > 0;
                return (
                  <tr key={a.key} className={cx('border-t border-slate-100', e.hit && 'bg-lime-400/10')}>
                    <td className="px-3 py-2 font-semibold">{a.name || <span className="italic text-slate-400">Chưa nhập tên</span>}</td>
                    <td className="px-2 text-slate-600">{a.teamName}</td>
                    <td className="px-2">
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          checked={e.participated}
                          onChange={(ev) => run((s) => mgParticipated(s, a.key, ev.target.checked))}
                        />
                        <span className={e.participated ? 'font-semibold text-navy-900' : 'text-slate-400'}>
                          {e.participated ? 'Đã tham gia' : 'Chưa'}
                        </span>
                      </label>
                    </td>
                    <td className="px-2">
                      <div className="inline-flex">
                        <button
                          type="button"
                          onClick={() => run((s) => mgHit(s, a.key, true))}
                          className={cx('border px-2 py-1 text-xs font-bold uppercase', e.hit === true ? 'border-lime-500 bg-lime-400 text-navy-950' : 'border-slate-300 bg-white text-slate-500')}
                        >
                          Trúng
                        </button>
                        <button
                          type="button"
                          onClick={() => run((s) => mgHit(s, a.key, false))}
                          className={cx('border border-l-0 px-2 py-1 text-xs font-bold uppercase', e.hit === false ? 'border-slate-500 bg-slate-600 text-white' : 'border-slate-300 bg-white text-slate-500')}
                        >
                          Trượt
                        </button>
                      </div>
                    </td>
                    <td className="px-2">
                      {e.prizeIds.length ? (
                        <div className="flex flex-wrap gap-1">
                          {e.prizeIds.map((id, i) => {
                            const p = state.prizes.find((x) => x.id === id);
                            return (
                              <span key={i} className={cx('px-1.5 py-0.5 text-xs font-bold', p ? TIER_STYLE[p.tier].chip : 'bg-slate-100')}>
                                {prizeName(id)}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button size="sm" variant="lime" disabled={!canAward} onClick={() => draw(a.key)}>
                          Bốc quà ngẫu nhiên
                        </Button>
                        <select
                          aria-label="Gán quà thủ công"
                          className="py-0.5 text-xs"
                          value=""
                          disabled={!canAward}
                          onChange={(ev) => ev.target.value && run((s) => mgAssign(s, a.key, ev.target.value), 'Đã gán quà.')}
                        >
                          <option value="">Gán quà…</option>
                          {state.prizes.map((p) => (
                            <option key={p.id} value={p.id} disabled={remainingOf(p, state.minigame) === 0}>
                              {p.name} ({remainingOf(p, state.minigame)})
                            </option>
                          ))}
                        </select>
                        {e.prizeIds.length > 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => confirm('Thu hồi quà của VĐV này?') && run((s) => mgRevoke(s, a.key), 'Đã thu hồi quà.')}
                          >
                            Thu hồi
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      <PrizeEditor open={editPrizes} onClose={() => setEditPrizes(false)} />
      <RevealModal reveal={reveal} onClose={() => setReveal(null)} />
    </div>
  );
}
