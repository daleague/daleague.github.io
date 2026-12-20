import { describe, expect, it } from "vitest";
import type { Matchup, TeamStanding } from "@/types/league";
import {
  buildBracket,
  buildToiletBowl,
  buildLinks,
  byeNodeId,
  byesFor,
  championshipPool,
  bracketGames,
  seedMap,
  type TeamWeekStats,
} from "./playoffs";

const standings: TeamStanding[] = Array.from({ length: 12 }, (_, i) => ({
  teamId: `t${i + 1}`,
  rank: i + 1,
  wins: 12 - i,
  losses: i,
  ties: 0,
  pointsFor: 1500 - i * 10,
  pointsAgainst: 1400,
  winPct: (12 - i) / 12,
  streak: { type: "W", count: 1 },
  playoffStatus: "unknown",
}));
const seeds = seedMap(standings);

function matchup(week: number, home: string, away: string, opts: Partial<Matchup> & { homeProb?: number } = {}): Matchup {
  const homeProb = opts.homeProb ?? 0.5;
  return {
    matchupId: `2026-${week}-${home}-${away}`,
    season: 2026,
    week,
    status: opts.status ?? "upcoming",
    home: { teamId: home, score: 0, winProbability: homeProb, players: [] },
    away: { teamId: away, score: 0, winProbability: 1 - homeProb, players: [] },
    winnerTeamId: null,
    isPlayoffs: true,
    playoffRound: "playoffs",
  };
}

describe("byesFor", () => {
  it("gives seeds a bye only when the field is not a power of two", () => {
    expect([4, 5, 6, 7, 8].map(byesFor)).toEqual([0, 3, 2, 1, 0]);
  });
});

describe("championship bracket", () => {
  // 6-team field: 3v6 and 4v5 in Week 15, seeds 1 and 2 on bye.
  const yahoo = [
    matchup(15, "t3", "t6", { homeProb: 0.7 }), // 3 favoured
    matchup(15, "t4", "t5", { homeProb: 0.3 }), // 5 favoured
  ];

  it("runs Week 15 -> Week 16 semifinals -> Week 17 championship using projected winners", () => {
    const games = bracketGames(yahoo, "championship", seeds);
    const all = new Set(yahoo.flatMap((m) => [m.home.teamId, m.away.teamId]));
    const pool = championshipPool({ games, allStartWeekTeamIds: all, standings, startWeek: 15 });
    expect(pool.map((e) => e.seed)).toEqual([1, 2, 3, 4, 5, 6]);

    const rounds = buildBracket({ pool, games, startWeek: 15, rounds: 3, finalName: "Championship", prefix: "c", seeds });
    expect(rounds.map((r) => [r.week, r.name])).toEqual([[15, "Round 1"], [16, "Semifinals"], [17, "Championship"]]);
    expect(rounds[0].byes.map((b) => b.seed)).toEqual([1, 2]);

    // Week 16: best remaining seed plays the lowest remaining seed.
    const semis = rounds[1].games.map((g) => [g.top.teamId, g.bottom.teamId]);
    expect(semis).toEqual([["t1", "t5"], ["t2", "t3"]]);
    expect(rounds[1].games[0].bottom.projectedAdvance).toBe(true);
    expect(rounds[1].games.every((g) => g.week === 16 && g.isProjectedMatchup)).toBe(true);

    // Week 17 is the championship, not Week 16.
    expect(rounds[2].games).toHaveLength(1);
    expect(rounds[2].games[0].week).toBe(17);
    expect(rounds[2].games[0].top.teamId).toBeNull(); // winners unknown until semifinal projections exist
  });

  it("prefers Yahoo's real Week 16 matchups once published", () => {
    const real = [...yahoo, matchup(16, "t1", "t3"), matchup(16, "t2", "t4")];
    const games = bracketGames(real, "championship", seeds);
    const all = new Set(yahoo.flatMap((m) => [m.home.teamId, m.away.teamId]));
    const pool = championshipPool({ games, allStartWeekTeamIds: all, standings, startWeek: 15 });
    const rounds = buildBracket({ pool, games, startWeek: 15, rounds: 3, finalName: "Championship", prefix: "c", seeds });
    expect(rounds[1].games.map((g) => g.isProjectedMatchup)).toEqual([false, false]);
    expect(rounds[1].games.map((g) => [g.top.teamId, g.bottom.teamId])).toEqual([["t1", "t3"], ["t2", "t4"]]);
  });

  it("builds a projected bracket from standings before any playoff games exist", () => {
    const pool = championshipPool({ games: [], allStartWeekTeamIds: new Set(), standings, startWeek: 15, numPlayoffTeams: 6 });
    const rounds = buildBracket({ pool, games: [], startWeek: 15, rounds: 3, finalName: "Championship", prefix: "c", seeds });
    expect(rounds[0].byes.map((b) => b.seed)).toEqual([1, 2]);
    expect(rounds[0].games.map((g) => [g.top.seed, g.bottom.seed])).toEqual([[3, 6], [4, 5]]);
    expect(rounds[2].name).toBe("Championship");
  });

  it("keeps Toilet Bowl teams out of the consolation bracket", () => {
    const m = [{ ...matchup(15, "t9", "t12"), playoffRound: "consolation" }, { ...matchup(15, "t7", "t8"), playoffRound: "consolation" }];
    const games = bracketGames(m, "consolation", seeds, new Set([9, 10, 11, 12]));
    expect(games).toHaveLength(1);
    expect(games[0].top.seed).toBe(7);
  });
});

describe("toilet bowl scenarios (2026_Playoff_Scenarios.pdf)", () => {
  const seedIds = new Map([[9, "t9"], [10, "t10"], [11, "t11"], [12, "t12"]]);
  // scores[week][team]; everything missing is "upcoming".
  const make = (scores: Record<number, Record<string, number>>) => (week: number, teamId: string): TeamWeekStats => {
    const score = scores[week]?.[teamId];
    return score === undefined ? { score: 0, status: "upcoming" } : { score, status: "final" };
  };
  const ids = (round: { games: { top: { teamId: string | null }; bottom: { teamId: string | null } }[] }) =>
    round.games.map((g) => [g.top.teamId, g.bottom.teamId]);

  it("Scenario 1: 9 and 10 win -> 11 v 12 in Week 2, loser is last, no Week 3", () => {
    const bowl = buildToiletBowl({ seedIds, startWeek: 15, stats: make({ 15: { t9: 100, t12: 90, t10: 100, t11: 90 } }) });
    expect(bowl.scenario).toBe("scenario1");
    expect(bowl.scenarioConfirmed).toBe(true);
    expect(ids(bowl.rounds[1])).toEqual([["t11", "t12"]]);
    expect(bowl.rounds[2].games).toHaveLength(0);
    expect(bowl.seedStatus.get(9)?.tone).toBe("safe");
    expect(bowl.seedStatus.get(10)?.tone).toBe("safe");
  });

  it("Scenario 4: 12 and 10 win -> 12 bye in Week 2, 9 v 11, loser meets 12 in Week 3", () => {
    const bowl = buildToiletBowl({
      seedIds,
      startWeek: 15,
      stats: make({ 15: { t9: 80, t12: 90, t10: 100, t11: 90 }, 16: { t9: 100, t11: 90 } }),
    });
    expect(bowl.scenario).toBe("scenario4");
    expect(ids(bowl.rounds[1])).toEqual([["t9", "t11"]]);
    expect(bowl.rounds[1].byes[0].teamId).toBe("t12");
    // 9 beat 11 in Week 2 -> 11 advances to face 12 in Week 3.
    expect(ids(bowl.rounds[2])).toEqual([["t12", "t11"]]);
    expect(bowl.seedStatus.get(9)?.label).toBe("Safe");
    expect(bowl.seedStatus.get(10)?.label).toContain("Safe");
  });

  it("Scenarios 2/3: any other result -> 9v11 and 10v12, the two losers meet in Week 3", () => {
    for (const week1 of [
      { t9: 100, t12: 90, t10: 80, t11: 90 }, // 9 and 11 win
      { t9: 80, t12: 90, t10: 80, t11: 90 }, // 12 and 11 win
    ]) {
      const bowl = buildToiletBowl({
        seedIds,
        startWeek: 15,
        stats: make({ 15: week1, 16: { t9: 100, t11: 90, t10: 70, t12: 90 } }),
      });
      expect(bowl.scenario).toBe("scenario23");
      expect(ids(bowl.rounds[1])).toEqual([["t9", "t11"], ["t10", "t12"]]);
      // Week 2 losers: 11 (lost to 9) and 10 (lost to 12).
      expect(ids(bowl.rounds[2])).toEqual([["t11", "t10"]]);
    }
  });

  it("stays unresolved (conditional paths) until Week 1 can be projected", () => {
    const bowl = buildToiletBowl({ seedIds, startWeek: 15, stats: make({}) });
    expect(bowl.scenario).toBeNull();
    expect(bowl.rounds[1].games).toHaveLength(0);
    expect(bowl.seedStatus.get(9)?.label).toBe("Needs 1 win");
    expect(bowl.seedStatus.get(12)?.label).toBe("Needs 2 wins");
  });
});

describe("bracket connectors", () => {
  it("links each slot to the game or bye that feeds it (7-team field, 1 bye)", () => {
    const yahoo = [
      matchup(15, "t2", "t7", { homeProb: 0.2 }),
      matchup(15, "t3", "t6", { homeProb: 0.7 }),
      matchup(15, "t4", "t5", { homeProb: 0.3 }),
    ];
    const games = bracketGames(yahoo, "championship", seeds);
    const all = new Set(yahoo.flatMap((m) => [m.home.teamId, m.away.teamId]));
    const pool = championshipPool({ games, allStartWeekTeamIds: all, standings, startWeek: 15 });
    const rounds = buildBracket({ pool, games, startWeek: 15, rounds: 3, finalName: "Championship", prefix: "c", seeds });
    expect(rounds[0].byes.map((b) => b.seed)).toEqual([1]);

    const links = buildLinks(rounds);
    const bye = byeNodeId(15, rounds[0].byes[0]);
    const [r1a, r1b, r1c] = rounds[0].games.map((g) => g.id);
    const [s1, s2] = rounds[1].games.map((g) => g.id);
    const final = rounds[2].games[0].id;
    const pairs = links.map((l) => `${l.from}>${l.to}`);
    // 1 (bye) and the 2v7 winner (7) meet; 3 and 5 meet.
    expect(pairs).toContain(`${bye}>${s1}`);
    expect(pairs).toContain(`${r1a}>${s1}`);
    expect(pairs).toContain(`${r1b}>${s2}`);
    expect(pairs).toContain(`${r1c}>${s2}`);
    // Both semifinals feed the championship via placeholders.
    expect(pairs).toContain(`${s1}>${final}`);
    expect(pairs).toContain(`${s2}>${final}`);
    expect(links).toHaveLength(6);
    expect(links.every((l) => l.projected)).toBe(true);
  });
});
