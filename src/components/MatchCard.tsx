import type { Match, Team } from '../logic/types';
import { STAGE_LABEL } from '../logic/knockout';
import { useStore } from '../state/store';
import { slotLabels, timeOf, useRankings, useTeams, seedOf } from '../state/selectors';
import { CourtBadge, MatchStatusBadge, TeamBadge, cx } from './ui';
import type { ReactNode } from 'react';

function Row({
  team,
  placeholder,
  score,
  winner,
  loser,
  leading,
  showScore,
  dark,
  seed,
  big,
}: {
  team: Team | undefined;
  placeholder: string;
  score: number;
  winner: boolean;
  loser: boolean;
  leading: boolean;
  showScore: boolean;
  dark?: boolean;
  seed?: string;
  big?: boolean;
}) {
  return (
    <div
      className={cx(
        'flex items-center gap-3 px-3 py-2',
        winner && (dark ? 'bg-lime-400/10' : 'bg-gold-300/25'),
        leading && !winner && (dark ? 'bg-white/5' : 'bg-electric-500/5'),
      )}
    >
      <span
        className={cx('h-8 w-1 shrink-0', winner ? 'bg-gold-400' : leading ? 'bg-electric-500' : 'bg-transparent')}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <TeamBadge team={team} seed={team ? seed : placeholder} dim={loser} win={winner} dark={dark} size={big ? 'lg' : 'md'} />
      </div>
      {showScore && (
        <span
          className={cx(
            'tabular min-w-[2ch] text-right font-display font-bold leading-none',
            big ? 'text-5xl' : 'text-3xl',
            loser && 'opacity-50',
            dark ? (winner ? 'text-lime-300' : 'text-white') : winner ? 'text-navy-950' : 'text-navy-800',
          )}
        >
          {score}
        </span>
      )}
    </div>
  );
}

export function MatchCard({
  match,
  dark,
  big,
  footer,
  onClick,
}: {
  match: Match;
  dark?: boolean;
  big?: boolean;
  footer?: ReactNode;
  onClick?: () => void;
}) {
  const { state } = useStore();
  const teams = useTeams();
  const ranks = useRankings();
  const slots = slotLabels(match.code, state);
  const showScore = match.status === 'live' || match.status === 'completed' || match.scoreA + match.scoreB > 0;
  const done = match.status === 'completed';
  const time = timeOf(match, state);
  const ko = match.stage !== 'group';
  return (
    <article
      onClick={onClick}
      className={cx(
        'border transition-colors',
        dark ? 'border-navy-700 bg-navy-900 text-white' : 'border-slate-200 bg-white',
        match.status === 'live' && (dark ? 'border-red-500/70' : 'border-red-300'),
        match.code === 'F' && !dark && 'border-gold-400',
        onClick && 'cursor-pointer hover:border-electric-400',
      )}
    >
      <header
        className={cx(
          'flex items-center gap-2 border-b px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider',
          dark ? 'border-navy-700 text-slate-300' : 'border-slate-100 text-slate-500',
        )}
      >
        <span className={cx('font-display text-sm font-bold', dark ? 'text-white' : 'text-navy-900')}>{match.code}</span>
        <span>{match.group ? `Bảng ${match.group}` : STAGE_LABEL[match.stage]}</span>
        <span className="ml-auto flex items-center gap-1.5">
          {time && <span className="tabular">{time}</span>}
          <CourtBadge court={match.court} dark={dark} />
          <MatchStatusBadge status={match.status} dark={dark} />
        </span>
      </header>
      <Row
        team={match.teamA ? teams.get(match.teamA) : undefined}
        placeholder={slots?.[0] ?? 'Chưa xác định'}
        seed={ko ? seedOf(match.teamA, ranks) : undefined}
        score={match.scoreA}
        winner={done && match.winner === 'A'}
        loser={done && match.winner === 'B'}
        leading={match.status === 'live' && match.scoreA > match.scoreB}
        showScore={showScore}
        dark={dark}
        big={big}
      />
      <Row
        team={match.teamB ? teams.get(match.teamB) : undefined}
        placeholder={slots?.[1] ?? 'Chưa xác định'}
        seed={ko ? seedOf(match.teamB, ranks) : undefined}
        score={match.scoreB}
        winner={done && match.winner === 'B'}
        loser={done && match.winner === 'A'}
        leading={match.status === 'live' && match.scoreB > match.scoreA}
        showScore={showScore}
        dark={dark}
        big={big}
      />
      {footer && <div className={cx('border-t px-3 py-2', dark ? 'border-navy-700' : 'border-slate-100')}>{footer}</div>}
    </article>
  );
}
