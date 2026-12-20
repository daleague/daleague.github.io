import { useMemo } from "react";
import { useOutletContext } from "react-router-dom";
import type { LeagueBundle } from "@/hooks/useLeagueData";
import type { Matchup, MatchupStatus, PlayerScore, Team } from "@/types/league";
import { TeamBadge } from "@/components/TeamBadge";
import { teamById } from "@/lib/teams";

type BracketKind = "championship" | "consolation" | "toilet";

const BRACKETS: { id: Exclude<BracketKind, "toilet">; title: string; subtitle: string }[] = [
  { id: "championship", title: "Championship", subtitle: "The title race" },
  { id: "consolation", title: "Consolation Bracket", subtitle: "The middle of the pack" },
];

type BracketGame = {
  id: string;
  week: number;
  label: string;
  status: MatchupStatus;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number;
  awayScore: number;
  homeProjection?: number;
  awayProjection?: number;
  homeWinProbability?: number;
  awayWinProbability?: number;
  winnerTeamId: string | null;
};

type TeamWeekStats = {
  score: number;
  projection?: number;
  status: MatchupStatus;
};

function classifyRound(round: string | null | undefined, isPlayoffs?: boolean): Exclude<BracketKind, "toilet"> | null {
  const value = (round ?? "").toLowerCase();
  if (value.includes("consolation") || value.includes("loser") || value.includes("placement")) return "consolation";
  if (value.includes("champ") || value.includes("winner") || value.includes("semi") || value.includes("final") || value === "playoffs") return "championship";
  return isPlayoffs ? "championship" : null;
}

function fromYahoo(matchup: Matchup): BracketGame {
  return {
    id: matchup.matchupId,
    week: matchup.week,
    label: matchup.playoffRound || `Week ${matchup.week}`,
    status: matchup.status,
    homeTeamId: matchup.home.teamId,
    awayTeamId: matchup.away.teamId,
    homeScore: matchup.home.score,
    awayScore: matchup.away.score,
    homeProjection: matchup.home.projectedScore,
    awayProjection: matchup.away.projectedScore,
    homeWinProbability: matchup.home.winProbability,
    awayWinProbability: matchup.away.winProbability,
    winnerTeamId: matchup.winnerTeamId,
  };
}

function projectedWinner(game: BracketGame): string | null {
  if (game.status === "final") return game.winnerTeamId;
  if (game.homeWinProbability !== undefined && game.awayWinProbability !== undefined && game.homeWinProbability !== game.awayWinProbability) {
    return game.homeWinProbability > game.awayWinProbability ? game.homeTeamId : game.awayTeamId;
  }
  if (game.homeProjection !== undefined && game.awayProjection !== undefined && game.homeProjection !== game.awayProjection) {
    return game.homeProjection > game.awayProjection ? game.homeTeamId : game.awayTeamId;
  }
  return null;
}

function MatchupTile({ game, teams }: { game: BracketGame; teams: Team[] }) {
  const predicted = projectedWinner(game);
  const final = game.status === "final";
  const home = teamById(teams, game.homeTeamId);
  const away = teamById(teams, game.awayTeamId);

  return (
    <div className="rounded-xl border border-hairline bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">{game.label}</span>
        <span className={`rounded-full px-2 py-1 font-display text-[10px] font-semibold tracking-wider ${final ? "bg-card-raised text-muted" : game.status === "live" ? "bg-live/15 text-live" : "bg-gold/10 text-gold"}`}>
          {final ? "FINAL" : game.status === "live" ? "LIVE" : "UPCOMING"}
        </span>
      </div>
      <div className="space-y-3">
        <BracketTeam team={away} score={game.awayScore} projection={game.awayProjection} isProjected={predicted === game.awayTeamId && !final} isWinner={final && game.winnerTeamId === game.awayTeamId} />
        <div className="border-t border-hairline/70" />
        <BracketTeam team={home} score={game.homeScore} projection={game.homeProjection} isProjected={predicted === game.homeTeamId && !final} isWinner={final && game.winnerTeamId === game.homeTeamId} />
      </div>
      {predicted && !final && (
        <p className="mt-3 text-right font-display text-[10px] font-semibold tracking-wider text-orange-400">🔥 PROJECTED WINNER</p>
      )}
    </div>
  );
}

function BracketTeam({ team, score, projection, isProjected, isWinner }: {
  team: Team | undefined;
  score: number;
  projection?: number;
  isProjected: boolean;
  isWinner: boolean;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 rounded-lg px-2 py-2 ${isProjected ? "bg-orange-500/10 ring-1 ring-orange-400/50" : isWinner ? "bg-win/10" : ""}`}>
      <div className="flex min-w-0 items-center gap-2">
        <TeamBadge team={team} size="sm" />
        <span className={`truncate font-display text-sm ${isProjected ? "font-semibold text-orange-300" : isWinner ? "font-semibold text-ink" : "text-muted"}`}>
          {team?.name ?? "TBD"}
        </span>
        {isProjected && <span aria-label="Projected winner" title="Projected winner">🔥</span>}
      </div>
      <div className="text-right">
        <p className={`score-num text-2xl ${isProjected || isWinner ? "text-ink" : "text-muted"}`}>{score.toFixed(1)}</p>
        {projection !== undefined && <p className="font-mono text-[10px] text-faint">proj {projection.toFixed(1)}</p>}
      </div>
    </div>
  );
}

function starters(players: PlayerScore[] | undefined): PlayerScore[] {
  return (players ?? []).filter((player) => player.isStarter);
}

function statusForRoster(week: number, currentWeek: number, players: PlayerScore[]): MatchupStatus {
  if (week < currentWeek) return "final";
  if (week > currentWeek) return "upcoming";
  if (players.length > 0 && players.every((player) => player.gameStatus === "final" || player.gameStatus === "bye")) return "final";
  if (players.some((player) => player.gameStatus === "in_progress" || player.gameStatus === "final" || player.points > 0)) return "live";
  return "upcoming";
}

export function Playoffs() {
  const { league, teams, standings, matchups, rosters, rosterHistory } = useOutletContext<LeagueBundle>();
  const currentMatchups = useMemo(
    () => matchups.filter((matchup) => matchup.week === league.currentWeek),
    [matchups, league.currentWeek],
  );

  const grouped = useMemo(() => {
    const result: Record<Exclude<BracketKind, "toilet">, BracketGame[]> = { championship: [], consolation: [] };
    for (const matchup of currentMatchups) {
      const bracket = classifyRound(matchup.playoffRound, matchup.isPlayoffs);
      if (bracket) result[bracket].push(fromYahoo(matchup));
    }
    return result;
  }, [currentMatchups]);

  const toiletSeeds = useMemo(
    () => standings.filter((standing) => standing.rank >= 9 && standing.rank <= 12).sort((a, b) => a.rank - b.rank),
    [standings],
  );
  const seedTeamIds = useMemo(
    () => new Map(toiletSeeds.map((standing) => [standing.rank, standing.teamId])),
    [toiletSeeds],
  );

  const playoffStartWeek = useMemo(() => {
    const weeks = matchups
      .filter((matchup) => matchup.isPlayoffs || Boolean(matchup.playoffRound))
      .map((matchup) => matchup.week);
    return weeks.length ? Math.min(...weeks) : null;
  }, [matchups]);

  const toiletRound = playoffStartWeek === null ? null : league.currentWeek - playoffStartWeek + 1;

  const teamWeekStats = (week: number, teamId: string): TeamWeekStats => {
    const players = starters(rosterHistory[String(week)]?.[teamId] ?? (week === league.currentWeek ? rosters[teamId] : undefined));
    if (players.length > 0) {
      const score = players.reduce((sum, player) => sum + player.points, 0);
      const hasFullProjection = players.every((player) => player.projectedPoints !== undefined);
      const projection = hasFullProjection
        ? players.reduce((sum, player) => sum + (player.projectedPoints ?? 0), 0)
        : undefined;
      return { score, projection, status: statusForRoster(week, league.currentWeek, players) };
    }

    const yahooSide = matchups.find((matchup) => matchup.week === week && (matchup.home.teamId === teamId || matchup.away.teamId === teamId));
    if (yahooSide) {
      const side = yahooSide.home.teamId === teamId ? yahooSide.home : yahooSide.away;
      return {
        score: side.score,
        projection: side.projectedScore,
        status: yahooSide.status,
      };
    }
    return { score: 0, status: week < league.currentWeek ? "final" : "upcoming" };
  };

  const makeToiletGame = (week: number, homeSeed: number, awaySeed: number, label: string): BracketGame | null => {
    const homeTeamId = seedTeamIds.get(homeSeed);
    const awayTeamId = seedTeamIds.get(awaySeed);
    if (!homeTeamId || !awayTeamId) return null;
    const home = teamWeekStats(week, homeTeamId);
    const away = teamWeekStats(week, awayTeamId);
    const status: MatchupStatus = home.status === "final" && away.status === "final"
      ? "final"
      : home.status === "live" || away.status === "live" ? "live" : "upcoming";
    const winnerTeamId = status === "final"
      ? home.score > away.score ? homeTeamId : away.score > home.score ? awayTeamId : null
      : null;
    return {
      id: `toilet-${week}-${homeSeed}-${awaySeed}`,
      week,
      label,
      status,
      homeTeamId,
      awayTeamId,
      homeScore: home.score,
      awayScore: away.score,
      homeProjection: home.projection,
      awayProjection: away.projection,
      winnerTeamId,
    };
  };

  const toiletSchedule = useMemo(() => {
    if (playoffStartWeek === null || toiletRound === null || toiletRound < 1 || toiletSeeds.length !== 4) {
      return { games: [] as BracketGame[], scenario: null as string | null, note: null as string | null };
    }
    const week1 = playoffStartWeek;
    const openingGames = [
      makeToiletGame(week1, 9, 12, "Toilet Bowl · Week 1"),
      makeToiletGame(week1, 10, 11, "Toilet Bowl · Week 1"),
    ].filter((game): game is BracketGame => game !== null);

    const winnerOf = (game: BracketGame | null): string | null => {
      if (!game || game.status !== "final") return null;
      if (game.homeScore > game.awayScore) return game.homeTeamId;
      if (game.awayScore > game.homeScore) return game.awayTeamId;
      return null;
    };
    const loserOf = (game: BracketGame | null): string | null => {
      const winner = winnerOf(game);
      if (!winner || !game) return null;
      return winner === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
    };

    if (toiletRound === 1) {
      return { games: openingGames, scenario: null, note: null };
    }

    const openingWinners = openingGames.map(winnerOf);
    if (openingWinners.some((winner) => winner === null)) {
      return {
        games: [] as BracketGame[],
        scenario: null,
        note: "Week 1 results are needed to determine the custom Week 2 Toilet Bowl pairings.",
      };
    }

    const seed9Won = openingWinners[0] === seedTeamIds.get(9);
    const seed10Won = openingWinners[1] === seedTeamIds.get(10);
    const seed12Won = openingWinners[0] === seedTeamIds.get(12);
    const scenario = seed9Won && seed10Won ? "Scenario 1" : seed10Won && seed12Won ? "Scenario 4" : "Scenarios 2/3";

    const week2 = scenario === "Scenario 1"
      ? [makeToiletGame(week1 + 1, 11, 12, "Toilet Bowl · Week 2 · Last-place game")]
      : scenario === "Scenario 4"
        ? [makeToiletGame(week1 + 1, 9, 11, "Toilet Bowl · Week 2")]
        : [
            makeToiletGame(week1 + 1, 9, 11, "Toilet Bowl · Week 2"),
            makeToiletGame(week1 + 1, 10, 12, "Toilet Bowl · Week 2"),
          ];
    const week2Games = week2.filter((game): game is BracketGame => game !== null);

    if (toiletRound === 2) {
      return {
        games: week2Games,
        scenario,
        note: scenario === "Scenario 4" ? "Seed 12 receives a Week 2 bye under Scenario 4." : null,
      };
    }

    if (scenario === "Scenario 1") {
      return { games: [] as BracketGame[], scenario, note: "Scenario 1 concludes in Week 2; the loser of the 11 vs. 12 game finishes last." };
    }

    const week3Home = scenario === "Scenario 4" ? seedTeamIds.get(12) ?? null : loserOf(week2Games[0] ?? null);
    const week3Away = scenario === "Scenario 4" ? loserOf(week2Games[0] ?? null) : loserOf(week2Games[1] ?? null);
    if (!week3Home || !week3Away) {
      return {
        games: [] as BracketGame[],
        scenario,
        note: "Week 2 results are needed to determine the final Toilet Bowl matchup.",
      };
    }
    const homeSeed = toiletSeeds.find((standing) => standing.teamId === week3Home)?.rank ?? (scenario === "Scenario 4" ? 12 : 0);
    const awaySeed = toiletSeeds.find((standing) => standing.teamId === week3Away)?.rank ?? 0;
    const finalGame = makeToiletGame(
      week1 + 2,
      homeSeed,
      awaySeed,
      "Toilet Bowl · Week 3 · Last-place game",
    );
    return {
      games: finalGame ? [finalGame] : [],
      scenario,
      note: null,
    };
  // The helper closes over current roster snapshots and the standings-derived seeds.
  // Its inputs are all refreshed together with the league bundle.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playoffStartWeek, toiletRound, toiletSeeds, seedTeamIds, league.currentWeek, rosters, rosterHistory, matchups]);

  return (
    <div className="space-y-8">
      <header>
        <p className="font-display text-xs font-semibold tracking-[0.3em] text-faint">{league.season} SEASON</p>
        <h1 className="mt-1 font-display text-4xl font-semibold text-ink">Playoffs</h1>
        <p className="mt-2 text-sm text-muted">Week {league.currentWeek} matchups across the championship, consolation, and custom Toilet Bowl brackets.</p>
        <p className="mt-3 text-xs text-faint">🔥 marks the projected winner, using Yahoo win probability or projected points when available.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        {BRACKETS.map((bracket) => (
          <section key={bracket.id} className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-ink">{bracket.title}</h2>
                <p className="text-xs text-muted">{bracket.subtitle}</p>
              </div>
              <span className="font-mono text-xs text-faint">{grouped[bracket.id].length} matchup{grouped[bracket.id].length === 1 ? "" : "s"}</span>
            </div>
            {grouped[bracket.id].length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {grouped[bracket.id].map((game) => <MatchupTile key={game.id} game={game} teams={teams} />)}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-hairline bg-card/40 p-5 text-sm text-muted">
                No Week {league.currentWeek} matchups are available for this bracket yet.
              </div>
            )}
          </section>
        ))}

        <section className="space-y-3 lg:col-span-2">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-ink">Toilet Bowl</h2>
              <p className="text-xs text-muted">Custom four-team last-place bracket; independent of Yahoo matchup availability.</p>
            </div>
            <span className="font-mono text-xs text-faint">{toiletSchedule.games.length} matchup{toiletSchedule.games.length === 1 ? "" : "s"}</span>
          </div>

          {toiletRound === null ? (
            <div className="rounded-xl border border-dashed border-hairline bg-card/40 p-5 text-sm text-muted">
              Yahoo playoff-week data is not available yet, so the custom Toilet Bowl round cannot be identified.
            </div>
          ) : toiletRound < 1 ? (
            <div className="rounded-xl border border-dashed border-hairline bg-card/40 p-5 text-sm text-muted">
              The custom Toilet Bowl begins with the first postseason week (Week {playoffStartWeek}).
            </div>
          ) : toiletRound > 3 ? (
            <div className="rounded-xl border border-dashed border-hairline bg-card/40 p-5 text-sm text-muted">
              The custom Toilet Bowl has concluded for this season.
            </div>
          ) : toiletSchedule.games.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {toiletSchedule.games.map((game) => <MatchupTile key={game.id} game={game} teams={teams} />)}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-hairline bg-card/40 p-5 text-sm text-muted">
              {toiletSchedule.note ?? "No custom Toilet Bowl matchup is scheduled for this week."}
            </div>
          )}

          {toiletSeeds.length > 0 && (
            <div className="rounded-xl border border-hairline bg-card/50 p-4">
              <h3 className="font-display text-xs font-semibold tracking-[0.2em] text-faint">TOILET BOWL SEEDS</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-4">
                {toiletSeeds.map((seed) => {
                  const team = teamById(teams, seed.teamId);
                  return (
                    <div key={seed.teamId} className="flex items-center gap-2 rounded-lg bg-card p-2">
                      <span className="font-mono text-xs text-faint">#{seed.rank}</span>
                      <TeamBadge team={team} size="sm" />
                      <span className="truncate text-sm text-ink">{team?.name ?? "TBD"}</span>
                    </div>
                  );
                })}
              </div>
              {toiletSchedule.scenario && <p className="mt-3 text-xs font-semibold text-gold">{toiletSchedule.scenario}</p>}
              {toiletSchedule.note && <p className="mt-2 text-xs text-muted">{toiletSchedule.note}</p>}
              <div className="mt-4 space-y-1 text-xs leading-relaxed text-muted">
                <p>9th and 10th seeds need one win to be safe.</p>
                <p>11th and 12th seeds need two wins, except in Scenario 1.</p>
                <p>In Scenarios 2/3, a Week 2 or Week 3 win means safety.</p>
                <p>If seeds 12 and 10 both win Week 1 (Scenario 4), seed 12 receives a Week 2 bye.</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
