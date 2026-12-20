import { useMemo } from "react";
import { useOutletContext } from "react-router-dom";
import type { LeagueBundle } from "@/hooks/useLeagueData";
import type { Matchup, Team } from "@/types/league";
import { TeamBadge } from "@/components/TeamBadge";
import { teamById } from "@/lib/teams";

type BracketKind = "championship" | "consolation" | "toilet";

const BRACKETS: { id: BracketKind; title: string; subtitle: string }[] = [
  { id: "championship", title: "Championship", subtitle: "The title race" },
  { id: "consolation", title: "Consolation Bracket", subtitle: "The middle of the pack" },
  { id: "toilet", title: "Toilet Bowl", subtitle: "Avoid last place" },
];

function classifyRound(round: string | null | undefined): BracketKind | null {
  const value = (round ?? "").toLowerCase();
  if (value.includes("toilet") || value.includes("last")) return "toilet";
  if (value.includes("consolation") || value.includes("loser") || value.includes("placement")) return "consolation";
  if (value.includes("champ") || value.includes("winner") || value.includes("semi") || value.includes("final")) return "championship";
  return null;
}

function projectedWinner(matchup: Matchup): string | null {
  if (matchup.status === "final") return matchup.winnerTeamId;
  const homeProbability = matchup.home.winProbability;
  const awayProbability = matchup.away.winProbability;
  if (homeProbability !== undefined && awayProbability !== undefined && homeProbability !== awayProbability) {
    return homeProbability > awayProbability ? matchup.home.teamId : matchup.away.teamId;
  }
  const homeProjection = matchup.home.projectedScore;
  const awayProjection = matchup.away.projectedScore;
  if (homeProjection !== undefined && awayProjection !== undefined && homeProjection !== awayProjection) {
    return homeProjection > awayProjection ? matchup.home.teamId : matchup.away.teamId;
  }
  return null;
}

function MatchupTile({ matchup, teams }: { matchup: Matchup; teams: Team[] }) {
  const predicted = projectedWinner(matchup);
  const home = teamById(teams, matchup.home.teamId);
  const away = teamById(teams, matchup.away.teamId);
  const final = matchup.status === "final";

  return (
    <div className="rounded-xl border border-hairline bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">
          {matchup.playoffRound || `Week ${matchup.week}`}
        </span>
        <span className={`rounded-full px-2 py-1 font-display text-[10px] font-semibold tracking-wider ${final ? "bg-card-raised text-muted" : matchup.status === "live" ? "bg-live/15 text-live" : "bg-gold/10 text-gold"}`}>
          {final ? "FINAL" : matchup.status === "live" ? "LIVE" : "UPCOMING"}
        </span>
      </div>
      <div className="space-y-3">
        <BracketTeam team={away} score={matchup.away.score} projection={matchup.away.projectedScore} isProjected={predicted === matchup.away.teamId && !final} isWinner={final && matchup.winnerTeamId === matchup.away.teamId} />
        <div className="border-t border-hairline/70" />
        <BracketTeam team={home} score={matchup.home.score} projection={matchup.home.projectedScore} isProjected={predicted === matchup.home.teamId && !final} isWinner={final && matchup.winnerTeamId === matchup.home.teamId} />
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

export function Playoffs() {
  const { league, teams, standings, matchups } = useOutletContext<LeagueBundle>();
  const currentMatchups = useMemo(
    () => matchups.filter((matchup) => matchup.week === league.currentWeek),
    [matchups, league.currentWeek],
  );
  const rankByTeam = useMemo(() => new Map(standings.map((standing) => [standing.teamId, standing.rank])), [standings]);

  const grouped = useMemo(() => {
    const result: Record<BracketKind, Matchup[]> = { championship: [], consolation: [], toilet: [] };
    for (const matchup of currentMatchups) {
      const explicit = classifyRound(matchup.playoffRound);
      const homeRank = rankByTeam.get(matchup.home.teamId);
      const awayRank = rankByTeam.get(matchup.away.teamId);
      const inferred: BracketKind | null =
        homeRank === undefined || awayRank === undefined ? null :
        homeRank <= 4 && awayRank <= 4 ? "championship" :
        homeRank >= 5 && homeRank <= 8 && awayRank >= 5 && awayRank <= 8 ? "consolation" :
        homeRank >= 9 && homeRank <= 12 && awayRank >= 9 && awayRank <= 12 ? "toilet" : null;
      const bracket = inferred ?? explicit;
      if (bracket) result[bracket].push(matchup);
    }
    return result;
  }, [currentMatchups, rankByTeam]);

  const toiletSeeds = [...standings]
    .filter((standing) => standing.rank >= 9 && standing.rank <= 12)
    .sort((a, b) => a.rank - b.rank);

  return (
    <div className="space-y-8">
      <header>
        <p className="font-display text-xs font-semibold tracking-[0.3em] text-faint">{league.season} SEASON</p>
        <h1 className="mt-1 font-display text-4xl font-semibold text-ink">Playoffs</h1>
        <p className="mt-2 text-sm text-muted">Week {league.currentWeek} matchups across all three brackets.</p>
        <p className="mt-3 text-xs text-faint">🔥 marks the projected winner, using Yahoo win probability when available and projected points as a fallback.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        {BRACKETS.map((bracket) => (
          <section key={bracket.id} className={`space-y-3 ${bracket.id === "toilet" ? "lg:col-span-2" : ""}`}>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-ink">{bracket.title}</h2>
                <p className="text-xs text-muted">{bracket.subtitle}</p>
              </div>
              <span className="font-mono text-xs text-faint">{grouped[bracket.id].length} matchup{grouped[bracket.id].length === 1 ? "" : "s"}</span>
            </div>

            {grouped[bracket.id].length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {grouped[bracket.id].map((matchup) => <MatchupTile key={matchup.matchupId} matchup={matchup} teams={teams} />)}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-hairline bg-card/40 p-5 text-sm text-muted">
                No Week {league.currentWeek} matchups are available for this bracket yet.
              </div>
            )}

            {bracket.id === "toilet" && (
              <div className="rounded-xl border border-hairline bg-card/50 p-4">
                <h3 className="font-display text-xs font-semibold tracking-[0.2em] text-faint">TOILET BOWL SEEDS</h3>
                {toiletSeeds.length > 0 ? (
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
                ) : (
                  <p className="mt-2 text-sm text-muted">Seeds 9–12 will appear when standings are available.</p>
                )}
                <div className="mt-4 space-y-1 text-xs leading-relaxed text-muted">
                  <p>9th and 10th seeds need one win to be safe.</p>
                  <p>11th and 12th seeds need two wins, except in Scenario 1.</p>
                  <p>In Scenarios 2–4, one win from Week 2 onward means safety. If the 12th and 10th seeds both win Week 1, the 12th seed receives a Week 2 bye.</p>
                </div>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
