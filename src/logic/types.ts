export type GroupId = 'A' | 'B';
export type Side = 'A' | 'B';
export type Stage = 'group' | 'playin' | 'qf' | 'sf' | 'final';
export type MatchStatus = 'scheduled' | 'ready' | 'live' | 'completed' | 'cancelled' | 'suspended';

export interface Team {
  id: string;
  name: string;
  players: [string, string];
  group: GroupId;
  org: string;
}

export interface Match {
  id: string;
  /** Mã hiển thị: A01, B07, P1, QF2, SF1, F */
  code: string;
  stage: Stage;
  group: GroupId | null;
  round: number;
  /** Thứ tự ưu tiên khi xếp lịch */
  order: number;
  teamA: string | null;
  teamB: string | null;
  scoreA: number;
  scoreB: number;
  /** Lịch sử từng điểm, phục vụ hoàn tác */
  history: Side[];
  status: MatchStatus;
  court: number | null;
  /** Phút kể từ giờ bắt đầu giải */
  start: number | null;
  /** Mã truy cập riêng của trận cho trọng tài */
  token: string;
  winner: Side | null;
}

export type PrizeTier = 'small' | 'medium' | 'special' | 'lucky';

export interface Prize {
  id: string;
  name: string;
  tier: PrizeTier;
  quantity: number;
}

export interface MinigameEntry {
  /** khóa VĐV: `${teamId}:${0|1}` */
  athleteKey: string;
  participated: boolean;
  hit: boolean | null;
  prizeIds: string[];
}

export interface CourtWindow {
  /** phút kể từ giờ bắt đầu */
  from: number;
  to: number;
  courts: number;
}

export interface BreakBlock {
  id: string;
  label: string;
  start: number;
  duration: number;
  /** Sân được dành cho mini-game trong khoảng nghỉ */
  court: number;
}

export interface Settings {
  tournamentName: string;
  dateLabel: string;
  startTime: string; // "HH:MM"
  groupMatchMinutes: number;
  koMatchMinutes: number;
  transitionMinutes: number;
  minRestMinutes: number;
  courtWindows: CourtWindow[];
  breaks: BreakBlock[];
  allowMultiplePrizes: boolean;
}

export interface TournamentState {
  version: 1;
  teams: Team[];
  matches: Match[];
  prizes: Prize[];
  minigame: MinigameEntry[];
  settings: Settings;
  /** Thứ tự xếp hạng thủ công cho các đội hòa không tách được */
  manualOrder: Record<GroupId, string[]>;
  fixturesGenerated: boolean;
  /** Thời điểm (ms) của bản ghi điểm từ điện thoại trọng tài đã được áp dụng, theo trận */
  remoteApplied?: Record<string, number>;
}

export interface ScoreRules {
  target: number;
  cap: number;
}
