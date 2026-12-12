import { useState } from 'react';
import { useStore } from '../state/store';
import { Button, GroupTag, Notice, PageTitle, Panel, cx } from '../components/ui';
import {
  defaultFormat,
  distributeGroups,
  hasStarted,
  MAX_GROUPS,
  updateFormat,
  updateSettings,
} from '../logic/tournament';
import { generateBracket, GROUP_LETTERS, sourceLabel, STAGE_LABEL, koStagesOf } from '../logic/knockout';
import { rulesLabel } from '../logic/scoring';
import { TIEBREAK_LABEL } from '../logic/ranking';
import type { FormatConfig, Match, ScoreRules, TiebreakCriterion } from '../logic/types';

const ALL_CRITERIA: TiebreakCriterion[] = ['wins', 'h2h', 'diff', 'pointsFor', 'pointsAgainst'];

const CRITERION_HINT: Record<TiebreakCriterion, string> = {
  wins: 'Nhiều trận thắng hơn xếp trên',
  h2h: '2 đội: ai thắng trận gặp nhau; ≥3 đội: bảng phụ giữa các đội hòa',
  diff: 'Điểm ghi được trừ điểm bị ghi (toàn bảng)',
  pointsFor: 'Tổng điểm ghi được (toàn bảng)',
  pointsAgainst: 'Ít điểm bị ghi hơn xếp trên',
};

interface Preset {
  name: string;
  desc: string;
  format: Partial<FormatConfig>;
}

const R = (target: number, winBy2 = false, cap = target): ScoreRules => ({ target, cap: winBy2 ? cap : target, winBy2 });

const PRESETS: Preset[] = [
  {
    name: 'Giải 12/12 (mặc định)',
    desc: '2 bảng, tất cả đi tiếp, play-in → tứ kết. Chạm 15 / 21.',
    format: { ...defaultFormat() },
  },
  {
    name: '4 bảng · top 2 vào tứ kết',
    desc: '8 đội vào tứ kết, có tranh hạng 3.',
    format: { groupCount: 4, qualifiersPerGroup: 2, thirdPlace: true, seeding: 'interleave' },
  },
  {
    name: '2 bảng · top 2 vào bán kết',
    desc: 'Nhất bảng này gặp nhì bảng kia.',
    format: { groupCount: 2, qualifiersPerGroup: 2, seeding: 'interleave' },
  },
  {
    name: 'Vòng tròn 1 bảng',
    desc: 'Mọi đội gặp nhau, đứng đầu là vô địch, không knock-out.',
    format: { groupCount: 1, qualifiersPerGroup: 0, thirdPlace: false },
  },
  {
    name: '1 bảng · top 4 vào bán kết',
    desc: 'Vòng tròn rồi 1 gặp 4, 2 gặp 3.',
    format: { groupCount: 1, qualifiersPerGroup: 4 },
  },
  {
    name: 'Luật BWF (21, cách 2, tối đa 30)',
    desc: 'Chỉ đổi luật điểm cho mọi vòng.',
    format: { scoring: { group: R(21, true, 30), knockout: R(21, true, 30), final: R(21, true, 30) } },
  },
];

function Num({
  label,
  value,
  onChange,
  min = 0,
  max = 99,
  disabled,
  hint,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <label className="text-xs font-semibold text-slate-600">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        disabled={disabled}
        className="tabular mt-1 block w-24 disabled:bg-slate-100"
        value={value}
        onChange={(e) => onChange(Math.round(Number(e.target.value)))}
      />
      {hint && <span className="mt-0.5 block font-normal text-slate-400">{hint}</span>}
    </label>
  );
}

function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: { v: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="text-xs font-semibold text-slate-600">
      {label}
      <div className="mt-1 flex flex-wrap" role="group" aria-label={label}>
        {options.map((o) => (
          <button
            key={String(o.v)}
            type="button"
            disabled={disabled}
            aria-pressed={value === o.v}
            onClick={() => onChange(o.v)}
            className={cx(
              '-ml-px border px-3 py-1.5 text-sm first:ml-0 disabled:cursor-not-allowed disabled:opacity-50',
              value === o.v ? 'z-10 border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function RulesRow({ label, rules, onChange }: { label: string; rules: ScoreRules; onChange: (r: ScoreRules) => void }) {
  return (
    <div className="flex flex-wrap items-end gap-4 border-b border-slate-100 py-3 last:border-0">
      <div className="w-28 font-display text-base font-bold uppercase text-navy-900">{label}</div>
      <Num label="Chạm" value={rules.target} min={1} onChange={(n) => onChange({ ...rules, target: n, cap: Math.max(rules.cap, n) })} />
      <label className="flex items-center gap-2 pb-2 text-sm">
        <input
          type="checkbox"
          checked={!!rules.winBy2}
          onChange={(e) =>
            onChange({ ...rules, winBy2: e.target.checked, cap: e.target.checked ? Math.max(rules.cap, rules.target + 9) : rules.target })
          }
        />
        Phải hơn 2 điểm
      </label>
      {rules.winBy2 && (
        <Num label="Tối đa" value={rules.cap} min={rules.target} onChange={(n) => onChange({ ...rules, cap: n })} hint="điểm vàng" />
      )}
      <div className="pb-2 text-xs text-slate-500">{rulesLabel(rules)}</div>
    </div>
  );
}

function roundRobinCount(n: number, legs: number) {
  return ((n * (n - 1)) / 2) * legs;
}

export function FormatScreen() {
  const { state, run } = useStore();
  const saved = state.settings.format;
  const [d, setD] = useState<FormatConfig>(saved);
  const [seen, setSeen] = useState(saved);
  if (seen !== saved) {
    setSeen(saved);
    setD(saved);
  }
  const started = hasStarted(state);
  const dirty = JSON.stringify(d) !== JSON.stringify(saved);
  const set = (p: Partial<FormatConfig>) => setD({ ...d, ...p });

  // Xem trước
  const groups = GROUP_LETTERS.slice(0, d.groupCount);
  const sameGroups = d.groupCount === saved.groupCount;
  const assignment = sameGroups ? state.teams.map((t) => t.group) : distributeGroups(state.teams.length, groups);
  const sizes = groups.map((g) => assignment.filter((x) => x === g).length);
  const groupMatchCount = sizes.reduce((n, k) => n + roundRobinCount(k, d.legs), 0);
  const bracket = generateBracket({ groups, qualifiersPerGroup: d.qualifiersPerGroup, seeding: d.seeding, thirdPlace: d.thirdPlace });
  const koStages = koStagesOf(bracket.map((b) => ({ stage: b.stage }) as Match));
  const minSize = Math.min(...sizes);
  const tooMany = d.qualifiersPerGroup > minSize;

  const moveCrit = (i: number, dir: number) => {
    const t = [...d.tiebreakers];
    const j = i + dir;
    if (j < 0 || j >= t.length) return;
    [t[i], t[j]] = [t[j], t[i]];
    set({ tiebreakers: t });
  };
  const toggleCrit = (c: TiebreakCriterion) =>
    set({ tiebreakers: d.tiebreakers.includes(c) ? d.tiebreakers.filter((x) => x !== c) : [...d.tiebreakers, c] });

  const save = () => {
    const structural =
      d.groupCount !== saved.groupCount ||
      d.legs !== saved.legs ||
      d.qualifiersPerGroup !== saved.qualifiersPerGroup ||
      d.seeding !== saved.seeding ||
      d.thirdPlace !== saved.thirdPlace;
    if (structural && state.fixturesGenerated && !confirm('Thay đổi thể thức sẽ xóa lịch thi đấu hiện tại (chưa có kết quả). Tiếp tục?')) return;
    run((s) => updateFormat(s, d), 'Đã lưu thể thức.');
  };

  return (
    <div className="max-w-5xl space-y-6">
      <PageTitle
        title="Thể thức giải"
        sub="Mọi thông số của giải đều chỉnh được: số bảng, đơn/đôi, số lượt, số đội đi tiếp, luật điểm, tiêu chí xếp hạng, tranh hạng 3, mini-game."
        action={
          <>
            {dirty && <Button variant="ghost" onClick={() => setD(saved)}>Hủy thay đổi</Button>}
            <Button variant="primary" disabled={!dirty} onClick={save}>
              Lưu thể thức
            </Button>
          </>
        }
      />
      {started && (
        <Notice>
          Giải đã có kết quả nên không đổi được cấu trúc (số bảng, lượt, đội đi tiếp, hạt giống, tranh hạng 3, đơn/đôi). Vẫn chỉnh được luật
          điểm cho các trận chưa đánh, tiêu chí xếp hạng và mini-game.
        </Notice>
      )}

      <InfoPanel />

      <Panel title="Mẫu nhanh">
        <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
          {PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              disabled={started && !('scoring' in p.format && Object.keys(p.format).length === 1)}
              onClick={() => setD({ ...d, ...p.format })}
              className="border border-slate-200 bg-white p-3 text-left hover:border-navy-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <div className="font-semibold text-navy-900">{p.name}</div>
              <div className="text-xs text-slate-500">{p.desc}</div>
            </button>
          ))}
        </div>
        <p className="px-4 pb-3 text-xs text-slate-500">Chọn mẫu chỉ điền sẵn vào form bên dưới; bấm “Lưu thể thức” để áp dụng.</p>
      </Panel>

      <Panel title="Cấu trúc giải">
        <div className="grid gap-5 p-4 md:grid-cols-2">
          <Choice
            label="Nội dung"
            value={d.playersPerTeam}
            disabled={started}
            options={[
              { v: 2, label: 'Đánh đôi' },
              { v: 1, label: 'Đánh đơn' },
            ]}
            onChange={(v) => set({ playersPerTeam: v })}
          />
          <Choice
            label="Số bảng"
            value={d.groupCount}
            disabled={started}
            options={Array.from({ length: MAX_GROUPS }, (_, i) => ({ v: i + 1, label: String(i + 1) }))}
            onChange={(v) => set({ groupCount: v, qualifiersPerGroup: v > 1 ? Math.max(1, d.qualifiersPerGroup) : d.qualifiersPerGroup })}
          />
          <Choice
            label="Vòng bảng"
            value={d.legs}
            disabled={started}
            options={[
              { v: 1, label: 'Vòng tròn 1 lượt' },
              { v: 2, label: '2 lượt (đi – về)' },
            ]}
            onChange={(v) => set({ legs: v })}
          />
          <Num
            label="Số đội mỗi bảng vào knock-out"
            value={d.qualifiersPerGroup}
            min={d.groupCount > 1 ? 1 : 0}
            max={64}
            disabled={started}
            onChange={(n) => set({ qualifiersPerGroup: Math.max(0, n) })}
            hint={d.groupCount === 1 ? '0 = không có knock-out, đội đầu bảng vô địch' : undefined}
          />
          <Choice
            label="Xếp cặp knock-out"
            value={d.seeding}
            disabled={started}
            options={[
              { v: 'interleave', label: 'Chéo bảng theo thứ hạng' },
              { v: 'performance', label: 'Theo thành tích chung' },
            ]}
            onChange={(v) => set({ seeding: v })}
          />
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={started} checked={d.thirdPlace} onChange={(e) => set({ thirdPlace: e.target.checked })} />
              Có trận tranh hạng 3
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={d.minigameEnabled} onChange={(e) => set({ minigameEnabled: e.target.checked })} />
              Có mini-game bốc quà
            </label>
          </div>
        </div>
        <div className="border-t border-slate-100 bg-slate-50 p-4 text-sm">
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Xem trước</div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <strong>{state.teams.length}</strong> đội · <strong>{state.teams.length * d.playersPerTeam}</strong> VĐV
            </span>
            {groups.map((g, i) => (
              <span key={g} className="flex items-center gap-1">
                <GroupTag group={g} /> {sizes[i]} đội
              </span>
            ))}
            <span>
              <strong>{groupMatchCount}</strong> trận vòng bảng · <strong>{bracket.length}</strong> trận knock-out
            </span>
          </div>
          {!sameGroups && (
            <p className="mt-1 text-xs text-amber-700">Khi lưu, các đội sẽ được chia lại tự động vào {d.groupCount} bảng (chỉnh tay ở mục Đội &amp; VĐV).</p>
          )}
          {tooMany && <p className="mt-1 text-xs text-red-700">Có bảng chỉ {minSize} đội, ít hơn số suất đi tiếp ({d.qualifiersPerGroup}).</p>}
          {bracket.length > 0 ? (
            <div className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
              {koStages.map((st) => (
                <div key={st}>
                  <div className="text-xs font-bold uppercase text-navy-700">{STAGE_LABEL[st]}</div>
                  <ul className="tabular text-xs text-slate-600">
                    {bracket
                      .filter((b) => b.stage === st)
                      .map((b) => (
                        <li key={b.code}>
                          <span className="font-semibold text-navy-900">{b.code}</span>: {sourceLabel(b.a)} – {sourceLabel(b.b)}
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">Không có vòng knock-out: xếp hạng vòng bảng là kết quả cuối cùng.</p>
          )}
          {state.fixturesGenerated && !state.bracket && (
            <p className="mt-2 text-xs text-slate-500">
              Lịch hiện tại dùng sơ đồ đã chốt ngày 12/12 (giữ nguyên). Sơ đồ ở trên sẽ được dùng khi tạo lịch mới.
            </p>
          )}
        </div>
      </Panel>

      <Panel title="Luật tính điểm (1 ván)">
        <div className="px-4">
          <RulesRow label="Vòng bảng" rules={d.scoring.group} onChange={(r) => set({ scoring: { ...d.scoring, group: r } })} />
          <RulesRow label="Knock-out" rules={d.scoring.knockout} onChange={(r) => set({ scoring: { ...d.scoring, knockout: r } })} />
          <RulesRow label="Chung kết" rules={d.scoring.final} onChange={(r) => set({ scoring: { ...d.scoring, final: r } })} />
        </div>
        <p className="px-4 pb-3 text-xs text-slate-500">Luật mới áp dụng cho các trận chưa có điểm; trận đã/đang đánh giữ luật cũ.</p>
      </Panel>

      <Panel title="Tiêu chí xếp hạng vòng bảng">
        <ol className="divide-y divide-slate-100">
          {d.tiebreakers.map((c, i) => (
            <li key={c} className="flex items-center gap-3 px-4 py-2 text-sm">
              <span className="tabular w-5 font-bold text-slate-400">{i + 1}.</span>
              <div className="flex-1">
                <div className="font-semibold">{TIEBREAK_LABEL[c]}</div>
                <div className="text-xs text-slate-500">{CRITERION_HINT[c]}</div>
              </div>
              <Button size="sm" onClick={() => moveCrit(i, -1)} disabled={i === 0} aria-label="Lên">↑</Button>
              <Button size="sm" onClick={() => moveCrit(i, 1)} disabled={i === d.tiebreakers.length - 1} aria-label="Xuống">↓</Button>
              <Button size="sm" variant="ghost" onClick={() => toggleCrit(c)} disabled={d.tiebreakers.length === 1}>Bỏ</Button>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-2 text-sm">
          {ALL_CRITERIA.filter((c) => !d.tiebreakers.includes(c)).map((c) => (
            <Button key={c} size="sm" onClick={() => toggleCrit(c)}>+ {TIEBREAK_LABEL[c]}</Button>
          ))}
          <span className="text-xs text-slate-500">Hòa sau mọi tiêu chí ⇒ BTC sắp xếp thủ công.</span>
        </div>
      </Panel>
    </div>
  );
}

function InfoPanel() {
  const { state, run } = useStore();
  const s = state.settings;
  const [name, setName] = useState(s.tournamentName);
  const [date, setDate] = useState(s.dateLabel);
  const [subtitle, setSubtitle] = useState(s.subtitle);
  const [orgs, setOrgs] = useState(s.organizations.join(', '));
  const save = () =>
    run(
      (st) =>
        updateSettings(st, {
          tournamentName: name.trim(),
          dateLabel: date,
          subtitle,
          organizations: orgs
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        }),
      'Đã lưu thông tin giải.',
    );
  return (
    <Panel title="Thông tin giải">
      <div className="grid gap-3 p-4 md:grid-cols-2">
        <label className="text-xs font-semibold text-slate-600">
          Tên giải
          <input className="mt-1 block w-full" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Ngày (hiển thị)
          <input className="mt-1 block w-full" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Dòng phụ (đơn vị tổ chức / nhà tài trợ)
          <input className="mt-1 block w-full" value={subtitle} placeholder="vd Transcosmos × Kamioka" onChange={(e) => setSubtitle(e.target.value)} />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Danh sách đơn vị của đội (cách nhau bởi dấu phẩy)
          <input className="mt-1 block w-full" value={orgs} onChange={(e) => setOrgs(e.target.value)} />
        </label>
        <div>
          <Button variant="primary" onClick={save}>Lưu thông tin</Button>
        </div>
      </div>
    </Panel>
  );
}
