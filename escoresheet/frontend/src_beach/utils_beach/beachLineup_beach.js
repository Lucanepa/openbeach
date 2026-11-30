/**
 * A beach line-up: a team's two players in their service order (FIVB beach
 * rules 2025-2028, 7.6: player 1 serves first, then each time the team wins
 * back the serve its other player serves). No positions I to VI, no rotation.
 *
 * Stored as every beach line-up in the app is (the live state, the referee,
 * the cloud rows, a restored backup): by the set's service order, I and III
 * for the team that serves first in the set, II and IV for the other team
 * (buildOnCourt in Scoreboard_beach, buildFallbackLineup in Referee_beach).
 */

const has = (n) => n !== undefined && n !== null && n !== ''

/** The two keys of a team's line-up: I / III serving first in the set, else II / IV. */
export function beachLineupKeys(servesFirst) {
  return servesFirst ? ['I', 'III'] : ['II', 'IV']
}

/**
 * The line-up object of a lineup event: player 1 (serves first) and player 2.
 * A missing player is left out (a team with one player on its roster).
 */
export function buildBeachLineup(firstNumber, secondNumber, servesFirst) {
  const [first, second] = beachLineupKeys(servesFirst)
  const lineup = {}
  if (has(firstNumber)) lineup[first] = firstNumber
  if (has(secondNumber) && String(secondNumber) !== String(firstNumber)) lineup[second] = secondNumber
  return lineup
}

// Service order of any stored line-up: the beach keys first (I, II, III, IV:
// the first server of a team comes before its second), the '1' / '2' keys,
// then an older six-place line-up's last places.
const ORDER = ['I', 'II', 'III', 'IV', '1', '2', 'V', 'VI']

const numberOf = (value) => (value && typeof value === 'object' ? value.number : value)

/**
 * The keys of a stored line-up's players in service order, at most two:
 * [player 1, player 2]. Reads the beach line-ups (I / III, II / IV), '1' /
 * '2' keys, rich entries ({ number, isServing, ... }) and older line-ups with
 * six places (an earlier "Add event › Lineup" stored I to VI, all empty: no
 * players).
 */
export function serviceOrderKeys(lineup) {
  if (!lineup || typeof lineup !== 'object') return []
  return ORDER.filter(key => has(numberOf(lineup[key]))).slice(0, 2)
}

/** The shirt numbers of a stored line-up in service order: [player 1, player 2]. */
export function lineupServiceOrder(lineup) {
  return serviceOrderKeys(lineup).map(key => numberOf(lineup[key]))
}

/** A line-up that names at least one player (an empty one shows nothing). */
export function lineupHasPlayers(lineup) {
  return lineupServiceOrder(lineup).length > 0
}

/**
 * The text of a line-up's service order: "1 #4, 2 #7" (empty without
 * players).
 */
export function serviceOrderText(lineup) {
  return lineupServiceOrder(lineup).map((n, i) => `${i + 1} #${n}`).join(', ')
}
