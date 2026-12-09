import { useMemo } from 'react';
import type { Match, Team, TournamentState } from '../logic/types';
import { clockLabel } from '../logic/schedule';
import { encodePayload, rankings } from '../logic/tournament';
import { BRACKET, sourceLabel } from '../logic/knockout';
import { absoluteUrl } from './route';
import { useStore } from './store';

export function useTeams(): Map<string, Team> {
  const { state } = useStore();
  return useMemo(() => new Map(state.teams.map((t) => [t.id, t])), [state.teams]);
}

export function useRankings() {
  const { state } = useStore();
  return useMemo(() => rankings(state), [state]);
}

export function timeOf(m: Match, s: TournamentState): string | null {
  return m.start === null ? null : clockLabel(s.settings.startTime, m.start);
}

/** Nhãn chỗ trống cho trận knock-out: "A3", "Thắng P4"... */
export function slotLabels(code: string): [string, string] | null {
  const slot = BRACKET.find((b) => b.code === code);
  return slot ? [sourceLabel(slot.a), sourceLabel(slot.b)] : null;
}

/** Hạt giống của đội trong knock-out (A1, B3...) */
export function seedOf(teamId: string | null, ranks: ReturnType<typeof rankings>): string | undefined {
  if (!teamId) return undefined;
  for (const g of ['A', 'B'] as const) {
    const i = ranks[g].findIndex((r) => r.teamId === teamId);
    if (i >= 0) return `${g}${i + 1}`;
  }
  return undefined;
}

export function refereeHash(m: Match, s: TournamentState): string {
  const team = (id: string | null): [string, string, string] => {
    const t = s.teams.find((x) => x.id === id);
    return t ? [t.name, t.players[0], t.players[1]] : ['Chưa xác định', '', ''];
  };
  const d = encodePayload({
    id: m.id,
    code: m.code,
    stage: m.stage,
    court: m.court,
    time: timeOf(m, s),
    a: team(m.teamA),
    b: team(m.teamB),
    token: m.token,
  });
  return `/trong-tai/${m.id}?t=${m.token}&d=${d}`;
}

export function refereeUrl(m: Match, s: TournamentState): string {
  return absoluteUrl(refereeHash(m, s));
}
