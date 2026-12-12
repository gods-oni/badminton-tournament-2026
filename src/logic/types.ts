/** Mã bảng: 'A', 'B', 'C'… */
export type GroupId = string;
export type Side = 'A' | 'B';
export type Stage = 'group' | 'playin' | 'r64' | 'r32' | 'r16' | 'qf' | 'sf' | 'final' | 'third';
export type MatchStatus = 'scheduled' | 'ready' | 'live' | 'completed' | 'cancelled' | 'suspended';

export interface Team {
  id: string;
  name: string;
  /** 1 (đánh đơn) hoặc 2 (đánh đôi) VĐV */
  players: string[];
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
  /** Luật tính điểm của trận (theo cấu hình thể thức). Thiếu ⇒ luật mặc định theo vòng. */
  rules?: ScoreRules;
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
  /** Dòng phụ dưới tên giải, vd "Transcosmos × Kamioka" */
  subtitle: string;
  /** Danh sách đơn vị để chọn cho từng đội */
  organizations: string[];
  format: FormatConfig;
}

export type Source =
  | { kind: 'seed'; group: GroupId; rank: number }
  /** Hạt giống thứ `index` (1-based) theo thành tích chung của các đội đi tiếp */
  | { kind: 'overall'; index: number }
  | { kind: 'winner'; code: string }
  | { kind: 'loser'; code: string };

export interface BracketSlot {
  code: string;
  stage: Exclude<Stage, 'group'>;
  a: Source;
  b: Source;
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
  /** Sơ đồ knock-out sinh ra khi tạo lịch. Thiếu ⇒ sơ đồ cố định của giải 12/12/2026. */
  bracket?: BracketSlot[];
}

export interface ScoreRules {
  /** Điểm cần đạt để thắng ván */
  target: number;
  /** Điểm tối đa (khi bật cách 2 điểm) */
  cap: number;
  /** Phải hơn 2 điểm mới thắng (deuce) */
  winBy2?: boolean;
}

export type TiebreakCriterion = 'wins' | 'h2h' | 'diff' | 'pointsFor' | 'pointsAgainst';
export type SeedingMethod = 'interleave' | 'performance';

/** Thể thức giải – mọi thông số trước đây cố định */
export interface FormatConfig {
  groupCount: number;
  playersPerTeam: 1 | 2;
  /** Số lượt vòng tròn: 1 hoặc 2 (lượt đi – lượt về) */
  legs: 1 | 2;
  /** Số đội mỗi bảng vào vòng knock-out (0 = không có knock-out) */
  qualifiersPerGroup: number;
  /** Cách xếp hạt giống knock-out */
  seeding: SeedingMethod;
  thirdPlace: boolean;
  tiebreakers: TiebreakCriterion[];
  scoring: { group: ScoreRules; knockout: ScoreRules; final: ScoreRules };
  minigameEnabled: boolean;
}
