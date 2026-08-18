/**
 * League of Chaos scoring engine.
 *
 * Implements every Added/Removed point rule from the rulebook against a
 * normalized weekly stat line. NOTE: the rulebook labels the base system
 * "Half-PPR" but also explicitly lists "1 point per reception" as an Added
 * Point — that's a contradiction in the source doc. This engine follows the
 * explicit Added Points list literally (full point per catch), since those
 * line items are more specific than the general label. Flag this to the
 * commissioner if that's not the intent.
 *
 * A "stat line" object has this shape (all fields optional, default 0/false):
 * {
 *   completions, incompletions, passing1stDowns, passingYards, passingTDs,
 *   interceptionsThrown, pickSixThrown, sacksTaken,
 *   rushingYards, rushingTDs, rushing1stDowns,
 *   receptions, receivingYards, receivingTDs, receiving1stDowns,
 *   receptionLengths: [12, 41, 8, ...],       // yardage of each individual catch
 *   longTDs: [ { type: 'passing'|'rushing'|'receiving', yards: 47 }, ... ],
 *   fumbles, fumblesLost,
 *   extraPointsMade, extraPointsMissed,
 *   fieldGoalsMade: [distanceYds, ...], fieldGoalsMissed: [distanceYds, ...],
 *   defensiveTDs, sacks, sackYards, interceptions, interceptionReturnYards,
 *   fumbleRecoveries, fumbleRecoveryYards, tacklesForLoss, safeties, blockedKicks,
 *   leftInjuredBeforeHalf: bool, palindromeGame: bool, ejected: bool, qbTackle: bool
 * }
 */

function fgTierPoints(distance) {
  if (distance < 20) return 1;
  return 2 + Math.floor((distance - 20) / 10);
}

function longTdBonus(yards) {
  if (yards >= 50) return 15;
  if (yards >= 40) return 10;
  return 0;
}

function computeFantasyPoints(s = {}) {
  let pts = 0;
  const breakdown = [];
  const add = (label, value) => {
    if (value) { pts += value; breakdown.push({ label, value }); }
  };

  // Passing
  add('Completions', (s.completions || 0) * 1);
  add('Incompletions', (s.incompletions || 0) * -1);
  add('Passing 1st downs', (s.passing1stDowns || 0) * 0.5);
  add('Passing yards (per 15)', Math.floor((s.passingYards || 0) / 15) * 1);
  add('Passing TDs', (s.passingTDs || 0) * 6);
  add('Interceptions thrown', (s.interceptionsThrown || 0) * -3);
  add('Pick-sixes thrown', (s.pickSixThrown || 0) * -7);
  add('Sacks taken', (s.sacksTaken || 0) * -3);

  // Rushing
  add('Rushing TDs', (s.rushingTDs || 0) * 7);
  add('Rushing 1st downs', (s.rushing1stDowns || 0) * 1);
  add('Rushing yards (per 5)', Math.floor((s.rushingYards || 0) / 5) * 1);

  // Receiving
  add('Receptions (PPR)', (s.receptions || 0) * 1);
  add('Receiving TDs', (s.receivingTDs || 0) * 6);
  add('Receiving 1st downs', (s.receiving1stDowns || 0) * 1);
  add('Receiving yards (per 5)', Math.floor((s.receivingYards || 0) / 5) * 1);

  (s.receptionLengths || []).forEach((yds) => {
    if (yds >= 40) add(`Reception ${yds}yd (40+ tier)`, 4);
    else if (yds >= 30) add(`Reception ${yds}yd (30-39 tier)`, 3);
    else if (yds >= 20) add(`Reception ${yds}yd (20-29 tier)`, 2);
    else if (yds >= 10) add(`Reception ${yds}yd (10-19 tier)`, 1);
  });

  // Any long touchdown (pass, rush, or catch)
  (s.longTDs || []).forEach((td) => {
    const bonus = longTdBonus(td.yards);
    if (bonus) add(`${td.yards}yd ${td.type} TD bonus`, bonus);
  });

  // Fumbles
  add('Fumbles', (s.fumbles || 0) * -2);
  add('Fumbles lost', (s.fumblesLost || 0) * -5);

  // Kicking
  add('Extra points made', (s.extraPointsMade || 0) * 1);
  add('Extra points missed', (s.extraPointsMissed || 0) * -10);
  (s.fieldGoalsMade || []).forEach((d) => add(`FG made ${d}yd`, fgTierPoints(d)));
  (s.fieldGoalsMissed || []).forEach((d) => add(`FG missed ${d}yd`, -fgTierPoints(d)));

  // Defense / Special Teams
  add('Defensive TDs', (s.defensiveTDs || 0) * 7);
  add('Sacks', (s.sacks || 0) * 3);
  add('Sack yards', (s.sackYards || 0) * 0.5);
  add('Interceptions', (s.interceptions || 0) * 3);
  add('INT return yards', (s.interceptionReturnYards || 0) * 0.5);
  add('Fumble recoveries', (s.fumbleRecoveries || 0) * 3);
  add('Fumble return yards', (s.fumbleRecoveryYards || 0) * 0.5);
  add('Tackles for loss', (s.tacklesForLoss || 0) * 1);
  add('Safeties', (s.safeties || 0) * 5);
  add('Blocked kicks', (s.blockedKicks || 0) * 5);

  // Wildcard bonuses
  if (s.leftInjuredBeforeHalf) add('Left injured before half', 10);
  if (s.palindromeGame) add('Palindrome final score', 11);
  if (s.ejected) add('Ejected', 20);
  if (s.qbTackle) add('QB tackle', 50);

  return { total: Math.round(pts * 100) / 100, breakdown };
}

module.exports = { computeFantasyPoints, fgTierPoints, longTdBonus };
