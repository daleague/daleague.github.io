/**
 * Pure playoff logic for The League (no React).
 *
 * Postseason layout (12 teams, weeks 15-17):
 *   - Championship bracket: top seeds. Final four always meet in Week 16
 *     (semifinals) and the title is decided in Week 17. Top seeds get byes
 *     when the field is not a power of two (e.g. 6 teams -> seeds 1-2 bye).
 *   - Consolation bracket: the middle of the standings (below the playoff
 *     field, above the Toilet Bowl).
 *   - Toilet Bowl: seeds 9-12, custom 3-week path to last place
 *     (see ToiletScenario below / 2026_Playoff_Scenarios.pdf).
 */
import type { League, Matchup, MatchupStatus, PlayerScore, TeamStanding } from "@/types/league";

export const DEFAULT_PLAYOFF_START_WEEK = 15;
export const PLAYOFF_ROUNDS = 3;
export const FINAL_FOUR = 4;
export const FALLBACK_PLAYOFF_TEAMS = 6;
export const TOILET_SEEDS = [9, 10, 11, 12] as const;
export const LAST_NON_TOILET_SEED = 8;

export type Outcome = "safe" | "advances" | "last";

export interface GameSide {
  teamId: string | null;
  /** Placeholder text when the team is not known yet ("Winner of Game 1"). */
  label?: string;
  /** Id of the game/bye whose result fills this slot (for unresolved placeholders). */
  sourceId?: string;
  seed?: number;
  score?: number;
  projection?: number;
  projectionLabel?: string;
  winProbability?: number;
  /** True when this team is only here because we projected an earlier winner. */
  projectedAdvance?: boolean;
  outcome?: { kind: Outcome; projected: boolean };
}

export interface BracketGame {
  id: string;
  week: number;
  label: string;
  status: MatchupStatus;
  top: GameSide;
  bottom: GameSide;
  winnerTeamId: string | null;
  projectedWinnerTeamId: string | null;
  /** True when Yahoo has not published this matchup and we inferred it. */
  isProjectedMatchup: boolean;
  stakes?: string;
}

export interface Bye {
  teamId: string | null;
  label: string;
  seed?: number;
  note: string;
}

export interface BracketRound {
  week: number;
  name: string;
  games: BracketGame[];
  byes: Bye[];
  status: MatchupStatus;
}

export interface Entrant {
  teamId: string | null;
  label: string;
  seed?: number;
  seedKey: number;
  projected: boolean;
  sourceId?: string;
}

/* ------------------------------------------------------------------ */
/* Classification + seeds                                              */
/* ------------------------------------------------------------------ */

export type MainBracketKind = "championship" | "consolation";

export function classifyRound(round: string | null | undefined, isPlayoffs?: boolean): MainBracketKind | null {
  const value = (round ?? "").toLowerCase();
  if (value.includes("consolation") || value.includes("loser") || value.includes("placement")) return "consolation";
  if (value.includes("champ") || value.includes("winner") || value.includes("semi") || value.includes("final") || value === "playoffs") return "championship";
  return isPlayoffs ? "championship" : null;
}

export function seedMap(standings: TeamStanding[]): Map<string, number> {
  return new Map(standings.map((standing) => [standing.teamId, standing.rank]));
}

export function sortedStandings(standings: TeamStanding[]): TeamStanding[] {
  return [...standings].sort((a, b) => a.rank - b.rank);
}

export function playoffStartWeekFrom(matchups: Matchup[]): number | null {
  const playoff = matchups.filter((matchup) => matchup.isPlayoffs || Boolean(matchup.playoffRound));
  return playoff.length ? Math.min(...playoff.map((matchup) => matchup.week)) : null;
}

/* ------------------------------------------------------------------ */
/* Winners                                                             */
/* ------------------------------------------------------------------ */

function scoreWinner(game: BracketGame): string | null {
  const { top, bottom } = game;
  if (top.score === undefined || bottom.score === undefined || top.score === bottom.score) return null;
  return top.score > bottom.score ? top.teamId : bottom.teamId;
}

export function actualWinnerId(game: BracketGame): string | null {
  if (game.status !== "final") return null;
  return game.winnerTeamId ?? scoreWinner(game);
}

export function projectedWinnerId(game: BracketGame): string | null {
  if (game.status === "final" || !game.top.teamId || !game.bottom.teamId) return null;
  const { top, bottom } = game;
  if (top.winProbability !== undefined && bottom.winProbability !== undefined && top.winProbability !== bottom.winProbability) {
    return top.winProbability > bottom.winProbability ? top.teamId : bottom.teamId;
  }
  if (top.projection !== undefined && bottom.projection !== undefined && top.projection !== bottom.projection) {
    return top.projection > bottom.projection ? top.teamId : bottom.teamId;
  }
  return null;
}

export interface Advancer {
  teamId: string;
  projected: boolean;
}

export function advancer(game: BracketGame): Advancer | null {
  const actual = actualWinnerId(game);
  if (actual) return { teamId: actual, projected: false };
  const projected = projectedWinnerId(game);
  return projected ? { teamId: projected, projected: true } : null;
}

export function loserOf(game: BracketGame): Advancer | null {
  const win = advancer(game);
  if (!win || !game.top.teamId || !game.bottom.teamId) return null;
  return { teamId: win.teamId === game.top.teamId ? game.bottom.teamId : game.top.teamId, projected: win.projected };
}

export function combineStatus(statuses: MatchupStatus[]): MatchupStatus {
  if (statuses.length && statuses.every((status) => status === "final")) return "final";
  if (statuses.some((status) => status === "live" || status === "final")) return "live";
  return "upcoming";
}

/* ------------------------------------------------------------------ */
/* Yahoo matchup -> BracketGame                                        */
/* ------------------------------------------------------------------ */

function withDerived(game: BracketGame): BracketGame {
  return { ...game, winnerTeamId: actualWinnerId(game), projectedWinnerTeamId: projectedWinnerId(game) };
}

export function gameFromMatchup(matchup: Matchup, seeds: Map<string, number>, label: string): BracketGame {
  const toSide = (side: Matchup["home"]): GameSide => ({
    teamId: side.teamId,
    seed: seeds.get(side.teamId),
    score: side.score,
    projection: side.projectedScore,
    projectionLabel: side.projectedScore === undefined ? undefined : "Yahoo proj",
    winProbability: side.winProbability,
  });
  const home = toSide(matchup.home);
  const away = toSide(matchup.away);
  // Better (lower) seed on top; fall back to Yahoo's home/away order.
  const homeFirst = (home.seed ?? 99) <= (away.seed ?? 99);
  return withDerived({
    id: matchup.matchupId,
    week: matchup.week,
    label,
    status: matchup.status,
    top: homeFirst ? home : away,
    bottom: homeFirst ? away : home,
    winnerTeamId: matchup.winnerTeamId,
    projectedWinnerTeamId: null,
    isProjectedMatchup: false,
  });
}

export function bracketGames(
  matchups: Matchup[],
  kind: MainBracketKind,
  seeds: Map<string, number>,
  excludeSeeds: ReadonlySet<number> = new Set(),
): BracketGame[] {
  return matchups
    .filter((matchup) => classifyRound(matchup.playoffRound, matchup.isPlayoffs) === kind)
    .filter((matchup) => {
      // The Toilet Bowl is its own custom bracket; Yahoo's consolation games
      // between those teams must not also show up in the consolation bracket.
      const a = seeds.get(matchup.home.teamId);
      const b = seeds.get(matchup.away.teamId);
      return !(a !== undefined && excludeSeeds.has(a)) && !(b !== undefined && excludeSeeds.has(b));
    })
    .sort((a, b) => a.week - b.week || a.matchupId.localeCompare(b.matchupId))
    .map((matchup) => gameFromMatchup(matchup, seeds, ""));
}

/* ------------------------------------------------------------------ */
/* Generic single-elimination engine (championship + consolation)      */
/* ------------------------------------------------------------------ */

export function byesFor(teamCount: number): number {
  if (teamCount < 3) return 0;
  const power = 2 ** Math.floor(Math.log2(teamCount));
  return power === teamCount ? 0 : 2 * power - teamCount;
}

export function roundName(index: number, total: number, finalName: string): string {
  if (index === total - 1) return finalName;
  if (index === total - 2) return "Semifinals";
  if (index === total - 3) return "Round 1";
  return `Round ${index + 1}`;
}

function entrantSide(entrant: Entrant): GameSide {
  return {
    teamId: entrant.teamId,
    label: entrant.teamId ? undefined : entrant.label,
    sourceId: entrant.teamId ? undefined : entrant.sourceId,
    seed: entrant.seed,
    projectedAdvance: entrant.projected && entrant.teamId !== null,
  };
}

function bySeedKey(a: Entrant, b: Entrant): number {
  return a.seedKey - b.seedKey;
}

export function entrantsFromSeeds(seeds: { teamId: string; seed: number }[]): Entrant[] {
  return seeds
    .map((entry) => ({ teamId: entry.teamId, label: `#${entry.seed} seed`, seed: entry.seed, seedKey: entry.seed, projected: false }))
    .sort(bySeedKey);
}

export function buildBracket(args: {
  pool: Entrant[];
  games: BracketGame[];
  startWeek: number;
  rounds: number;
  finalName: string;
  prefix: string;
  seeds: Map<string, number>;
}): BracketRound[] {
  const { games, startWeek, rounds, finalName, prefix, seeds } = args;
  let entrants = [...args.pool].sort(bySeedKey);
  const output: BracketRound[] = [];

  for (let index = 0; index < rounds; index++) {
    const week = startWeek + index;
    const actual = games.filter((game) => game.week === week);
    if (!actual.length && entrants.length < 2) break;

    const name = roundName(index, rounds, finalName);
    let roundGames: BracketGame[];
    let byes: Entrant[];

    if (actual.length) {
      roundGames = actual.map((game, i) => ({ ...game, label: `${name} · Game ${i + 1}` }));
      const playing = new Set(roundGames.flatMap((game) => [game.top.teamId, game.bottom.teamId]));
      // A projected advancer who is not in Yahoo's real matchups is stale; only real byes stay.
      byes = entrants.filter((entrant) => entrant.teamId && !entrant.projected && !playing.has(entrant.teamId));
    } else {
      const byeCount = byesFor(entrants.length);
      byes = entrants.slice(0, byeCount);
      const playing = entrants.slice(byeCount);
      roundGames = [];
      for (let i = 0; i < Math.floor(playing.length / 2); i++) {
        const top = playing[i];
        const bottom = playing[playing.length - 1 - i];
        roundGames.push(withDerived({
          id: `${prefix}-${week}-${i + 1}`,
          week,
          label: `${name} · Game ${i + 1}`,
          status: "upcoming",
          top: entrantSide(top),
          bottom: entrantSide(bottom),
          winnerTeamId: null,
          projectedWinnerTeamId: null,
          isProjectedMatchup: true,
        }));
      }
    }

    output.push({
      week,
      name,
      games: roundGames,
      byes: byes.map((entrant) => ({
        teamId: entrant.teamId,
        label: entrant.label,
        seed: entrant.seed,
        note: index === 0 ? "First-round bye" : "Bye",
      })),
      status: roundGames.length ? combineStatus(roundGames.map((game) => game.status)) : "upcoming",
    });

    const winners: Entrant[] = roundGames.map((game, i) => {
      const win = advancer(game);
      if (win) {
        const seed = seeds.get(win.teamId);
        return { teamId: win.teamId, label: `Winner of ${name} Game ${i + 1}`, seed, seedKey: seed ?? 99, projected: win.projected };
      }
      const keys = [game.top.seed, game.bottom.seed].filter((value): value is number => value !== undefined);
      return {
        teamId: null,
        label: `Winner of ${name} Game ${i + 1}`,
        seedKey: keys.length ? keys.reduce((sum, value) => sum + value, 0) / keys.length : 99,
        projected: true,
        sourceId: game.id,
      };
    });
    entrants = [...byes, ...winners].sort(bySeedKey);
  }
  return output;
}

/** Championship pool: everyone who plays Round 1 plus the byes needed to reach a final four. */
export function championshipPool(args: {
  games: BracketGame[];
  allStartWeekTeamIds: ReadonlySet<string>;
  standings: TeamStanding[];
  startWeek: number;
  numPlayoffTeams?: number;
}): Entrant[] {
  const { games, allStartWeekTeamIds, standings, startWeek } = args;
  const ordered = sortedStandings(standings);
  const startGames = games.filter((game) => game.week === startWeek);

  if (startGames.length) {
    const playing = startGames.flatMap((game) => [game.top, game.bottom]).filter((side) => side.teamId);
    const needed = Math.max(0, FINAL_FOUR - startGames.length);
    const byes = ordered
      .filter((standing) => !allStartWeekTeamIds.has(standing.teamId) && !(TOILET_SEEDS as readonly number[]).includes(standing.rank))
      .slice(0, needed)
      .map((standing) => ({ teamId: standing.teamId, seed: standing.rank }));
    return entrantsFromSeeds([
      ...playing.map((side) => ({ teamId: side.teamId as string, seed: side.seed ?? 99 })),
      ...byes,
    ]);
  }

  const count = args.numPlayoffTeams && args.numPlayoffTeams >= 2 ? args.numPlayoffTeams : FALLBACK_PLAYOFF_TEAMS;
  return entrantsFromSeeds(ordered.slice(0, count).map((standing) => ({ teamId: standing.teamId, seed: standing.rank })));
}

/** Consolation pool: games Yahoo already scheduled, else the seeds between the field and the Toilet Bowl. */
export function consolationPool(args: {
  games: BracketGame[];
  standings: TeamStanding[];
  startWeek: number;
  championshipSize: number;
}): Entrant[] {
  const { games, standings, startWeek, championshipSize } = args;
  const startGames = games.filter((game) => game.week === startWeek);
  if (startGames.length) {
    return entrantsFromSeeds(
      startGames.flatMap((game) => [game.top, game.bottom]).filter((side) => side.teamId)
        .map((side) => ({ teamId: side.teamId as string, seed: side.seed ?? 99 })),
    );
  }
  return entrantsFromSeeds(
    sortedStandings(standings)
      .filter((standing) => standing.rank > championshipSize && standing.rank <= LAST_NON_TOILET_SEED)
      .map((standing) => ({ teamId: standing.teamId, seed: standing.rank })),
  );
}

/* ------------------------------------------------------------------ */
/* Team week stats (scores + projections from rosters)                 */
/* ------------------------------------------------------------------ */

export interface TeamWeekStats {
  score: number;
  projection?: number;
  projectionLabel?: string;
  status: MatchupStatus;
}

type RosterHistory = Record<string, Record<string, PlayerScore[]>>;

function starters(players: PlayerScore[] | undefined): PlayerScore[] {
  return (players ?? []).filter((player) => player.isStarter);
}

function historicalPlayerAverage(playerId: string, position: string | undefined, beforeWeek: number, rosterHistory: RosterHistory): number | undefined {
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

export function createTeamWeekStats(args: {
  league: Pick<League, "currentWeek">;
  matchups: Matchup[];
  rosters: Record<string, PlayerScore[]>;
  rosterHistory: RosterHistory;
}): (week: number, teamId: string) => TeamWeekStats {
  const { league, matchups, rosters, rosterHistory } = args;
  return (week, teamId) => {
    const players = starters(rosterHistory[String(week)]?.[teamId] ?? (week === league.currentWeek ? rosters[teamId] : undefined));
    if (players.length) {
      const score = players.reduce((sum, player) => sum + player.points, 0);
      const values = players.map((player) => {
        if (player.projectedPoints !== undefined) return { value: player.projectedPoints, source: "Yahoo proj" };
        if (player.gameStatus === "bye" || player.gameStatus === "final") return { value: player.points, source: "est." };
        const average = historicalPlayerAverage(player.playerId, player.actualPosition ?? player.slot, week, rosterHistory);
        if (average !== undefined) return { value: Math.max(player.points, average), source: "est." };
        if (player.points > 0) return { value: player.points, source: "est." };
        return null;
      });
      const complete = values.every((value) => value !== null);
      const projection = complete ? values.reduce((sum, value) => sum + (value?.value ?? 0), 0) : undefined;
      const projectionLabel = projection === undefined ? undefined : values.every((value) => value?.source === "Yahoo proj") ? "Yahoo proj" : "est.";
      return { score, projection, projectionLabel, status: rosterStatus(week, league.currentWeek, players) };
    }
    const yahoo = matchups.find((matchup) => matchup.week === week && (matchup.home.teamId === teamId || matchup.away.teamId === teamId));
    if (yahoo) {
      const side = yahoo.home.teamId === teamId ? yahoo.home : yahoo.away;
      return { score: side.score, projection: side.projectedScore, projectionLabel: "Yahoo proj", status: yahoo.status };
    }
    return { score: 0, status: week < league.currentWeek ? "final" : "upcoming" };
  };
}

/* ------------------------------------------------------------------ */
/* Toilet Bowl (2026_Playoff_Scenarios.pdf)                            */
/* ------------------------------------------------------------------ */
/*
 * General: 9th/10th need one win to be safe; 11th/12th need two (except S1).
 *
 * Week 1:  9 v 12   and   10 v 11
 *
 * S1  (9 and 10 win):   Wk2 11 v 12 -> loser is last. No Week 3.
 * S2/3 (everything else): Wk2 9 v 11 and 10 v 12 -> winners safe,
 *                         Wk3 the two Week 2 losers -> loser is last.
 * S4  (12 and 10 win): 12 gets a Week 2 bye. Wk2 9 v 11 -> winner safe,
 *                      loser plays 12 in Wk3 -> loser is last.
 */

export type ToiletScenario = "scenario1" | "scenario23" | "scenario4";

export const SCENARIO_LABELS: Record<ToiletScenario, string> = {
  scenario1: "Scenario 1",
  scenario23: "Scenarios 2/3",
  scenario4: "Scenario 4",
};

export function classifyToiletScenario(week1TopGameWinnerSeed: number, week1BottomGameWinnerSeed: number): ToiletScenario {
  if (week1TopGameWinnerSeed === 9 && week1BottomGameWinnerSeed === 10) return "scenario1";
  if (week1TopGameWinnerSeed === 12 && week1BottomGameWinnerSeed === 10) return "scenario4";
  return "scenario23";
}

type TeamRef = { seed: number } | { teamId: string } | { label: string; sourceId?: string };

export interface ToiletRound {
  week: number;
  title: string;
  games: BracketGame[];
  byes: Bye[];
  note?: string;
}

export type SeedTone = "safe" | "risk" | "last" | "neutral";

export interface ToiletBowl {
  scenario: ToiletScenario | null;
  scenarioConfirmed: boolean;
  rounds: [ToiletRound, ToiletRound, ToiletRound];
  seedStatus: Map<number, { label: string; tone: SeedTone }>;
}

export function buildToiletBowl(args: {
  seedIds: Map<number, string>;
  startWeek: number;
  stats: (week: number, teamId: string) => TeamWeekStats;
}): ToiletBowl {
  const { seedIds, startWeek, stats } = args;
  const week1 = startWeek;
  const week2 = startWeek + 1;
  const week3 = startWeek + 2;
  const seedOfTeam = new Map([...seedIds.entries()].map(([seed, teamId]) => [teamId, seed]));

  const resolve = (week: number, ref: TeamRef): { side: GameSide; stats?: TeamWeekStats } => {
    const teamId = "seed" in ref ? seedIds.get(ref.seed) ?? null : "teamId" in ref ? ref.teamId : null;
    if (!teamId) {
      return {
        side: {
          teamId: null,
          label: "label" in ref ? ref.label : `#${(ref as { seed: number }).seed} seed`,
          sourceId: "sourceId" in ref ? ref.sourceId : undefined,
          seed: "seed" in ref ? ref.seed : undefined,
        },
      };
    }
    const teamStats = stats(week, teamId);
    return {
      side: { teamId, seed: seedOfTeam.get(teamId), score: teamStats.score, projection: teamStats.projection, projectionLabel: teamStats.projectionLabel },
      stats: teamStats,
    };
  };

  const makeGame = (
    week: number,
    key: string,
    label: string,
    topRef: TeamRef,
    bottomRef: TeamRef,
    rules: { stakes: string; win: Outcome; lose: Outcome },
  ): BracketGame => {
    const top = resolve(week, topRef);
    const bottom = resolve(week, bottomRef);
    const known = top.stats && bottom.stats;
    const status = known ? combineStatus([top.stats!.status, bottom.stats!.status]) : "upcoming";
    const base: BracketGame = {
      id: `toilet-${week}-${key}`,
      week,
      label,
      status,
      top: top.side,
      bottom: bottom.side,
      winnerTeamId: null,
      projectedWinnerTeamId: null,
      isProjectedMatchup: !known,
      stakes: rules.stakes,
    };
    const game = withDerived(base);
    const win = advancer(game);
    // Round 1 has no safe/last outcomes yet (Scenarios 2/3 reset the win count).
    if (!win || rules.win === rules.lose) return game;
    const topWins = win.teamId === game.top.teamId;
    const winner = { kind: rules.win, projected: win.projected };
    const loser = { kind: rules.lose, projected: win.projected };
    return { ...game, top: { ...game.top, outcome: topWins ? winner : loser }, bottom: { ...game.bottom, outcome: topWins ? loser : winner } };
  };

  const empty = (week: number, title: string, note?: string): ToiletRound => ({ week, title, games: [], byes: [], note });

  const w1a = makeGame(week1, "9v12", "9th vs 12th seed", { seed: 9 }, { seed: 12 }, { stakes: "Round 1 · winner moves on", win: "advances", lose: "advances" });
  const w1b = makeGame(week1, "10v11", "10th vs 11th seed", { seed: 10 }, { seed: 11 }, { stakes: "Round 1 · winner moves on", win: "advances", lose: "advances" });
  // Week 1 winners advance; nobody is "safe" yet because Scenarios 2/3 reset the count.
  const rounds: ToiletBowl["rounds"] = [
    { week: week1, title: "Opening games", games: [w1a, w1b], byes: [] },
    empty(week2, "Safety / elimination"),
    empty(week3, "Last-place game"),
  ];

  const win1 = advancer(w1a);
  const win2 = advancer(w1b);
  const scenarioConfirmed = Boolean(actualWinnerId(w1a) && actualWinnerId(w1b));
  const scenario = win1 && win2
    ? classifyToiletScenario(seedOfTeam.get(win1.teamId) ?? 0, seedOfTeam.get(win2.teamId) ?? 0)
    : null;

  const slot = (game: BracketGame, which: "winner" | "loser"): TeamRef => {
    const result = which === "winner" ? advancer(game) : loserOf(game);
    return result ? { teamId: result.teamId } : { label: `${which === "winner" ? "Winner" : "Loser"} of ${game.label}`, sourceId: game.id };
  };

  if (scenario === "scenario1") {
    const decider = makeGame(week2, "11v12", "Last-place decider", { seed: 11 }, { seed: 12 }, { stakes: "Loser finishes in last place", win: "safe", lose: "last" });
    rounds[1] = { week: week2, title: "Last-place decider", games: [decider], byes: [], note: "9th and 10th seeds are already safe." };
    rounds[2] = empty(week3, "No Week 3 game", "Scenario 1 ends in Week 2.");
  } else if (scenario === "scenario4") {
    const safety = makeGame(week2, "9v11", "Safety game", { seed: 9 }, { seed: 11 }, { stakes: "Winner is safe · loser plays 12th seed in Week 3", win: "safe", lose: "advances" });
    rounds[1] = {
      week: week2,
      title: "Safety game",
      games: [safety],
      byes: [{ teamId: seedIds.get(12) ?? null, label: "#12 seed", seed: 12, note: "Week 2 bye · not safe yet" }],
    };
    const decider = makeGame(week3, "12vL", "Last-place decider", { seed: 12 }, slot(safety, "loser"), { stakes: "Loser finishes in last place", win: "safe", lose: "last" });
    rounds[2] = { week: week3, title: "Last-place decider", games: [decider], byes: [] };
  } else if (scenario === "scenario23") {
    const g1 = makeGame(week2, "9v11", "Safety game 1", { seed: 9 }, { seed: 11 }, { stakes: "Winner is safe · loser advances", win: "safe", lose: "advances" });
    const g2 = makeGame(week2, "10v12", "Safety game 2", { seed: 10 }, { seed: 12 }, { stakes: "Winner is safe · loser advances", win: "safe", lose: "advances" });
    rounds[1] = { week: week2, title: "Safety games", games: [g1, g2], byes: [] };
    const decider = makeGame(week3, "L1vL2", "Last-place decider", slot(g1, "loser"), slot(g2, "loser"), { stakes: "Loser finishes in last place", win: "safe", lose: "last" });
    rounds[2] = { week: week3, title: "Last-place decider", games: [decider], byes: [] };
  }

  /* Seed chips */
  const seedStatus = new Map<number, { label: string; tone: SeedTone }>();
  const prefix = scenarioConfirmed ? "" : "Proj. ";
  for (const seed of TOILET_SEEDS) {
    if (!scenario) {
      seedStatus.set(seed, seed <= 10 ? { label: "Needs 1 win", tone: "risk" } : { label: "Needs 2 wins", tone: "risk" });
    } else if (scenario === "scenario1") {
      seedStatus.set(seed, seed <= 10 ? { label: `${prefix}Safe`, tone: "safe" } : { label: `${prefix}Last-place game`, tone: "risk" });
    } else if (scenario === "scenario4") {
      seedStatus.set(seed, seed === 10
        ? { label: `${prefix}Safe`, tone: "safe" }
        : seed === 12 ? { label: `${prefix}Bye · needs 1 win`, tone: "risk" } : { label: `${prefix}Safety game`, tone: "risk" });
    } else {
      seedStatus.set(seed, { label: `${prefix}Week 2 decides`, tone: "risk" });
    }
  }
  // Real (final) results override projections.
  for (const round of rounds) {
    for (const game of round.games) {
      for (const side of [game.top, game.bottom]) {
        if (!side.teamId || game.status !== "final" || !side.outcome || side.outcome.projected) continue;
        const seed = seedOfTeam.get(side.teamId);
        if (seed === undefined) continue;
        if (side.outcome.kind === "safe") seedStatus.set(seed, { label: "Safe", tone: "safe" });
        if (side.outcome.kind === "last") seedStatus.set(seed, { label: "Last place", tone: "last" });
      }
    }
  }

  return { scenario, scenarioConfirmed, rounds, seedStatus };
}

/* ------------------------------------------------------------------ */
/* Connectors between rounds                                           */
/* ------------------------------------------------------------------ */

export interface BracketLink {
  from: string;
  to: string;
  /** Dashed when the target matchup is inferred rather than published by Yahoo. */
  projected: boolean;
}

export function byeNodeId(week: number, bye: Bye): string {
  return `bye:${week}:${bye.teamId ?? bye.label}`;
}

/**
 * Links every slot in a round to the game/bye in the previous round that
 * feeds it: by team when the team is known, by sourceId when it is still a
 * placeholder. This follows reseeding and byes instead of assuming game N
 * feeds game N/2.
 */
export function buildLinks(rounds: { week: number; games: BracketGame[]; byes: Bye[] }[]): BracketLink[] {
  const links: BracketLink[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < rounds.length; i++) {
    const prev = rounds[i - 1];
    const cur = rounds[i];
    const prevNodes = [
      ...prev.games.map((game) => ({ id: game.id, teams: [game.top.teamId, game.bottom.teamId] })),
      ...prev.byes.map((bye) => ({ id: byeNodeId(prev.week, bye), teams: [bye.teamId] })),
    ];
    const targets = [
      ...cur.games.map((game) => ({ id: game.id, sides: [game.top, game.bottom], projected: game.isProjectedMatchup })),
      ...cur.byes.map((bye) => ({ id: byeNodeId(cur.week, bye), sides: [{ teamId: bye.teamId } as GameSide], projected: false })),
    ];
    for (const target of targets) {
      for (const side of target.sides) {
        const source = side.teamId
          ? prevNodes.find((node) => node.teams.includes(side.teamId))
          : prevNodes.find((node) => node.id === side.sourceId);
        if (!source) continue;
        const key = `${source.id}>${target.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        links.push({ from: source.id, to: target.id, projected: target.projected });
      }
    }
  }
  return links;
}
