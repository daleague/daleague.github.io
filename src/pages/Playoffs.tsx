import { useMemo } from "react";
import { useOutletContext } from "react-router-dom";
import type { LeagueBundle } from "@/hooks/useLeagueData";
import type { Matchup, MatchupStatus, PlayerScore, Team } from "@/types/league";
import { TeamBadge } from "@/components/TeamBadge";
import { teamById } from "@/lib/teams";

type BracketKind = "championship" | "consolation" | "toilet";
type MainBracketKind = Exclude<BracketKind, "toilet">;

type BracketGame = {
  id: string;
  week: number;
  label: string;
  status: MatchupStatus;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeLabel?: string;
  awayLabel?: string;
  homeScore?: number;
  awayScore?: number;
  homeProjection?: number;
  awayProjection?: number;
  homeProjectionLabel?: string;
  awayProjectionLabel?: string;
  homeWinProbability?: number;
  awayWinProbability?: number;
  winnerTeamId: string | null;
  note?: string;
  homeStatusLabel?: string;
  awayStatusLabel?: string;
};

type TeamWeekStats = {
  score: number;
  projection?: number;
  projectionLabel?: string;
  status: MatchupStatus;
};

const MAIN_BRACKETS: { id: MainBracketKind; title: string; subtitle: string }[] = [
  { id: "championship", title: "Championship Bracket", subtitle: "Four teams · winner takes the title" },
  { id: "consolation", title: "Consolation Bracket", subtitle: "The middle of the standings" },
];

function classifyRound(round: string | null | undefined, isPlayoffs?: boolean): MainBracketKind | null {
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
  if (game.status === "final") return null;
  if (game.homeWinProbability !== undefined && game.awayWinProbability !== undefined && game.homeWinProbability !== game.awayWinProbability) {
    return game.homeWinProbability > game.awayWinProbability ? game.homeTeamId : game.awayTeamId;
  }
  if (game.homeProjection !== undefined && game.awayProjection !== undefined && game.homeProjection !== game.awayProjection) {
    return game.homeProjection > game.awayProjection ? game.homeTeamId : game.awayTeamId;
  }
  return null;
}

function actualWinner(game: BracketGame): string | null {
  if (game.status !== "final") return null;
  if (game.winnerTeamId) return game.winnerTeamId;
  if (game.homeScore === undefined || game.awayScore === undefined || game.homeScore === game.awayScore) return null;
  return game.homeScore > game.awayScore ? game.homeTeamId : game.awayTeamId;
}

function BracketTeam({ team, label, score, projection, projectionLabel, isProjected, isWinner, statusLabel }: {
  team?: Team;
  label?: string;
  score?: number;
  projection?: number;
  projectionLabel?: string;
  isProjected: boolean;
  isWinner: boolean;
  statusLabel?: string;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 rounded-lg px-2 py-2 ${isProjected ? "bg-orange-500/10 ring-1 ring-orange-400/50" : isWinner ? "bg-win/10" : ""}`}>
      <div className="flex min-w-0 items-center gap-2">
        {team && <TeamBadge team={team} size="sm" />}
        <span className={`min-w-0 truncate font-display text-sm ${isProjected ? "font-semibold text-orange-300" : isWinner ? "font-semibold text-ink" : "text-muted"}`}>
          {team?.name ?? label ?? "TBD"}
        </span>
        {isProjected && <span aria-label="Projected winner" title="Projected winner">🔥</span>}
      </div>
      <div className="shrink-0 text-right">
        <p className={`score-num text-2xl ${isProjected || isWinner ? "text-ink" : "text-muted"}`}>{score === undefined ? "—" : score.toFixed(1)}</p>
        {projection !== undefined && <p className="font-mono text-[10px] text-faint">{projectionLabel ?? "proj"} {projection.toFixed(1)}</p>}
        {statusLabel && <p className={`mt-0.5 max-w-32 text-[9px] font-semibold uppercase leading-tight tracking-wider ${statusLabel.includes("SAFE") ? "text-win" : "text-live"}`}>{statusLabel}</p>}
      </div>
    </div>
  );
}

function MatchupTile({ game, teams }: { game: BracketGame; teams: Team[] }) {
  const predicted = projectedWinner(game);
  const winner = actualWinner(game);
  const final = game.status === "final";
  const home = game.homeTeamId ? teamById(teams, game.homeTeamId) : undefined;
  const away = game.awayTeamId ? teamById(teams, game.awayTeamId) : undefined;
  return (
    <div className="rounded-xl border border-hairline bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{game.label}</span>
        <span className={`shrink-0 rounded-full px-2 py-1 font-display text-[9px] font-semibold tracking-wider ${final ? "bg-card-raised text-muted" : game.status === "live" ? "bg-live/15 text-live" : "bg-gold/10 text-gold"}`}>
          {final ? "FINAL" : game.status === "live" ? "LIVE" : "UPCOMING"}
        </span>
      </div>
      <div className="space-y-2">
        <BracketTeam team={away} label={game.awayLabel} score={game.awayScore} projection={game.awayProjection} projectionLabel={game.awayProjectionLabel} isProjected={predicted !== null && predicted === game.awayTeamId} isWinner={final && winner === game.awayTeamId} statusLabel={game.awayStatusLabel} />
        <div className="border-t border-hairline/70" />
        <BracketTeam team={home} label={game.homeLabel} score={game.homeScore} projection={game.homeProjection} projectionLabel={game.homeProjectionLabel} isProjected={predicted !== null && predicted === game.homeTeamId} isWinner={final && winner === game.homeTeamId} statusLabel={game.homeStatusLabel} />
      </div>
      {game.note && <p className="mt-2 text-[10px] font-medium leading-relaxed text-muted">{game.note}</p>}
      {predicted && (
        <p className="mt-2 text-right font-display text-[10px] font-semibold tracking-wider text-orange-400">🔥 PROJECTED WINNER</p>
      )}
      {final && winner && (
        <p className="mt-2 text-right font-display text-[10px] font-semibold tracking-wider text-win">WINNER ADVANCES</p>
      )}
    </div>
  );
}

function PlaceholderGame({ title, top, bottom, note }: { title: string; top: string; bottom: string; note?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-hairline bg-card/40 p-3">
      <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-faint">{title}</p>
      <div className="space-y-2">
        <div className="rounded-lg bg-card px-3 py-3 text-sm text-muted">{top}</div>
        <div className="border-t border-hairline/70" />
        <div className="rounded-lg bg-card px-3 py-3 text-sm text-muted">{bottom}</div>
      </div>
      {note && <p className="mt-2 text-[10px] leading-relaxed text-muted">{note}</p>}
    </div>
  );
}


function ByeCard({ team }: { team: Team }) {
  return (
    <div className="rounded-xl border border-gold/30 bg-gold/5 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-gold">First-round bye</span>
        <span className="rounded-full bg-gold/10 px-2 py-1 font-display text-[9px] font-semibold tracking-wider text-gold">ADVANCES</span>
      </div>
      <div className="flex items-center gap-2 rounded-lg bg-card px-2 py-3">
        <TeamBadge team={team} size="sm" />
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-semibold text-ink">{team.name}</p>
          <p className="font-mono text-[10px] text-faint">#1 SEED · PLAYS NEXT WEEK</p>
        </div>
      </div>
    </div>
  );
}

function BracketArrow() {
  return (
    <div className="flex min-h-16 items-center justify-center px-1 text-3xl font-light text-faint" aria-hidden="true">
      <span className="hidden h-px flex-1 bg-hairline md:block" />
      <span className="px-2">›</span>
    </div>
  );
}

function winnerOfFirstRound(games: BracketGame[], index: number, teams: Team[]): string {
  const game = games[index];
  const winner = game ? actualWinner(game) ?? projectedWinner(game) : null;
  if (winner) return teamById(teams, winner)?.name ?? "Winner";
  return `Winner of Game ${index + 1}`;
}

function starters(players: PlayerScore[] | undefined): PlayerScore[] {
  return (players ?? []).filter((player) => player.isStarter);
}

function historicalPlayerAverage(
  playerId: string,
  position: string | undefined,
  beforeWeek: number,
  rosterHistory: Record<string, Record<string, PlayerScore[]>>,
): number | undefined {
  const playerPoints: number[] = [];
  const positionPoints: number[] = [];
  for (const [weekKey, teamsForWeek] of Object.entries(rosterHistory)) {
    if (Number(weekKey) >= beforeWeek) continue;
    for (const teamPlayers of Object.values(teamsForWeek)) {
      for (const previous of starters(teamPlayers)) {
        if (previous.playerId === playerId) playerPoints.push(previous.points);
        else if (position && (previous.actualPosition ?? previous.slot) === position) positionPoints.push(previous.points);
      }
    }
  }
  const points = playerPoints.length ? playerPoints : positionPoints;
  return points.length ? points.reduce((sum, value) => sum + value, 0) / points.length : undefined;
}

function rosterStatus(week: number, currentWeek: number, players: PlayerScore[]): MatchupStatus {
  if (week < currentWeek) return "final";
  if (week > currentWeek) return "upcoming";
  if (players.length > 0 && players.every((player) => player.gameStatus === "final" || player.gameStatus === "bye")) return "final";
  if (players.some((player) => player.gameStatus === "in_progress" || player.gameStatus === "final" || player.points > 0)) return "live";
  return "upcoming";
}

function mainBracketGames(matchups: Matchup[], kind: MainBracketKind): BracketGame[] {
  return matchups
    .filter((matchup) => classifyRound(matchup.playoffRound, matchup.isPlayoffs) === kind)
    .map(fromYahoo)
    .sort((a, b) => a.week - b.week || a.id.localeCompare(b.id));
}

function MainBracketSection({ kind, title, subtitle, games, teams, standings, playoffStartWeek }: {
  kind: MainBracketKind;
  title: string;
  subtitle: string;
  games: BracketGame[];
  teams: Team[];
  standings: LeagueBundle["standings"];
  playoffStartWeek: number | null;
}) {
  const startWeek = games.length ? Math.min(...games.map((game) => game.week)) : playoffStartWeek;
  const openingGames = startWeek === null ? [] : games.filter((game) => game.week === startWeek);
  const finalGame = startWeek === null ? undefined : games.find((game) => game.week === startWeek + 1);
  const openingCount = openingGames.length;
  const topSeed = kind === "championship" ? standings.find((standing) => standing.rank === 1) : undefined;
  const topSeedTeam = topSeed ? teamById(teams, topSeed.teamId) : undefined;
  const topSeedHasBye = Boolean(
    topSeedTeam && !openingGames.some((game) => game.homeTeamId === topSeedTeam.teamId || game.awayTeamId === topSeedTeam.teamId),
  );
  const finalTop = topSeedHasBye
    ? topSeedTeam?.name ?? "#1 seed"
    : openingCount >= 2 ? winnerOfFirstRound(openingGames, 0, teams) : "Winner of Semifinal 1";
  const finalBottom = topSeedHasBye
    ? winnerOfFirstRound(openingGames, 0, teams)
    : openingCount >= 2 ? winnerOfFirstRound(openingGames, 1, teams) : "Winner of Semifinal 2";

  return (
    <section className="space-y-3 rounded-2xl border border-hairline bg-card/30 p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
          <p className="text-xs text-muted">{subtitle}</p>
        </div>
        <span className="font-mono text-xs text-faint">{games.filter((game) => game.week === (startWeek ?? -1) || game.week === (startWeek ?? -1) + 1).length} scheduled games</span>
      </div>
      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[760px] grid-cols-[minmax(300px,1.2fr)_48px_minmax(250px,0.8fr)] items-center gap-3">
          <div className="space-y-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">{startWeek === null ? "Semifinals" : `Semifinals · Week ${startWeek}`}</p>
            {openingGames.length ? openingGames.map((game) => <MatchupTile key={game.id} game={{ ...game, label: "Opening-round matchup" }} teams={teams} />) : (
              <PlaceholderGame title="Opening round" top="Waiting for matchup" bottom="Waiting for matchup" note="No opening-round matchup is available yet." />
            )}
            {topSeedHasBye && topSeedTeam && <ByeCard team={topSeedTeam} />}
          </div>
          <BracketArrow />
          <div className="space-y-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">{startWeek === null ? "Championship" : `Championship · Week ${startWeek + 1}`}</p>
            {finalGame ? <MatchupTile game={{ ...finalGame, label: "Championship game" }} teams={teams} /> : (
              <PlaceholderGame
                title="Championship game"
                top={finalTop}
                bottom={finalBottom}
                note={topSeedHasBye
                  ? "The #1 seed advances directly to next week's championship game and faces the winner of this week's matchup."
                  : "The opening-round winners advance here to decide the bracket."}
              />
            )}
          </div>
        </div>
      </div>
      {games.some((game) => game.week > (startWeek ?? 0) + 1) && (
        <div className="border-t border-hairline pt-3 text-xs text-muted">
          Additional bracket games: {games.filter((game) => game.week > (startWeek ?? 0) + 1).map((game) => `Week ${game.week}`).join(", ")}.
        </div>
      )}
    </section>
  );
}

type ToiletScenario = "scenario1" | "scenario23" | "scenario4";

function scenarioFromWinners(seed9Or12: string, seed10Or11: string, seedIds: Map<number, string>): ToiletScenario {
  if (seed9Or12 === seedIds.get(9) && seed10Or11 === seedIds.get(10)) return "scenario1";
  if (seed9Or12 === seedIds.get(12) && seed10Or11 === seedIds.get(10)) return "scenario4";
  return "scenario23";
}

function ToiletBowlSection({ teams, standings, matchups, league, rosters, rosterHistory, playoffStartWeek }: {
  teams: Team[];
  standings: LeagueBundle["standings"];
  matchups: Matchup[];
  league: LeagueBundle["league"];
  rosters: Record<string, PlayerScore[]>;
  rosterHistory: Record<string, Record<string, PlayerScore[]>>;
  playoffStartWeek: number | null;
}) {
  const seeds = standings.filter((standing) => standing.rank >= 9 && standing.rank <= 12).sort((a, b) => a.rank - b.rank);
  const seedIds = new Map(seeds.map((standing) => [standing.rank, standing.teamId]));
  const round = playoffStartWeek === null ? null : league.currentWeek - playoffStartWeek + 1;

  const teamWeekStats = (week: number, teamId: string): TeamWeekStats => {
    const players = starters(rosterHistory[String(week)]?.[teamId] ?? (week === league.currentWeek ? rosters[teamId] : undefined));
    if (players.length) {
      const score = players.reduce((sum, player) => sum + player.points, 0);
      const values = players.map((player) => {
        if (player.projectedPoints !== undefined) return { value: player.projectedPoints, source: "Yahoo proj" };
        if (player.gameStatus === "bye") return { value: player.points, source: "est." };
        if (player.gameStatus === "final") return { value: player.points, source: "est." };
        const average = historicalPlayerAverage(player.playerId, player.actualPosition ?? player.slot, week, rosterHistory);
        if (average !== undefined) return { value: Math.max(player.points, average), source: "est." };
        if (player.points > 0) return { value: player.points, source: "est." };
        return null;
      });
      const projection = values.every((value) => value !== null)
        ? values.reduce((sum, value) => sum + (value?.value ?? 0), 0)
        : undefined;
      const projectionLabel = projection === undefined
        ? undefined
        : values.every((value) => value?.source === "Yahoo proj") ? "Yahoo proj" : "est.";
      return { score, projection, projectionLabel, status: rosterStatus(week, league.currentWeek, players) };
    }

    const yahooSide = matchups.find((matchup) => matchup.week === week && (matchup.home.teamId === teamId || matchup.away.teamId === teamId));
    if (yahooSide) {
      const side = yahooSide.home.teamId === teamId ? yahooSide.home : yahooSide.away;
      return { score: side.score, projection: side.projectedScore, projectionLabel: "Yahoo proj", status: yahooSide.status };
    }
    return { score: 0, status: week < league.currentWeek ? "final" : "upcoming" };
  };

  const makeGame = (
    week: number,
    homeSeed: number | null,
    awaySeed: number | null,
    label: string,
    note?: string,
    homeStatusLabel?: string,
    awayStatusLabel?: string,
    homeLabel?: string,
    awayLabel?: string,
  ): BracketGame => {
    const homeTeamId = homeSeed === null ? null : seedIds.get(homeSeed) ?? null;
    const awayTeamId = awaySeed === null ? null : seedIds.get(awaySeed) ?? null;
    const home = homeTeamId ? teamWeekStats(week, homeTeamId) : undefined;
    const away = awayTeamId ? teamWeekStats(week, awayTeamId) : undefined;
    const status: MatchupStatus = home && away && home.status === "final" && away.status === "final"
      ? "final"
      : home?.status === "live" || away?.status === "live" ? "live" : "upcoming";
    const winnerTeamId = status === "final" && home && away
      ? home.score > away.score ? homeTeamId : away.score > home.score ? awayTeamId : null
      : null;
    return {
      id: `toilet-${week}-${homeSeed ?? "winner"}-${awaySeed ?? "loser"}`,
      week,
      label,
      status,
      homeTeamId,
      awayTeamId,
      homeLabel: homeTeamId ? undefined : homeLabel ?? (homeSeed === null ? "Loser of Week 2 Game 1" : "TBD"),
      awayLabel: awayTeamId ? undefined : awayLabel ?? (awaySeed === null ? "Loser of Week 2 Game 2" : "TBD"),
      homeScore: home?.score,
      awayScore: away?.score,
      homeProjection: home?.projection,
      awayProjection: away?.projection,
      homeProjectionLabel: home?.projectionLabel,
      awayProjectionLabel: away?.projectionLabel,
      winnerTeamId,
      note,
      homeStatusLabel,
      awayStatusLabel,
    };
  };

  const week1Games = seeds.length === 4 && playoffStartWeek !== null
    ? [
        makeGame(playoffStartWeek, 9, 12, "9th vs 12th seed"),
        makeGame(playoffStartWeek, 10, 11, "10th vs 11th seed"),
      ]
    : [];

  const actualWeek1Winners = week1Games.map(actualWinner);
  const projectedWeek1Winners = week1Games.map((game) => actualWinner(game) ?? projectedWinner(game));
  const week1Complete = week1Games.length === 2 && actualWeek1Winners.every((winner) => winner !== null);
  const projectedPathAvailable = projectedWeek1Winners.every((winner) => winner !== null);
  const scenario = week1Complete
    ? scenarioFromWinners(actualWeek1Winners[0]!, actualWeek1Winners[1]!, seedIds)
    : projectedPathAvailable
      ? scenarioFromWinners(projectedWeek1Winners[0]!, projectedWeek1Winners[1]!, seedIds)
      : null;
  const scenarioIsProjected = !week1Complete && scenario !== null;
  const scenarioLabel = scenario === "scenario1" ? "Scenario 1" : scenario === "scenario4" ? "Scenario 4" : scenario === "scenario23" ? "Scenarios 2/3" : null;
  const week2 = playoffStartWeek === null ? league.currentWeek + 1 : playoffStartWeek + 1;
  const week3 = week2 + 1;

  let week2Games: BracketGame[] = [];
  let week3Games: BracketGame[] = [];
  const addOutcomeLabels = (game: BracketGame, winnerLabel: string, loserLabel: string): BracketGame => {
    const actual = actualWinner(game);
    const winner = actual ?? projectedWinner(game);
    if (!winner || !game.homeTeamId || !game.awayTeamId) {
      return { ...game, homeStatusLabel: "AT RISK", awayStatusLabel: "AT RISK" };
    }
    const homeWins = winner === game.homeTeamId;
    const winText = actual ? winnerLabel : `PROJECTED ${winnerLabel}`;
    const loseText = actual ? loserLabel : `PROJECTED ${loserLabel}`;
    return {
      ...game,
      homeStatusLabel: homeWins ? winText : loseText,
      awayStatusLabel: homeWins ? loseText : winText,
    };
  };

  if (scenario === "scenario1") {
    week2Games = [addOutcomeLabels(
      makeGame(week2, 11, 12, "Last-place decider", "Loser finishes in last place."),
      "SAFE",
      "LAST PLACE",
    )];
  } else if (scenario === "scenario4") {
    const safetyGame = addOutcomeLabels(
      makeGame(week2, 9, 11, "Safety game", "Winner is safe. Loser advances to face the 12th seed."),
      "SAFE",
      "ADVANCES",
    );
    week2Games = [safetyGame];
    const safetyLoser = (() => {
      const winner = actualWinner(safetyGame) ?? projectedWinner(safetyGame);
      if (!winner || !safetyGame.homeTeamId || !safetyGame.awayTeamId) return null;
      return winner === safetyGame.homeTeamId ? safetyGame.awayTeamId : safetyGame.homeTeamId;
    })();
    const lastPlaceGame = makeGame(
      week3,
      12,
      null,
      "Last-place decider",
      "The 12th seed gets the Week 2 bye. Loser of this game finishes last.",
      "AT RISK",
      "AT RISK",
      undefined,
      safetyLoser ? teamById(teams, safetyLoser)?.name ?? "Loser of Week 2" : "Loser of Week 2 safety game",
    );
    week3Games = [safetyLoser ? {
      ...lastPlaceGame,
      awayTeamId: safetyLoser,
      awayLabel: undefined,
      awayScore: teamWeekStats(week3, safetyLoser).score,
      awayProjection: teamWeekStats(week3, safetyLoser).projection,
      awayProjectionLabel: teamWeekStats(week3, safetyLoser).projectionLabel,
      status: teamWeekStats(week3, seedIds.get(12)!).status === "final" && teamWeekStats(week3, safetyLoser).status === "final"
        ? "final"
        : teamWeekStats(week3, seedIds.get(12)!).status === "live" || teamWeekStats(week3, safetyLoser).status === "live" ? "live" : "upcoming",
    } : lastPlaceGame];
    const lastPlaceStats = teamWeekStats(week3, seedIds.get(12)!);
    if (week3Games[0].status === "final" && safetyLoser) {
      const opponentStats = teamWeekStats(week3, safetyLoser);
      const winner = lastPlaceStats.score > opponentStats.score ? seedIds.get(12)! : safetyLoser;
      week3Games[0] = addOutcomeLabels({ ...week3Games[0], winnerTeamId: winner }, "SAFE", "LAST PLACE");
    }
  } else if (scenario === "scenario23") {
    week2Games = [
      addOutcomeLabels(makeGame(week2, 9, 11, "Safety game 1", "Winner is safe. Loser advances to the last-place game."), "SAFE", "ADVANCES"),
      addOutcomeLabels(makeGame(week2, 10, 12, "Safety game 2", "Winner is safe. Loser advances to the last-place game."), "SAFE", "ADVANCES"),
    ];
    const week2Losers = week2Games.map((game) => {
      const winner = actualWinner(game) ?? projectedWinner(game);
      return winner && game.homeTeamId && game.awayTeamId
        ? winner === game.homeTeamId ? game.awayTeamId : game.homeTeamId
        : null;
    });
    const placeholder = makeGame(
      week3,
      null,
      null,
      "Last-place decider",
      "The two Week 2 losers meet. The loser finishes in last place.",
      "AT RISK",
      "AT RISK",
      "Loser of Week 2 Game 1",
      "Loser of Week 2 Game 2",
    );
    week3Games = [placeholder];
    if (week2Losers[0] && week2Losers[1]) {
      const left = teamWeekStats(week3, week2Losers[0]);
      const right = teamWeekStats(week3, week2Losers[1]);
      const lastPlaceGame: BracketGame = {
        ...placeholder,
        homeTeamId: week2Losers[0],
        awayTeamId: week2Losers[1],
        homeLabel: undefined,
        awayLabel: undefined,
        homeScore: left.score,
        awayScore: right.score,
        homeProjection: left.projection,
        awayProjection: right.projection,
        homeProjectionLabel: left.projectionLabel,
        awayProjectionLabel: right.projectionLabel,
        status: left.status === "final" && right.status === "final"
          ? "final"
          : left.status === "live" || right.status === "live" ? "live" : "upcoming",
        winnerTeamId: null,
      };
      if (lastPlaceGame.status === "final" && left.score !== right.score) {
        lastPlaceGame.winnerTeamId = left.score > right.score ? week2Losers[0] : week2Losers[1];
      }
      week3Games[0] = addOutcomeLabels(lastPlaceGame, "SAFE", "LAST PLACE");
    }
  }

  const seedStatus = (seed: number): string => {
    if (week1Complete) {
      if (scenario === "scenario1") {
        if (seed <= 10) return "SAFE";
        return "LAST-PLACE GAME";
      }
      if (scenario === "scenario4") {
        if (seed === 10) return "SAFE";
        if (seed === 12) return "BYE · AT RISK";
        return "SAFETY GAME";
      }
      return seed <= 8 ? "—" : "WEEK 2 DECIDES";
    }
    return seed <= 10 ? "1 WIN TO SAFETY" : "2 WINS TO SAFETY";
  };

  const currentStage = round === null ? "Postseason not detected" : round < 1 ? "Before the Toilet Bowl" : `Round ${round} of 3`;
  const projectedMessage = scenarioIsProjected ? `Projected path: ${scenarioLabel}` : scenarioLabel ? `Confirmed path: ${scenarioLabel}` : "Week 2 path depends on Week 1 results";

  return (
    <section className="space-y-3 rounded-2xl border border-hairline bg-card/30 p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">Toilet Bowl Bracket</h2>
          <p className="text-xs text-muted">Custom four-team path to last place · independent of Yahoo's playoff byes</p>
        </div>
        <span className="font-mono text-xs text-faint">{currentStage}</span>
      </div>

      {seeds.length === 4 && (
        <div className="grid gap-2 sm:grid-cols-4">
          {seeds.map((seed) => {
            const team = teamById(teams, seed.teamId);
            return (
              <div key={seed.teamId} className="rounded-lg border border-hairline bg-card p-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-faint">#{seed.rank}</span>
                  <TeamBadge team={team} size="sm" />
                  <span className="truncate text-sm font-medium text-ink">{team?.name ?? "Unknown"}</span>
                </div>
                <p className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-live">{seedStatus(seed.rank)}</p>
              </div>
            );
          })}
        </div>
      )}

      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[1080px] grid-cols-[minmax(290px,1fr)_42px_minmax(300px,1fr)_42px_minmax(250px,0.85fr)] items-center gap-2">
          <div className="space-y-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">Week 1 · Opening games</p>
            {week1Games.length ? week1Games.map((game) => <MatchupTile key={game.id} game={game} teams={teams} />) : (
              <PlaceholderGame title="Opening games" top="9th seed vs 12th seed" bottom="10th seed vs 11th seed" />
            )}
          </div>
          <BracketArrow />
          <div className="space-y-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">Week 2 · Safety / elimination</p>
            {scenario ? (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-gold">{projectedMessage}</p>
                {week2Games.map((game) => <MatchupTile key={game.id} game={game} teams={teams} />)}
                {scenario === "scenario4" && <PlaceholderGame title="Week 2 bye" top={teamById(teams, seedIds.get(12) ?? "")?.name ?? "12th seed"} bottom="Moves to Week 3" note="The 12th seed is not yet safe." />}
              </>
            ) : (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-gold">Conditional paths</p>
                <PlaceholderGame title="Scenario 1 · if 9 & 10 win" top="11th seed" bottom="12th seed" note="Loser is last place." />
                <PlaceholderGame title="Scenarios 2/3" top="9th vs 11th seed" bottom="10th vs 12th seed" note="Winners are safe; both losers advance." />
                <PlaceholderGame title="Scenario 4 · if 12 & 10 win" top="9th vs 11th seed" bottom="12th seed gets a bye" note="Week 2 loser faces 12th seed in Week 3." />
              </>
            )}
          </div>
          <BracketArrow />
          <div className="space-y-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">Week 3 · Last-place game</p>
            {scenario === "scenario1" ? (
              <PlaceholderGame title="No Week 3 game" top="Scenario 1 ends in Week 2" bottom="11th vs 12th seed loser is last" />
            ) : scenario && week3Games.length ? (
              week3Games.map((game) => <MatchupTile key={game.id} game={game} teams={teams} />)
            ) : (
              <PlaceholderGame title="Last-place decider" top="Loser of Week 2 Game 1" bottom="Loser of Week 2 Game 2" note="The loser of this matchup finishes last place." />
            )}
          </div>
        </div>
      </div>
      <p className="text-[10px] leading-relaxed text-muted">
        9th and 10th seeds need one win to be safe. 11th and 12th seeds need two wins except in Scenario 1. In Scenarios 2/3, a Week 2 win makes a team safe. In Scenario 4, the 12th seed gets a Week 2 bye.
      </p>
    </section>
  );
}

export function Playoffs() {
  const { league, teams, standings, matchups, rosters, rosterHistory } = useOutletContext<LeagueBundle>();
  const playoffMatchups = useMemo(
    () => matchups.filter((matchup) => matchup.isPlayoffs || Boolean(matchup.playoffRound)),
    [matchups],
  );
  const playoffStartWeek = playoffMatchups.length
    ? Math.min(...playoffMatchups.map((matchup) => matchup.week))
    : null;

  const mainBrackets = useMemo(() => ({
    championship: mainBracketGames(matchups, "championship"),
    consolation: mainBracketGames(matchups, "consolation"),
  }), [matchups]);

  return (
    <div className="space-y-7">
      <header>
        <p className="font-display text-xs font-semibold tracking-[0.3em] text-faint">{league.season} SEASON</p>
        <h1 className="mt-1 font-display text-4xl font-semibold text-ink">Playoffs</h1>
        <p className="mt-2 text-sm text-muted">Three independent brackets, each with its own path to a final result.</p>
        <p className="mt-2 text-xs text-faint">🔥 identifies the projected winner. Toilet Bowl estimates use Yahoo player projections when available and prior player scoring averages when projections are missing.</p>
      </header>

      <div className="space-y-6">
        {MAIN_BRACKETS.map((bracket) => (
          <MainBracketSection
            key={bracket.id}
            kind={bracket.id}
            title={bracket.title}
            subtitle={bracket.subtitle}
            games={mainBrackets[bracket.id]}
            teams={teams}
            standings={standings}
            playoffStartWeek={playoffStartWeek}
          />
        ))}
        <ToiletBowlSection
          teams={teams}
          standings={standings}
          matchups={matchups}
          league={league}
          rosters={rosters}
          rosterHistory={rosterHistory}
          playoffStartWeek={playoffStartWeek}
        />
      </div>
    </div>
  );
}
