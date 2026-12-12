import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { slotLabels, useTeams } from '../state/selectors';
import { Button, Notice, PageTitle, Panel, StatCard, cx, groupColor } from '../components/ui';
import {
  capacitySummary,
  clockLabel,
  courtsAt,
  matchMinutes,
  parseClock,
  rentalEnd,
  slotMinutes,
  validateSchedule,
} from '../logic/schedule';
import { groupsOf, runAutoSchedule, setSchedule, updateSettings } from '../logic/tournament';
import { bracketOf } from '../logic/knockout';
import type { BreakBlock, CourtWindow, Match, Settings } from '../logic/types';

function NumField({ label, value, onChange, suffix }: { label: string; value: number; onChange: (n: number) => void; suffix?: string }) {
  return (
    <label className="text-xs font-semibold text-slate-600">
      {label}
      <div className="mt-1 flex items-center gap-1">
        <input type="number" min={0} className="tabular w-20" value={value} onChange={(e) => onChange(Number(e.target.value))} />
        {suffix && <span className="font-normal text-slate-500">{suffix}</span>}
      </div>
    </label>
  );
}

function SettingsForm() {
  const { state, run } = useStore();
  const [d, setD] = useState<Settings>(state.settings);
  const [seen, setSeen] = useState(state.settings);
  if (seen !== state.settings) {
    setSeen(state.settings);
    setD(state.settings);
  }
  const dirty = JSON.stringify(d) !== JSON.stringify(state.settings);
  const setWin = (i: number, p: Partial<CourtWindow>) =>
    setD({ ...d, courtWindows: d.courtWindows.map((w, j) => (i === j ? { ...w, ...p } : w)) });
  const setBreak = (i: number, p: Partial<BreakBlock>) =>
    setD({ ...d, breaks: d.breaks.map((w, j) => (i === j ? { ...w, ...p } : w)) });
  const clock = (n: number) => clockLabel(d.startTime, n);
  const fromClock = (c: string) => parseClock(d.startTime, c) ?? 0;

  return (
    <Panel title="Cấu hình lịch">
      <div className="space-y-5 p-4">
        <div className="flex flex-wrap gap-4">
          <label className="text-xs font-semibold text-slate-600">
            Giờ bắt đầu
            <input type="time" className="mt-1 block" value={d.startTime} onChange={(e) => setD({ ...d, startTime: e.target.value })} />
          </label>
          <NumField label="Trận vòng bảng" value={d.groupMatchMinutes} suffix="phút" onChange={(n) => setD({ ...d, groupMatchMinutes: n })} />
          <NumField label="Trận knock-out" value={d.koMatchMinutes} suffix="phút" onChange={(n) => setD({ ...d, koMatchMinutes: n })} />
          <NumField label="Chuyển trận" value={d.transitionMinutes} suffix="phút" onChange={(n) => setD({ ...d, transitionMinutes: n })} />
          <NumField label="Nghỉ tối thiểu/đội" value={d.minRestMinutes} suffix="phút" onChange={(n) => setD({ ...d, minRestMinutes: n })} />
        </div>
        <div>
          <div className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-500">Khung thuê sân</div>
          <div className="space-y-2">
            {d.courtWindows.map((w, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                Từ <input type="time" value={clock(w.from)} onChange={(e) => setWin(i, { from: fromClock(e.target.value) })} />
                đến <input type="time" value={clock(w.to)} onChange={(e) => setWin(i, { to: fromClock(e.target.value) })} />
                <input type="number" min={0} className="tabular w-16" value={w.courts} onChange={(e) => setWin(i, { courts: Number(e.target.value) })} /> sân
                <Button size="sm" variant="ghost" onClick={() => setD({ ...d, courtWindows: d.courtWindows.filter((_, j) => j !== i) })}>Xóa</Button>
              </div>
            ))}
            <Button
              size="sm"
              onClick={() => {
                const end = rentalEnd(d.courtWindows);
                setD({ ...d, courtWindows: [...d.courtWindows, { from: end, to: end + 60, courts: 2 }] });
              }}
            >
              + Thêm khung giờ
            </Button>
          </div>
        </div>
        <div>
          <div className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-500">Khung nghỉ / mini-game (giữ một sân trong giờ nghỉ)</div>
          <div className="space-y-2">
            {d.breaks.map((b, i) => (
              <div key={b.id} className="flex flex-wrap items-center gap-2 text-sm">
                <input className="w-48" value={b.label} onChange={(e) => setBreak(i, { label: e.target.value })} />
                lúc <input type="time" value={clock(b.start)} onChange={(e) => setBreak(i, { start: fromClock(e.target.value) })} />
                <input type="number" min={5} className="tabular w-16" value={b.duration} onChange={(e) => setBreak(i, { duration: Number(e.target.value) })} /> phút, sân
                <input type="number" min={1} className="tabular w-14" value={b.court} onChange={(e) => setBreak(i, { court: Number(e.target.value) })} />
                <Button size="sm" variant="ghost" onClick={() => setD({ ...d, breaks: d.breaks.filter((_, j) => j !== i) })}>Xóa</Button>
              </div>
            ))}
            <Button
              size="sm"
              onClick={() =>
                setD({ ...d, breaks: [...d.breaks, { id: `mg${Date.now().toString(36)}`, label: 'Lucky Gift Challenge', start: 90, duration: 15, court: 4 }] })
              }
            >
              + Thêm khung mini-game
            </Button>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="primary" disabled={!dirty} onClick={() => run((s) => updateSettings(s, d), 'Đã lưu cấu hình. Bấm "Xếp lịch tự động" để áp dụng.')}>
            Lưu cấu hình
          </Button>
          {dirty && <Button variant="ghost" onClick={() => setD(state.settings)}>Hủy thay đổi</Button>}
        </div>
      </div>
    </Panel>
  );
}

const PX = 4; // px mỗi phút

function Timeline({ issuesIds }: { issuesIds: Set<string> }) {
  const { state } = useStore();
  const teams = useTeams();
  const s = state.settings;
  const placed = state.matches.filter((m) => m.start !== null && m.court !== null && m.status !== 'cancelled');
  const end = Math.max(rentalEnd(s.courtWindows), ...placed.map((m) => m.start! + slotMinutes(m, s)), 60);
  const courts = Math.max(...s.courtWindows.map((w) => w.courts), ...placed.map((m) => m.court!), 1);
  const rent = rentalEnd(s.courtWindows);
  const hours = Array.from({ length: Math.ceil(end / 30) + 1 }, (_, i) => i * 30);
  const short = (m: Match, side: 'A' | 'B') => {
    const id = side === 'A' ? m.teamA : m.teamB;
    return id ? teams.get(id)?.name : slotLabels(m.code, state)?.[side === 'A' ? 0 : 1];
  };
  return (
    <div className="overflow-x-auto">
      <div className="relative" style={{ width: end * PX + 80 }}>
        <div className="relative ml-[72px] h-6 border-b border-slate-200">
          {hours.map((h) => (
            <span key={h} className="tabular absolute -translate-x-1/2 text-[10px] font-semibold text-slate-500" style={{ left: h * PX }}>
              {clockLabel(s.startTime, h)}
            </span>
          ))}
        </div>
        {Array.from({ length: courts }, (_, i) => i + 1).map((c) => (
          <div key={c} className="flex border-b border-slate-100">
            <div className="flex w-[72px] shrink-0 items-center font-display text-sm font-bold uppercase text-navy-800">Sân {c}</div>
            <div className="relative h-[58px] flex-1">
              {/* vùng không có sân */}
              {Array.from({ length: Math.ceil(end / 5) }, (_, k) => k * 5)
                .filter((t) => courtsAt(t, s.courtWindows) < c)
                .map((t) => (
                  <div key={t} className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,#e2e8f0_0_4px,transparent_4px_8px)]" style={{ left: t * PX, width: 5 * PX }} />
                ))}
              {s.breaks
                .filter((b) => b.court === c)
                .map((b) => (
                  <div
                    key={b.id}
                    className="absolute inset-y-1 flex items-center justify-center overflow-hidden border border-gold-400 bg-gold-300/40 px-1 text-[10px] font-bold uppercase text-navy-900"
                    style={{ left: b.start * PX, width: b.duration * PX }}
                    title={b.label}
                  >
                    {b.label}
                  </div>
                ))}
              {placed
                .filter((m) => m.court === c)
                .map((m) => (
                  <div
                    key={m.id}
                    className={cx(
                      'absolute inset-y-1 overflow-hidden border-l-4 px-1.5 py-0.5 text-[10px] leading-tight',
                      m.stage === 'group' ? '' : 'border-gold-400 bg-navy-900 text-white',
                      m.status === 'completed' && 'opacity-60',
                      m.status === 'live' && 'ring-2 ring-red-500',
                      issuesIds.has(m.id) && 'outline-2 outline-red-500',
                    )}
                    style={{
                      left: m.start! * PX,
                      width: matchMinutes(m, s) * PX,
                      ...(m.stage === 'group' ? { borderColor: groupColor(m.group).main, background: groupColor(m.group).soft } : {}),
                    }}
                    title={`${m.code}: ${short(m, 'A')} vs ${short(m, 'B')}`}
                  >
                    <div className="font-display text-xs font-bold">{m.code}</div>
                    <div className="truncate">{short(m, 'A')}</div>
                    <div className="truncate">{short(m, 'B')}</div>
                  </div>
                ))}
            </div>
          </div>
        ))}
        <div className="pointer-events-none absolute bottom-0 top-6 w-0.5 bg-red-500" style={{ left: 72 + rent * PX }}>
          <span className="absolute left-1 top-0 whitespace-nowrap bg-red-500 px-1 text-[10px] font-bold uppercase text-white">Hết giờ thuê</span>
        </div>
      </div>
    </div>
  );
}

export function ScheduleScreen() {
  const { state, run } = useStore();
  const teams = useTeams();
  const s = state.settings;
  const issues = useMemo(() => validateSchedule(state.matches, s, bracketOf(state)), [state, s]);
  const cap = capacitySummary(state.matches, s);
  const issueIds = new Set(issues.filter((i) => i.severity === 'error').flatMap((i) => i.matchIds));
  const sorted = [...state.matches].sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999) || (a.court ?? 0) - (b.court ?? 0));
  const maxCourt = Math.max(...s.courtWindows.map((w) => w.courts), 1);

  return (
    <div className="space-y-6">
      <PageTitle
        title="Lịch thi đấu & sân"
        sub={`${s.courtWindows.map((w) => `${w.courts} sân ${clockLabel(s.startTime, w.from)}–${clockLabel(s.startTime, w.to)}`).join(', ') || 'Chưa có khung thuê sân'}. Lịch tự động tránh trùng sân, trùng đội và đảm bảo thời gian nghỉ.`}
        action={
          <Button
            variant="primary"
            disabled={!state.fixturesGenerated}
            onClick={() => confirm('Xếp lại lịch cho mọi trận chưa đấu? Sân/giờ chỉnh tay sẽ bị thay thế.') && run(runAutoSchedule, 'Đã xếp lịch tự động.')}
          >
            Xếp lịch tự động
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Công suất sân" value={`${cap.availableCourtMinutes}`} hint="phút-sân trong giờ thuê (trừ mini-game)" />
        <StatCard label="Nhu cầu" value={`${cap.requiredCourtMinutes}`} hint="phút-sân (trận + chuyển trận)" tone={cap.requiredCourtMinutes > cap.availableCourtMinutes ? 'live' : 'default'} />
        <StatCard label="Hết giờ thuê" value={clockLabel(s.startTime, cap.rentalEnd)} />
        <StatCard
          label="Dự kiến kết thúc"
          value={cap.projectedEnd === null ? '—' : clockLabel(s.startTime, cap.projectedEnd)}
          tone={cap.projectedEnd !== null && cap.projectedEnd > cap.rentalEnd ? 'live' : 'gold'}
        />
      </div>
      {!cap.feasible && (
        <Notice tone="error">
          <strong>Lịch hiện tại không vừa giờ thuê sân.</strong> Với {s.groupMatchMinutes} phút/trận vòng bảng và {s.koMatchMinutes} phút/trận
          knock-out (+{s.transitionMinutes} phút chuyển trận), {state.matches.length} trận cần {cap.requiredCourtMinutes} phút-sân nhưng chỉ có{' '}
          {cap.availableCourtMinutes}. Các lựa chọn: rút ngắn thời lượng ước tính, thuê thêm sân/giờ, hoặc đánh một số trận knock-out
          sau giờ thuê.
        </Notice>
      )}
      {issues.length > 0 && (
        <Panel title={`Cảnh báo lịch (${issues.length})`}>
          <ul className="max-h-60 divide-y divide-slate-100 overflow-auto text-sm">
            {issues.map((i, k) => (
              <li key={k} className="flex items-start gap-2 px-4 py-2">
                <span className={cx('mt-0.5 shrink-0 px-1.5 text-[10px] font-bold uppercase', i.severity === 'error' ? 'bg-red-600 text-white' : 'bg-amber-200 text-amber-900')}>
                  {i.severity === 'error' ? 'Lỗi' : 'Lưu ý'}
                </span>
                {i.message}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="Biểu đồ sân">
        <div className="p-3">
          <Timeline issuesIds={issueIds} />
          <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-slate-600">
            {groupsOf(state).map((g) => (
              <span key={g} className="flex items-center gap-1">
                <span className="h-3 w-3 border-l-4" style={{ borderColor: groupColor(g).main, background: groupColor(g).soft }} /> Bảng {g}
              </span>
            ))}
            <span className="flex items-center gap-1"><span className="h-3 w-3 border-l-4 border-gold-400 bg-navy-900" /> Knock-out</span>
            <span className="flex items-center gap-1"><span className="h-3 w-3 border border-gold-400 bg-gold-300/40" /> Mini-game</span>
            <span className="flex items-center gap-1"><span className="h-3 w-3 bg-[repeating-linear-gradient(135deg,#cbd5e1_0_3px,transparent_3px_6px)]" /> Sân không thuê</span>
          </div>
        </div>
      </Panel>
      <SettingsForm />
      <Panel title="Điều chỉnh thủ công">
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-[640px] text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <th className="px-3 py-2">Trận</th>
                <th className="px-2 py-2">Đội</th>
                <th className="px-2 py-2">Giờ</th>
                <th className="px-2 py-2">Sân</th>
                <th className="px-2 py-2">Kiểm tra</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((m) => {
                const mine = issues.filter((i) => i.matchIds.includes(m.id) && i.kind !== 'unscheduled');
                return (
                  <tr key={m.id} className="border-t border-slate-100">
                    <td className="px-3 py-1.5 font-display font-bold">{m.code}</td>
                    <td className="px-2 text-xs">
                      {m.teamA ? teams.get(m.teamA)?.name : slotLabels(m.code, state)?.[0]} vs {m.teamB ? teams.get(m.teamB)?.name : slotLabels(m.code, state)?.[1]}
                    </td>
                    <td className="px-2">
                      <input
                        type="time"
                        aria-label={`Giờ ${m.code}`}
                        value={m.start === null ? '' : clockLabel(s.startTime, m.start)}
                        onChange={(e) => {
                          const v = e.target.value ? parseClock(s.startTime, e.target.value) : null;
                          run((st) => setSchedule(st, m.id, m.court, v));
                        }}
                      />
                    </td>
                    <td className="px-2">
                      <select
                        aria-label={`Sân ${m.code}`}
                        value={m.court ?? ''}
                        onChange={(e) => run((st) => setSchedule(st, m.id, e.target.value ? Number(e.target.value) : null, m.start))}
                      >
                        <option value="">—</option>
                        {Array.from({ length: maxCourt }, (_, i) => (
                          <option key={i} value={i + 1}>Sân {i + 1}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 text-xs">
                      {mine.length ? (
                        <span className={mine.some((i) => i.severity === 'error') ? 'font-semibold text-red-600' : 'text-amber-700'}>
                          {mine.map((i) => i.message).join(' · ')}
                        </span>
                      ) : (
                        <span className="text-emerald-600">OK</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
