import { describe, expect, it } from "vitest";
import { validateNewsletterFacts } from "./validation.js";

function contextFor(player: {
  name: string;
  nflTeamAbbreviation?: string | null;
  nflOpponentAbbreviation?: string | null;
  isRookieForSeason?: boolean;
  benchOnly?: boolean;
}) {
  return {
    season: 2026,
    previousWeek: {
      matchups: [
        {
          home: {
            players: [
              {
                name: player.name,
                nflTeamAbbreviation: player.nflTeamAbbreviation ?? null,
                nflOpponentAbbreviation: player.nflOpponentAbbreviation ?? null,
                isRookieForSeason: player.isRookieForSeason === true,
              },
            ],
            teamName: "Test Team",
            benchOnlyHighlights: player.benchOnly ? [{ name: player.name }] : [],
          },
        },
      ],
    },
  };
}

describe("validateNewsletterFacts", () => {
  it("catches a player's own NFL team being described as the opponent", () => {
    const issues = validateNewsletterFacts(
      "Sydaddy left Trevor Lawrence on the bench to score 36.34 points against Jax.",
      contextFor({ name: "Trevor Lawrence", nflTeamAbbreviation: "Jax" }),
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain("Trevor Lawrence");
    expect(issues[0]).toContain("not their opponent");
  });

  it("recognizes the full name and nickname of the player's own NFL team", () => {
    const issues = validateNewsletterFacts(
      "Trevor Lawrence erupted for 36.34 against the Jacksonville Jaguars.",
      contextFor({ name: "Trevor Lawrence", nflTeamAbbreviation: "Jax" }),
    );
    expect(issues.some((issue) => issue.includes("not their opponent"))).toBe(true);
  });

  it("does not flag a different team as the opponent", () => {
    const issues = validateNewsletterFacts(
      "Trevor Lawrence erupted for 36.34 against the Rams.",
      contextFor({ name: "Trevor Lawrence", nflTeamAbbreviation: "Jax" }),
    );
    expect(issues).toHaveLength(0);
  });

  it("rejects stale or unsupported current-season rookie labels", () => {
    const issues = validateNewsletterFacts(
      "Rookie running back Cam Skattebo was held scoreless.",
      contextFor({ name: "Cam Skattebo", nflTeamAbbreviation: "NYG", isRookieForSeason: false }),
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain("not explicitly confirm");
  });

  it("allows a rookie label only when current-season data explicitly confirms it", () => {
    const issues = validateNewsletterFacts(
      "Rookie running back Cam Skattebo was held scoreless.",
      contextFor({ name: "Cam Skattebo", nflTeamAbbreviation: "NYG", isRookieForSeason: true }),
    );
    expect(issues).toHaveLength(0);
  });

  it("rejects an unqualified bench player's points being described as a contribution", () => {
    const issues = validateNewsletterFacts(
      "Tyler Allgeier's 16.1-point contribution off the bench helped Muslim McCaffrey.",
      contextFor({ name: "Tyler Allgeier", benchOnly: true }),
    );
    expect(issues.some((issue) => issue.includes("bench-only player"))).toBe(true);
  });

  it("rejects a bench player's points being credited to a win", () => {
    const issues = validateNewsletterFacts(
      "Rhamondre Stevenson exploded for 40 points in Ja'MarrIca's win.",
      contextFor({ name: "Rhamondre Stevenson", benchOnly: true }),
    );
    expect(issues.some((issue) => issue.includes("bench-only player"))).toBe(true);
  });

  it("rejects praising a manager for keeping a high scorer on the bench", () => {
    const issues = validateNewsletterFacts(
      "Slap City wisely kept Kyle Monangai's 15.4 points on the bench.",
      contextFor({ name: "Kyle Monangai", benchOnly: true }),
    );
    expect(issues.some((issue) => issue.includes("bench-only player"))).toBe(true);
  });

  it("allows a bench player to be mentioned as unused points that did not count", () => {
    const issues = validateNewsletterFacts(
      "Tyler Allgeier's 16.1 points stayed on the bench and did not count toward the official 103.06.",
      contextFor({ name: "Tyler Allgeier", benchOnly: true }),
    );
    expect(issues).toHaveLength(0);
  });

  it("does not confuse a generic rookie mistake with a player's rookie status", () => {
    const issues = validateNewsletterFacts(
      "A rookie mistake left Trevor Lawrence's 36.34 points on the bench.",
      contextFor({ name: "Trevor Lawrence", nflTeamAbbreviation: "Jax" }),
    );
    expect(issues).toHaveLength(0);
  });
});
