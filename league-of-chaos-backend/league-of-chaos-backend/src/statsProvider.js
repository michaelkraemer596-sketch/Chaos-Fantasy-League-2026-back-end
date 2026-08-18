const axios = require('axios');

/**
 * Every provider implements: async getWeeklyStatLines(week) -> Map(externalId|name+team -> statLine)
 * statLine matches the shape documented at the top of scoring.js.
 *
 * Swap providers by setting STATS_PROVIDER in .env. Add new providers by
 * implementing the same interface and registering them below.
 */

// ---------------------------------------------------------------------------
// MOCK PROVIDER — no API key needed. Generates plausible-but-fake stat lines
// so you can test drafting, scoring, and the Dice Roll automation end to end
// before wiring up a real feed (or before the season starts).
// ---------------------------------------------------------------------------
class MockProvider {
  async getWeeklyStatLines(week, players) {
    const lines = new Map();
    for (const p of players) {
      lines.set(p.id, this._mockLineFor(p.pos));
    }
    return lines;
  }

  _mockLineFor(pos) {
    const r = (min, max) => Math.round(Math.random() * (max - min) + min);
    switch (pos) {
      case 'QB':
        return {
          completions: r(14, 30), incompletions: r(6, 14), passing1stDowns: r(8, 16),
          passingYards: r(150, 340), passingTDs: r(0, 4), interceptionsThrown: r(0, 2),
          pickSixThrown: Math.random() < 0.05 ? 1 : 0, sacksTaken: r(0, 4),
          rushingYards: r(0, 25), rushingTDs: Math.random() < 0.1 ? 1 : 0, rushing1stDowns: r(0, 1),
          fumbles: Math.random() < 0.1 ? 1 : 0, fumblesLost: 0,
          longTDs: Math.random() < 0.15 ? [{ type: 'passing', yards: r(40, 65) }] : [],
          qbTackle: Math.random() < 0.01
        };
      case 'RB':
        return {
          rushingYards: r(20, 130), rushingTDs: r(0, 2), rushing1stDowns: r(2, 8),
          receptions: r(0, 6), receivingYards: r(0, 60), receivingTDs: Math.random() < 0.15 ? 1 : 0,
          receiving1stDowns: r(0, 3), receptionLengths: this._catchLengths(r(0, 6)),
          fumbles: Math.random() < 0.08 ? 1 : 0, fumblesLost: Math.random() < 0.04 ? 1 : 0,
          longTDs: Math.random() < 0.1 ? [{ type: 'rushing', yards: r(40, 70) }] : []
        };
      case 'WR':
        return {
          receptions: r(2, 10), receivingYards: r(20, 140), receivingTDs: r(0, 2),
          receiving1stDowns: r(1, 6), receptionLengths: this._catchLengths(r(2, 10)),
          rushingYards: Math.random() < 0.1 ? r(0, 15) : 0,
          fumbles: Math.random() < 0.05 ? 1 : 0, fumblesLost: Math.random() < 0.02 ? 1 : 0,
          longTDs: Math.random() < 0.12 ? [{ type: 'receiving', yards: r(40, 75) }] : []
        };
      case 'TE':
        return {
          receptions: r(1, 7), receivingYards: r(10, 90), receivingTDs: r(0, 1),
          receiving1stDowns: r(0, 4), receptionLengths: this._catchLengths(r(1, 7))
        };
      case 'K':
        return {
          extraPointsMade: r(0, 4), extraPointsMissed: Math.random() < 0.05 ? 1 : 0,
          fieldGoalsMade: this._fgList(r(0, 3)), fieldGoalsMissed: Math.random() < 0.15 ? [r(30, 50)] : []
        };
      case 'DST':
        return {
          defensiveTDs: Math.random() < 0.1 ? 1 : 0, sacks: r(0, 5), sackYards: r(0, 25),
          interceptions: r(0, 2), interceptionReturnYards: r(0, 40), fumbleRecoveries: r(0, 1),
          fumbleRecoveryYards: r(0, 10), tacklesForLoss: r(0, 6), safeties: Math.random() < 0.03 ? 1 : 0,
          blockedKicks: Math.random() < 0.05 ? 1 : 0
        };
      default:
        return {};
    }
  }
  _catchLengths(n) { return Array.from({ length: n }, () => Math.round(Math.random() * 45)); }
  _fgList(n) { return Array.from({ length: n }, () => Math.round(20 + Math.random() * 40)); }
}

// ---------------------------------------------------------------------------
// SPORTSDATA.IO PROVIDER — real live NFL stats.
// Docs: https://sportsdata.io/developers/api-documentation/nfl
// Sign up, grab a key, set STATS_PROVIDER=sportsdata and SPORTSDATA_API_KEY
// in .env. Endpoint/field names below match SportsData.io's NFL v3
// PlayerGameStatsByWeek response as of this writing — SportsData.io does
// version their API, so check current field names in your dashboard if
// anything comes back undefined.
// ---------------------------------------------------------------------------
class SportsDataProvider {
  constructor() {
    this.apiKey = process.env.SPORTSDATA_API_KEY;
    this.season = process.env.SEASON_YEAR || '2026';
    this.base = 'https://api.sportsdata.io/v3/nfl/stats/json';
    if (!this.apiKey) {
      throw new Error('SPORTSDATA_API_KEY is not set in .env — required for STATS_PROVIDER=sportsdata');
    }
  }

  async getWeeklyStatLines(week, players) {
    const url = `${this.base}/PlayerGameStatsByWeek/${this.season}/${week}?key=${this.apiKey}`;
    const { data } = await axios.get(url);

    // Index provider rows by "Name|Team" so we can match against our seeded
    // players even before external_id has been backfilled by the sync script.
    const byNameTeam = new Map();
    for (const row of data) {
      byNameTeam.set(`${row.Name}|${row.Team}`, row);
    }

    const lines = new Map();
    for (const p of players) {
      const row = p.external_id
        ? data.find((d) => String(d.PlayerID) === String(p.external_id))
        : byNameTeam.get(`${p.name}|${p.nfl_team}`);
      if (!row) continue;
      lines.set(p.id, this._normalize(row));
    }
    return lines;
  }

  _normalize(row) {
    // Maps SportsData.io's flat field names onto our stat-line shape.
    // Extend this as you verify exact field names against your account.
    return {
      completions: row.PassingCompletions || 0,
      incompletions: (row.PassingAttempts || 0) - (row.PassingCompletions || 0),
      passing1stDowns: row.PassingFirstDowns || 0,
      passingYards: row.PassingYards || 0,
      passingTDs: row.PassingTouchdowns || 0,
      interceptionsThrown: row.PassingInterceptions || 0,
      sacksTaken: row.PassingSacks || 0,
      rushingYards: row.RushingYards || 0,
      rushingTDs: row.RushingTouchdowns || 0,
      rushing1stDowns: row.RushingFirstDowns || 0,
      receptions: row.Receptions || 0,
      receivingYards: row.ReceivingYards || 0,
      receivingTDs: row.ReceivingTouchdowns || 0,
      receiving1stDowns: row.ReceivingFirstDowns || 0,
      fumbles: row.Fumbles || 0,
      fumblesLost: row.FumblesLost || 0,
      extraPointsMade: row.ExtraPointsMade || 0,
      extraPointsMissed: (row.ExtraPointsAttempted || 0) - (row.ExtraPointsMade || 0),
      fieldGoalsMade: [], // SportsData.io returns FG counts by range, not a list of distances —
      fieldGoalsMissed: [], // map row.FieldGoalsMade0to19 etc. into arrays here once you confirm field names.
      defensiveTDs: row.DefensiveTouchdowns || 0,
      sacks: row.Sacks || 0,
      interceptions: row.Interceptions || 0,
      interceptionReturnYards: row.InterceptionReturnYards || 0,
      fumbleRecoveries: row.FumblesRecovered || 0,
      tacklesForLoss: row.TacklesForLoss || 0,
      safeties: row.Safeties || 0,
      blockedKicks: row.BlockedKicks || 0
      // leftInjuredBeforeHalf, palindromeGame, ejected, qbTackle have no standard
      // stat-provider field — these need a manual override endpoint or a
      // commissioner input, since no live feed tracks "chaos" stats like these.
    };
  }
}

function getProvider() {
  const kind = process.env.STATS_PROVIDER || 'mock';
  if (kind === 'sportsdata') return new SportsDataProvider();
  return new MockProvider();
}

module.exports = { getProvider, MockProvider, SportsDataProvider };
