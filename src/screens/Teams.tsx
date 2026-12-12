import { useState } from 'react';
import { useStore } from '../state/store';
import { Button, GroupTag, Notice, PageTitle, cx, groupColor } from '../components/ui';
import {
  addTeam,
  generateFixtures,
  groupsOf,
  hasStarted,
  redistributeTeams,
  removeTeam,
  updateTeam,
  validateTeams,
} from '../logic/tournament';
import type { GroupId, Team } from '../logic/types';

function TeamEditor({ team, index, locked }: { team: Team; index: number; locked: boolean }) {
  const { state, run } = useStore();
  const groups = groupsOf(state);
  const orgs = state.settings.organizations;
  const [draft, setDraft] = useState(team);
  const dirty = JSON.stringify(draft) !== JSON.stringify(team);
  // đồng bộ khi dữ liệu ngoài thay đổi
  const [seen, setSeen] = useState(team);
  if (seen !== team) {
    setSeen(team);
    setDraft(team);
  }
  const save = (t: Team) => run((s) => updateTeam(s, t), 'Đã lưu đội.');
  const setGroup = (g: GroupId) => {
    const next = { ...draft, group: g };
    setDraft(next);
    if (!dirty) save(next);
  };
  const col = groupColor(draft.group);
  return (
    <div className="border border-t-4 border-slate-200 bg-white" style={{ borderTopColor: col.main }}>
      <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
        <span className="tabular font-display text-sm font-bold text-slate-400">#{String(index + 1).padStart(2, '0')}</span>
        <input
          aria-label="Tên đội"
          className="min-w-0 flex-1 font-semibold"
          value={draft.name}
          placeholder={`Tên đội ${index + 1}`}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
        <div className="flex" role="group" aria-label="Bảng">
          {groups.map((g) => (
            <button
              key={g}
              type="button"
              disabled={locked}
              onClick={() => setGroup(g)}
              className={cx(
                '-ml-px h-8 w-8 border font-display text-sm font-bold transition-colors first:ml-0 disabled:cursor-not-allowed',
                draft.group === g ? 'text-white' : 'border-slate-300 bg-white text-slate-500 hover:bg-slate-50',
              )}
              style={draft.group === g ? { background: groupColor(g).main, borderColor: groupColor(g).main } : undefined}
              aria-pressed={draft.group === g}
            >
              {g}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-2 p-3">
        {draft.players.map((_, i) => (
          <label key={i} className="flex items-center gap-2 text-xs text-slate-500">
            <span className="w-12 shrink-0 font-semibold uppercase">{draft.players.length > 1 ? `VĐV ${i + 1}` : 'VĐV'}</span>
            <input
              className="min-w-0 flex-1"
              value={draft.players[i]}
              placeholder="Họ và tên"
              onChange={(e) => {
                const players = [...draft.players];
                players[i] = e.target.value;
                setDraft({ ...draft, players });
              }}
            />
          </label>
        ))}
        <label className="flex items-center gap-2 text-xs text-slate-500">
          <span className="w-12 shrink-0 font-semibold uppercase">Đơn vị</span>
          <select className="min-w-0 flex-1" value={draft.org} onChange={(e) => setDraft({ ...draft, org: e.target.value })}>
            <option value="">—</option>
            {[...orgs, ...(draft.org && !orgs.includes(draft.org) ? [draft.org] : [])].map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
        <div className="flex justify-end gap-2">
          {!locked && !dirty && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => confirm(`Xóa "${team.name}"?`) && run((s) => removeTeam(s, team.id), 'Đã xóa đội.')}
            >
              Xóa đội
            </Button>
          )}
        {dirty && (
          <>
            <Button size="sm" variant="ghost" onClick={() => setDraft(team)}>Hủy</Button>
            <Button size="sm" variant="primary" onClick={() => save(draft)}>Lưu</Button>
          </>
        )}
        </div>
      </div>
    </div>
  );
}

export function TeamsScreen() {
  const { state, run } = useStore();
  const f = state.settings.format;
  const errors = validateTeams(state.teams, f);
  const started = hasStarted(state);
  const groups = groupsOf(state);
  const athletes = state.teams.flatMap((t) => t.players).filter((p) => p.trim()).length;
  const minPer = Math.max(2, f.qualifiersPerGroup);

  const gen = () => {
    if (state.fixturesGenerated && !confirm('Tạo lại toàn bộ lịch thi đấu? Lịch và sân hiện tại sẽ bị thay thế.')) return;
    run(generateFixtures, 'Đã tạo lịch thi đấu và xếp sân tự động.');
  };

  return (
    <div className="space-y-5">
      <PageTitle
        title="Đội & vận động viên"
        sub={`Nhập tên đội, ${f.playersPerTeam === 2 ? 'hai VĐV' : 'VĐV'} mỗi đội và chia bảng. Thể thức (số bảng, đơn/đôi…) chỉnh ở mục Thể thức. Bảng chỉ đổi được trước khi giải bắt đầu.`}
        action={
          <>
            <Button onClick={() => run(addTeam)} disabled={started}>+ Thêm đội</Button>
            {groups.length > 1 && (
              <Button
                onClick={() => confirm('Chia lại toàn bộ đội vào các bảng theo thứ tự danh sách?') && run(redistributeTeams)}
                disabled={started}
              >
                Chia bảng tự động
              </Button>
            )}
            <Button variant="primary" onClick={gen} disabled={errors.length > 0 || started}>
              {state.fixturesGenerated ? 'Tạo lại lịch thi đấu' : 'Tạo lịch thi đấu'}
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap gap-3 text-sm">
        <Count label="Đội" value={state.teams.length} ok={state.teams.length >= 2} />
        <Count label="VĐV" value={athletes} target={state.teams.length * f.playersPerTeam} />
        {groups.map((g) => {
          const n = state.teams.filter((t) => t.group === g).length;
          return <Count key={g} label={`Bảng ${g}`} value={n} ok={n >= minPer} />;
        })}
      </div>
      {errors.length > 0 && (
        <Notice tone="warn">
          <strong>Chưa thể tạo lịch:</strong>
          <ul className="mt-1 list-disc pl-5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Notice>
      )}
      {started && <Notice>Giải đã bắt đầu: có thể sửa tên đội/VĐV nhưng không đổi bảng, thêm/xóa đội hay tạo lại lịch.</Notice>}
      {groups.map((g) => (
        <section key={g}>
          <h2 className="mb-2 flex items-center gap-2 font-display text-xl font-bold uppercase tracking-wide">
            <GroupTag group={g} /> Bảng {g}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {state.teams
              .map((t, i) => ({ t, i }))
              .filter(({ t }) => t.group === g)
              .map(({ t, i }) => (
                <TeamEditor key={t.id} team={t} index={i} locked={started} />
              ))}
          </div>
        </section>
      ))}
      {state.teams.some((t) => !groups.includes(t.group)) && (
        <section>
          <h2 className="mb-2 font-display text-xl font-bold uppercase tracking-wide text-red-700">Chưa xếp bảng</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {state.teams
              .map((t, i) => ({ t, i }))
              .filter(({ t }) => !groups.includes(t.group))
              .map(({ t, i }) => (
                <TeamEditor key={t.id} team={t} index={i} locked={started} />
              ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Count({ label, value, target, ok }: { label: string; value: number; target?: number; ok?: boolean }) {
  const okay = ok ?? value === target;
  return (
    <div className={cx('tabular border px-3 py-1.5 font-semibold', okay ? 'border-lime-500 bg-lime-400/15' : 'border-amber-400 bg-amber-50')}>
      {label}: {value}
      {target !== undefined && `/${target}`}
    </div>
  );
}
