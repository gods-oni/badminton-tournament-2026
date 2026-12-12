import { StoreProvider, useStore } from './state/store';
import { isManagePath, useRoute } from './state/route';
import { TournamentHeader } from './components/TournamentHeader';
import { cx } from './components/ui';
import { Overview } from './screens/Overview';
import { TeamsScreen } from './screens/Teams';
import { GroupStage } from './screens/GroupStage';
import { KnockoutScreen } from './screens/Knockout';
import { MatchesScreen } from './screens/Matches';
import { MinigameScreen } from './screens/Minigame';
import { ScheduleScreen } from './screens/Schedule';
import { SettingsScreen } from './screens/Settings';
import { FormatScreen } from './screens/Format';
import { hasKnockout } from './logic/tournament';
import { PublicDisplay } from './screens/PublicDisplay';
import { RefereeScreen, RefereeSelect } from './screens/Referee';
import { ImportResultScreen } from './screens/ImportResult';
import { LoginGate, SyncBadge } from './components/Account';

const NAV = [
  { key: '', label: 'Tổng quan' },
  { key: 'the-thuc', label: 'Thể thức' },
  { key: 'doi', label: 'Đội & VĐV' },
  { key: 'vong-bang', label: 'Vòng bảng' },
  { key: 'knockout', label: 'Knock-out' },
  { key: 'tran-dau', label: 'Quản lý trận' },
  { key: 'mini-game', label: 'Mini-game' },
  { key: 'lich', label: 'Lịch thi đấu' },
  { key: 'cai-dat', label: 'Cài đặt' },
];

function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cx(
            'pointer-events-auto max-w-md border-l-4 px-4 py-2.5 text-sm font-medium shadow-lg',
            t.kind === 'ok' ? 'border-lime-400 bg-navy-900 text-white' : 'border-red-500 bg-white text-red-800',
          )}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

function Shell() {
  const route = useRoute();
  const { role, loaded, state } = useStore();
  const nav = NAV.filter(
    (n) => (n.key !== 'mini-game' || state.settings.format.minigameEnabled) && (n.key !== 'knockout' || hasKnockout(state)),
  );
  const [section, id] = route.path;

  if (section === 'trong-tai' && id) return <RefereeScreen matchId={id} query={route.query} />;
  // Trang gốc (và mọi đường dẫn khác /manage): màn hình công khai
  if (!isManagePath()) return <PublicDisplay />;
  if (section === 'tv') return <PublicDisplay />;

  let screen;
  if (role === 'viewer') screen = <LoginGate />;
  else if (!loaded) screen = <div className="py-20 text-center text-slate-500">Đang tải dữ liệu…</div>;
  else switch (section ?? '') {
    case 'the-thuc':
      screen = <FormatScreen />;
      break;
    case 'doi':
      screen = <TeamsScreen />;
      break;
    case 'vong-bang':
      screen = <GroupStage />;
      break;
    case 'knockout':
      screen = <KnockoutScreen />;
      break;
    case 'tran-dau':
      screen = <MatchesScreen />;
      break;
    case 'mini-game':
      screen = <MinigameScreen />;
      break;
    case 'lich':
      screen = <ScheduleScreen />;
      break;
    case 'cai-dat':
      screen = <SettingsScreen />;
      break;
    case 'trong-tai':
      screen = <RefereeSelect />;
      break;
    case 'nhap-ket-qua':
      screen = <ImportResultScreen code={route.query.get('c') ?? ''} />;
      break;
    default:
      screen = <Overview />;
  }
  const active = section ?? '';
  return (
    <div className="min-h-screen">
      <TournamentHeader />
      <nav className="sticky top-0 z-40 border-b border-navy-800 bg-navy-950">
        <div className="mx-auto flex max-w-[1400px] overflow-x-auto px-2">
          {nav.map((n) => (
            <a
              key={n.key}
              href={`#/${n.key}`}
              className={cx(
                'whitespace-nowrap border-b-[3px] px-3 py-3 text-[13px] font-semibold uppercase tracking-wide transition-colors',
                active === n.key
                  ? 'border-lime-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-white',
              )}
            >
              {n.label}
            </a>
          ))}
          <a
            href="/"
            target="_blank"
            rel="noopener"
            className="whitespace-nowrap border-b-[3px] border-transparent px-3 py-3 text-[13px] font-semibold uppercase tracking-wide text-slate-400 transition-colors hover:text-white"
          >
            Màn hình công khai ↗
          </a>
          <span className="ml-auto flex items-center pl-3">
            <SyncBadge />
          </span>
        </div>
      </nav>
      <main className="mx-auto max-w-[1400px] px-3 py-6 sm:px-5">{screen}</main>
      <footer className="mx-auto max-w-[1400px] px-5 pb-10 text-xs text-slate-500">
        Công cụ nội bộ cho giải đấu ngày 12/12/2026.
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
      <Toasts />
    </StoreProvider>
  );
}
