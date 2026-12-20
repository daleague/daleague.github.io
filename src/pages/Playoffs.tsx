import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useOutletContext } from "react-router-dom";
import { Flame, Trophy } from "lucide-react";
import type { LeagueBundle } from "@/hooks/useLeagueData";
import type { MatchupStatus, Team } from "@/types/league";
import { TeamBadge } from "@/components/TeamBadge";
import { teamById } from "@/lib/teams";
import {
  DEFAULT_PLAYOFF_START_WEEK,
  PLAYOFF_ROUNDS,
  SCENARIO_LABELS,
  TOILET_SEEDS,
  bracketGames,
  buildBracket,
  buildLinks,
  buildToiletBowl,
  byeNodeId,
  championshipPool,
  consolationPool,
  createTeamWeekStats,
  playoffStartWeekFrom,
  seedMap,
  sortedStandings,
  type BracketGame,
  type BracketRound,
  type BracketLink,
  type Bye,
  type GameSide,
  type Outcome,
  type SeedTone,
  type ToiletBowl,
  type ToiletRound,
} from "@/lib/playoffs";

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

const STATUS_STYLE: Record<MatchupStatus, { label: string; className: string }> = {
  final: { label: "Final", className: "bg-card-raised text-muted" },
  live: { label: "Live", className: "bg-live/15 text-live" },
  upcoming: { label: "Upcoming", className: "bg-gold/10 text-gold" },
};

function StatusPill({ status }: { status: MatchupStatus }) {
  const style = STATUS_STYLE[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-display text-[10px] font-semibold uppercase tracking-wider ${style.className}`}>
      {status === "live" && <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-live" />}
      {style.label}
    </span>
  );
}

const OUTCOME_STYLE: Record<Outcome, { label: string; className: string }> = {
  safe: { label: "Safe", className: "bg-win/15 text-win ring-win/30" },
  advances: { label: "Advances", className: "bg-ice/10 text-ice ring-ice/30" },
  last: { label: "Last place", className: "bg-live/15 text-live ring-live/30" },
};

function OutcomeChip({ kind, projected }: { kind: Outcome; projected: boolean }) {
  const style = OUTCOME_STYLE[kind];
  return (
    <span className={`rounded px-1.5 py-0.5 font-display text-[9px] font-semibold uppercase tracking-wider ring-1 ${style.className} ${projected ? "opacity-70" : ""}`}>
      {projected ? `Proj. ${style.label}` : style.label}
    </span>
  );
}

function TeamRow({ side, team, game }: { side: GameSide; team?: Team; game: BracketGame }) {
  const known = side.teamId !== null;
  const isWinner = known && game.status === "final" && game.winnerTeamId === side.teamId;
  const isLoser = known && game.status === "final" && game.winnerTeamId !== null && game.winnerTeamId !== side.teamId;
  const isProjected = known && game.projectedWinnerTeamId === side.teamId;
  const hasScore = side.score !== undefined && (game.status !== "upcoming" || side.score > 0);
  const winPct = side.winProbability !== undefined ? Math.round(side.winProbability <= 1 ? side.winProbability * 100 : side.winProbability) : undefined;

  return (
    <div
      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 ${
        isWinner ? "bg-win/10" : isProjected ? "bg-gold/10 ring-1 ring-gold/30" : ""
      } ${isLoser ? "opacity-55" : ""}`}
    >
      <span className="w-5 shrink-0 text-center font-mono text-[10px] text-faint">{side.seed ?? ""}</span>
      {known ? (
        <TeamBadge team={team} size="sm" />
      ) : (
        <div className="h-8 w-8 shrink-0 rounded-full border border-dashed border-hairline" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        <p className={`truncate font-display text-sm ${known ? (isWinner || isProjected ? "font-semibold text-ink" : "text-ink/90") : "italic text-muted"}`}>
          {known ? team?.name ?? "Unknown team" : side.label ?? "TBD"}
        </p>
        {(side.projectedAdvance || side.outcome) && (
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            {side.projectedAdvance && <span className="font-mono text-[9px] uppercase tracking-wider text-gold">Projected to advance</span>}
            {side.outcome && <OutcomeChip kind={side.outcome.kind} projected={side.outcome.projected} />}
          </div>
        )}
      </div>
      <div className="shrink-0 text-right">
        <p className={`score-num text-2xl ${isWinner || isProjected ? "text-ink" : "text-muted"}`}>{hasScore ? side.score!.toFixed(1) : "—"}</p>
        {game.status !== "final" && side.projection !== undefined && (
          <p className="mt-0.5 font-mono text-[9px] text-faint">
            {side.projectionLabel ?? "proj"} {side.projection.toFixed(1)}
            {winPct !== undefined && ` · ${winPct}%`}
          </p>
        )}
      </div>
      {isProjected && <Flame className="h-4 w-4 shrink-0 text-gold" aria-label="Projected winner" />}
    </div>
  );
}

function GameCard({ game, teams }: { game: BracketGame; teams: Team[] }) {
  return (
    <div data-node={game.id} className={`relative rounded-xl border border-hairline bg-card p-2.5 shadow-card ${game.isProjectedMatchup ? "border-dashed" : ""}`}>
      <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
        <span className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.12em] text-faint">{game.label}</span>
        {game.isProjectedMatchup ? (
          <span className="shrink-0 rounded-full border border-dashed border-hairline px-2 py-0.5 font-display text-[10px] font-semibold uppercase tracking-wider text-muted">Projected</span>
        ) : (
          <StatusPill status={game.status} />
        )}
      </div>
      <div className="space-y-0.5">
        <TeamRow side={game.top} team={teamById(teams, game.top.teamId ?? undefined)} game={game} />
        <div className="mx-2 border-t border-hairline/60" />
        <TeamRow side={game.bottom} team={teamById(teams, game.bottom.teamId ?? undefined)} game={game} />
      </div>
      {game.stakes && <p className="mt-1.5 px-1 text-[10px] leading-snug text-muted">{game.stakes}</p>}
    </div>
  );
}

function ByeCard({ bye, week, teams }: { bye: Bye; week: number; teams: Team[] }) {
  const team = teamById(teams, bye.teamId ?? undefined);
  return (
    <div data-node={byeNodeId(week, bye)} className="relative flex items-center gap-2.5 rounded-xl border border-gold/25 bg-gold/5 px-3 py-2">
      {bye.seed !== undefined && <span className="w-5 shrink-0 text-center font-mono text-[10px] text-gold/80">{bye.seed}</span>}
      <TeamBadge team={team} size="sm" />
      <div className="min-w-0">
        <p className="truncate font-display text-sm font-semibold text-ink">{team?.name ?? bye.label}</p>
        <p className="font-mono text-[9px] uppercase tracking-wider text-gold">{bye.note}</p>
      </div>
    </div>
  );
}

function PlaceholderCard({ title, lines, note }: { title: string; lines: string[]; note?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-hairline bg-card/40 p-2.5">
      <p className="mb-1.5 px-1 font-mono text-[10px] uppercase tracking-[0.12em] text-faint">{title}</p>
      <div className="space-y-1">
        {lines.map((line) => (
          <div key={line} className="rounded-lg bg-card/70 px-3 py-2 text-sm italic text-muted">{line}</div>
        ))}
      </div>
      {note && <p className="mt-1.5 px-1 text-[10px] leading-snug text-muted">{note}</p>}
    </div>
  );
}

function RoundColumn({ week, title, status, note, children }: { week: number; title: string; status?: MatchupStatus; note?: string; children: ReactNode }) {
  return (
    <div className="flex w-[280px] shrink-0 snap-start flex-col gap-3 sm:w-[300px]">
      <div className="flex items-center justify-between gap-2 border-b border-hairline pb-2">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">Week {week}</p>
          <h3 className="truncate font-display text-base font-semibold text-ink">{title}</h3>
        </div>
        {status && <StatusPill status={status} />}
      </div>
      {note && <p className="-mt-1 text-[11px] leading-snug text-muted">{note}</p>}
      <div className="flex flex-1 flex-col justify-around gap-3">{children}</div>
    </div>
  );
}

/**
 * Scrollable bracket with elbow connectors. Connectors are measured from the
 * rendered cards (data-node) so they always meet the games they feed:
 *   source ──┐
 *            ├── target
 *   source ──┘
 */
function Board({ links = [], children }: { links?: BracketLink[]; children: ReactNode }) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<{ d: string; projected: boolean }[]>([]);

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const measure = () => {
      const base = el.getBoundingClientRect();
      const find = (id: string) => {
        const node = Array.from(el.querySelectorAll<HTMLElement>("[data-node]")).find((candidate) => candidate.dataset.node === id);
        if (!node) return null;
        const rect = node.getBoundingClientRect();
        return { left: rect.left - base.left, right: rect.right - base.left, centerY: rect.top - base.top + rect.height / 2 };
      };
      const next: { d: string; projected: boolean }[] = [];
      for (const link of links) {
        const from = find(link.from);
        const to = find(link.to);
        if (!from || !to) continue;
        const midX = from.right + (to.left - from.right) / 2;
        next.push({ d: `M${from.right} ${from.centerY}H${midX}V${to.centerY}H${to.left}`, projected: link.projected });
      }
      setPaths(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [links]);

  return (
    <div className="-mx-1 snap-x overflow-x-auto px-1 pb-3">
      <div ref={innerRef} className="relative flex w-max gap-10">
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          {paths.map((path, index) => (
            <path key={index} d={path.d} fill="none" stroke="#3B4672" strokeWidth={1.5} strokeLinejoin="round" strokeDasharray={path.projected ? "4 4" : undefined} />
          ))}
        </svg>
        {children}
      </div>
    </div>
  );
}

function SectionShell({ id, emoji, title, subtitle, badge, children }: { id: string; emoji: string; title: string; subtitle: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-4 rounded-2xl border border-hairline bg-card/30 p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-card-raised text-xl" aria-hidden="true">{emoji}</span>
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
            <p className="text-xs text-muted">{subtitle}</p>
          </div>
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-hairline bg-card/30 px-4 py-6 text-center text-sm text-muted">{children}</div>;
}

/* ------------------------------------------------------------------ */
/* Championship + consolation                                          */
/* ------------------------------------------------------------------ */

function BracketBoard({ rounds, teams }: { rounds: BracketRound[]; teams: Team[] }) {
  const links = useMemo(() => buildLinks(rounds), [rounds]);
  return (
    <Board links={links}>
      {rounds.map((round) => (
        <RoundColumn key={round.week} week={round.week} title={round.name} status={round.games.length ? round.status : undefined}>
          {round.byes.map((bye) => <ByeCard key={`${bye.teamId}-${bye.seed}`} bye={bye} week={round.week} teams={teams} />)}
          {round.games.map((game) => <GameCard key={game.id} game={game} teams={teams} />)}
        </RoundColumn>
      ))}
    </Board>
  );
}

function ChampionBadge({ rounds, teams }: { rounds: BracketRound[]; teams: Team[] }) {
  const game = rounds[rounds.length - 1]?.games[0];
  if (!game || game.status !== "final" || !game.winnerTeamId) return null;
  const team = teamById(teams, game.winnerTeamId);
  return (
    <div className="flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 py-1 pl-2 pr-3">
      <Trophy className="h-4 w-4 text-gold" />
      <span className="font-display text-sm font-semibold text-gold">{team?.name ?? "Winner"}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Toilet Bowl                                                         */
/* ------------------------------------------------------------------ */

const TONE_STYLE: Record<SeedTone, string> = {
  safe: "text-win",
  risk: "text-gold",
  last: "text-live",
  neutral: "text-muted",
};

const SCENARIO_COPY: Record<keyof typeof SCENARIO_LABELS, string> = {
  scenario1: "9th and 10th seeds won, so they're safe. 11th and 12th play for last place.",
  scenario23: "Week 2 resets the count: any win is safe. The two Week 2 losers meet in Week 3.",
  scenario4: "12th and 10th seeds won. 12th gets a Week 2 bye; the 9th/11th loser faces them in Week 3.",
};

function ToiletRoundColumn({ round, index, bowl, teams, ordinal }: { round: ToiletRound; index: number; bowl: ToiletBowl; teams: Team[]; ordinal: (seed: number) => string }) {
  const status: MatchupStatus | undefined = round.games.length
    ? round.games.every((game) => game.status === "final") ? "final" : round.games.some((game) => game.status !== "upcoming") ? "live" : "upcoming"
    : undefined;

  let body: ReactNode;
  if (round.games.length || round.byes.length) {
    body = (
      <>
        {round.byes.map((bye) => <ByeCard key={bye.label} bye={bye} week={round.week} teams={teams} />)}
        {round.games.map((game) => <GameCard key={game.id} game={game} teams={teams} />)}
      </>
    );
  } else if (bowl.scenario === "scenario1" && index === 2) {
    body = <PlaceholderCard title="No Week 3 game" lines={["Scenario 1 ends in Week 2"]} />;
  } else if (index === 1) {
    body = (
      <>
        <PlaceholderCard title="If 9th & 10th win" lines={[`${ordinal(11)} vs ${ordinal(12)}`]} note="Loser finishes last. No Week 3." />
        <PlaceholderCard title="If 12th & 10th win" lines={[`${ordinal(9)} vs ${ordinal(11)}`, `${ordinal(12)} gets a bye`]} note="Winner is safe. Loser plays 12th in Week 3." />
        <PlaceholderCard title="Any other result" lines={[`${ordinal(9)} vs ${ordinal(11)}`, `${ordinal(10)} vs ${ordinal(12)}`]} note="Winners are safe. Both losers advance to Week 3." />
      </>
    );
  } else {
    body = <PlaceholderCard title="Last-place game" lines={["Loser of Week 2", "Loser of Week 2"]} note="Loser of this game finishes in last place." />;
  }

  return (
    <RoundColumn week={round.week} title={round.title} status={status} note={round.note}>
      {body}
    </RoundColumn>
  );
}

function ToiletBowlSection({ bowl, teams, seedIds }: { bowl: ToiletBowl | null; teams: Team[]; seedIds: Map<number, string> }) {
  const ordinal = (seed: number) => {
    const team = teamById(teams, seedIds.get(seed));
    return team ? `#${seed} ${team.name}` : `#${seed} seed`;
  };
  const toiletLinks = useMemo(() => (bowl ? buildLinks(bowl.rounds) : []), [bowl]);
  return (
    <SectionShell
      id="toilet-bowl"
      emoji="🚽"
      title="Toilet Bowl"
      subtitle="Seeds 9–12 · three weeks to avoid last place"
      badge={bowl?.scenario ? (
        <span className="rounded-full border border-gold/30 bg-gold/10 px-3 py-1 font-display text-xs font-semibold tracking-wide text-gold">
          {bowl.scenarioConfirmed ? "Confirmed" : "Projected"} · {SCENARIO_LABELS[bowl.scenario]}
        </span>
      ) : undefined}
    >
      {!bowl ? (
        <EmptyState>The Toilet Bowl needs a full 12-team standings table (seeds 9–12).</EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TOILET_SEEDS.map((seed) => {
              const team = teamById(teams, seedIds.get(seed));
              const status = bowl.seedStatus.get(seed);
              return (
                <div key={seed} className="flex items-center gap-2.5 rounded-xl border border-hairline bg-card p-2.5">
                  <TeamBadge team={team} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm text-ink"><span className="mr-1 font-mono text-[10px] text-faint">#{seed}</span>{team?.name ?? "Unknown"}</p>
                    <p className={`truncate font-display text-[10px] font-semibold uppercase tracking-wider ${TONE_STYLE[status?.tone ?? "neutral"]}`}>{status?.label ?? "—"}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {bowl.scenario && <p className="text-xs text-muted">{SCENARIO_COPY[bowl.scenario]}</p>}

          <Board links={toiletLinks}>
            {bowl.rounds.map((round, index) => (
              <ToiletRoundColumn key={round.week} round={round} index={index} bowl={bowl} teams={teams} ordinal={ordinal} />
            ))}
          </Board>

          <details className="rounded-xl border border-hairline bg-card/40 px-4 py-3 text-xs leading-relaxed text-muted">
            <summary className="cursor-pointer select-none font-display text-sm text-ink">How the Toilet Bowl works</summary>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>Week 1: 9th vs 12th and 10th vs 11th. 9th and 10th need one win to be safe; 11th and 12th need two.</li>
              <li><span className="text-ink">Scenario 1</span> (9th and 10th win): 11th vs 12th in Week 2, loser is last. Done.</li>
              <li><span className="text-ink">Scenarios 2/3</span>: Week 2 is 9th vs 11th and 10th vs 12th. Winners are safe. The two losers meet in Week 3 and the loser is last.</li>
              <li><span className="text-ink">Scenario 4</span> (12th and 10th win): 12th gets a Week 2 bye. 9th vs 11th, winner is safe, loser plays 12th in Week 3 for last place.</li>
            </ul>
          </details>
        </>
      )}
    </SectionShell>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

const NAV = [
  { id: "championship", label: "Championship", emoji: "🏆" },
  { id: "consolation", label: "Consolation", emoji: "🥉" },
  { id: "toilet-bowl", label: "Toilet Bowl", emoji: "🚽" },
];

export function Playoffs() {
  const { league, teams, standings, matchups, rosters, rosterHistory } = useOutletContext<LeagueBundle>();

  const model = useMemo(() => {
    const seeds = seedMap(standings);
    const ordered = sortedStandings(standings);
    const startWeek = playoffStartWeekFrom(matchups) ?? DEFAULT_PLAYOFF_START_WEEK;
    const toiletSet = new Set<number>(TOILET_SEEDS);

    const champGames = bracketGames(matchups, "championship", seeds, toiletSet);
    const consGames = bracketGames(matchups, "consolation", seeds, toiletSet);
    const startWeekTeamIds = new Set(
      matchups
        .filter((matchup) => matchup.week === startWeek && (matchup.isPlayoffs || Boolean(matchup.playoffRound)))
        .flatMap((matchup) => [matchup.home.teamId, matchup.away.teamId]),
    );

    const champPool = championshipPool({ games: champGames, allStartWeekTeamIds: startWeekTeamIds, standings, startWeek, numPlayoffTeams: league.playoffTeams });
    const championship = buildBracket({ pool: champPool, games: champGames, startWeek, rounds: PLAYOFF_ROUNDS, finalName: "Championship", prefix: "champ", seeds });

    const consPool = consolationPool({ games: consGames, standings, startWeek, championshipSize: champPool.length });
    const consWeeks = consGames.length ? Math.max(...consGames.map((game) => game.week)) - startWeek + 1 : 1;
    const consRounds = Math.min(PLAYOFF_ROUNDS, Math.max(consWeeks, Math.ceil(Math.log2(Math.max(consPool.length, 2)))));
    const consolation = buildBracket({ pool: consPool, games: consGames, startWeek, rounds: consRounds, finalName: "Consolation final", prefix: "cons", seeds });

    const seedIds = new Map(ordered.filter((standing) => toiletSet.has(standing.rank)).map((standing) => [standing.rank, standing.teamId] as [number, string]));
    const stats = createTeamWeekStats({ league, matchups, rosters, rosterHistory });
    const toilet = seedIds.size === TOILET_SEEDS.length ? buildToiletBowl({ seedIds, startWeek, stats }) : null;

    return { startWeek, championship, consolation, toilet, seedIds };
  }, [league, standings, matchups, rosters, rosterHistory]);

  const finalWeek = model.startWeek + PLAYOFF_ROUNDS - 1;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="font-display text-xs font-semibold tracking-[0.3em] text-faint">{league.season} SEASON</p>
        <h1 className="font-display text-4xl font-semibold text-ink">Playoffs</h1>
        <p className="text-sm text-muted">
          Weeks {model.startWeek}–{finalWeek}. Three independent brackets: the title, the middle, and the Toilet Bowl.
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-faint">
          <span className="inline-flex items-center gap-1"><Flame className="h-3.5 w-3.5 text-gold" /> Projected winner</span>
          <span className="inline-flex items-center gap-1"><span className="h-3 w-5 rounded border border-dashed border-hairline" /> Matchup inferred from projections</span>
          <span>Toilet Bowl estimates use Yahoo projections, falling back to player averages.</span>
        </div>
      </header>

      <nav aria-label="Playoff brackets" className="sticky top-2 z-10 flex gap-2 overflow-x-auto rounded-full border border-hairline bg-surface/90 p-1.5 backdrop-blur">
        {NAV.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            onClick={(event) => {
              // HashRouter owns location.hash, so scroll manually instead of following the anchor.
              event.preventDefault();
              document.getElementById(item.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className="shrink-0 rounded-full px-3.5 py-1.5 font-display text-sm text-muted transition-colors hover:bg-card-raised hover:text-ink"
          >
            <span aria-hidden="true" className="mr-1.5">{item.emoji}</span>{item.label}
          </a>
        ))}
      </nav>

      <div className="space-y-6">
        <SectionShell
          id="championship"
          emoji="🏆"
          title="Championship Bracket"
          subtitle={`Round 1 → Semifinals (Week ${model.startWeek + 1}) → Championship (Week ${finalWeek})`}
          badge={<ChampionBadge rounds={model.championship} teams={teams} />}
        >
          {model.championship.length ? <BracketBoard rounds={model.championship} teams={teams} /> : <EmptyState>Playoff matchups will appear once the field is set.</EmptyState>}
        </SectionShell>

        <SectionShell
          id="consolation"
          emoji="🥉"
          title="Consolation Bracket"
          subtitle="The middle of the standings, just outside the title chase"
          badge={<ChampionBadge rounds={model.consolation} teams={teams} />}
        >
          {model.consolation.length ? <BracketBoard rounds={model.consolation} teams={teams} /> : <EmptyState>No consolation matchups are scheduled yet.</EmptyState>}
        </SectionShell>

        <ToiletBowlSection bowl={model.toilet} teams={teams} seedIds={model.seedIds} />
      </div>
    </div>
  );
}
