import { useState } from 'react';
import { useStore } from '../state/store';
import { Button, GroupTag, Notice, PageTitle, cx } from '../components/ui';
import { generateFixtures, hasStarted, updateTeam, validateTeams } from '../logic/tournament';
import type { GroupId, Team } from '../logic/types';

function TeamEditor({ team, index, locked }: { team: Team; index: number; locked: boolean }) {
  const { run } = useStore();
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
  return (
    <div className={cx('border bg-white', draft.group === 'A' ? 'border-t-4 border-slate-200 border-t-group-a' : 'border-t-4 border-slate-200 border-t-group-b')}>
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
          {(['A', 'B'] as const).map((g) => (
            <button
              key={g}
              type="button"
              disabled={locked}
              onClick={() => setGroup(g)}
              className={cx(
                'h-8 w-8 border font-display text-sm font-bold transition-colors disabled:cursor-not-allowed',
                draft.group === g
                  ? g === 'A'
                    ? 'border-group-a bg-group-a text-white'
                    : 'border-group-b bg-group-b text-white'
                  : 'border-slate-300 bg-white text-slate-500 hover:bg-slate-50',
              )}
              aria-pressed={draft.group === g}
            >
              {g}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-2 p-3">
        {[0, 1].map((i) => (
          <label key={i} className="flex items-center gap-2 text-xs text-slate-500">
            <span className="w-12 shrink-0 font-semibold uppercase">VĐV {i + 1}</span>
            <input
              className="min-w-0 flex-1"
              value={draft.players[i]}
              placeholder="Họ và tên"
              onChange={(e) => {
                const players = [...draft.players] as [string, string];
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
            <option value="Transcosmos">Transcosmos</option>
            <option value="Kamioka">Kamioka</option>
            <option value="Transcosmos × Kamioka">Transcosmos × Kamioka</option>
          </select>
        </label>
        {dirty && (
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDraft(team)}>Hủy</Button>
            <Button size="sm" variant="primary" onClick={() => save(draft)}>Lưu</Button>
          </div>
        )}
      </div>
    </div>
  );
}

export function TeamsScreen() {
  const { state, run } = useStore();
  const errors = validateTeams(state.teams);
  const started = hasStarted(state);
  const countA = state.teams.filter((t) => t.group === 'A').length;
  const athletes = state.teams.flatMap((t) => t.players).filter((p) => p.trim()).length;

  const gen = () => {
    if (state.fixturesGenerated && !confirm('Tạo lại toàn bộ lịch thi đấu? Lịch và sân hiện tại sẽ bị thay thế.')) return;
    run(generateFixtures, 'Đã tạo 30 trận vòng bảng + 11 trận knock-out và xếp lịch tự động.');
  };

  return (
    <div className="space-y-5">
      <PageTitle
        title="Đội & vận động viên"
        sub="Nhập tên đội, hai VĐV mỗi đội và chia bảng. Bảng chỉ đổi được trước khi giải bắt đầu."
        action={
          <Button variant="primary" onClick={gen} disabled={errors.length > 0 || started}>
            {state.fixturesGenerated ? 'Tạo lại lịch thi đấu' : 'Tạo lịch thi đấu'}
          </Button>
        }
      />
      <div className="flex flex-wrap gap-3 text-sm">
        <Count label="Đội" value={state.teams.length} target={12} />
        <Count label="VĐV" value={athletes} target={24} />
        <Count label="Bảng A" value={countA} target={6} />
        <Count label="Bảng B" value={state.teams.length - countA} target={6} />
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
      {started && <Notice>Giải đã bắt đầu: có thể sửa tên đội/VĐV nhưng không đổi bảng hay tạo lại lịch.</Notice>}
      {(['A', 'B'] as const).map((g) => (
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
    </div>
  );
}

function Count({ label, value, target }: { label: string; value: number; target: number }) {
  const okay = value === target;
  return (
    <div className={cx('tabular border px-3 py-1.5 font-semibold', okay ? 'border-lime-500 bg-lime-400/15' : 'border-amber-400 bg-amber-50')}>
      {label}: {value}/{target}
    </div>
  );
}
