/**
 * A beach line-up: a team's two players in their service order (FIVB beach
 * rules 2025-2028, 7.6: player 1 serves first, then each time the team wins
 * back the serve its other player serves). No positions I to VI, no rotation.
 *
 * Stored as every beach line-up in the app is (the live state, the referee,
 * the cloud rows, a restored backup): by the set's service order, I and III
 * for the team that serves first in the set, II and IV for the other team
 * (buildOnCourt in Scoreboard_beach, buildFallbackLineup in Referee_beach).
 *
 * THE SERVICE ORDER OF A SET (owner, 2026-11-30): a line-up event that names
 * its first server (`payload.firstServer`: Menu › Manual changes › Add event
 * › Lineup, and the Current set's "Server" switch) is its team's service
 * order for that set; without one, the match's (team1FirstServe /
 * team2FirstServe: the coin toss, the interval, the set 3 toss). One rule,
 * `teamFirstServer`, read by the scoring screen (the ball, the server), the
 * state snapshot (live state, referee, livescore, LedBox), the cloud rows and
 * the scoresheet. An undo or a delete of the line-up event takes it back by
 * itself: the match's order is never changed by it. Older line-up events
 * (no `firstServer`: an empty six-place one, one added by hand before this
 * rule, one a restore or the relay builds from the live state) never drove
 * the serve and still do not.
 */

import { setFirstServer } from './coinToss_beach'

const has = (n) => n !== undefined && n !== null && n !== ''
const isTeam = (key) => key === 'team1' || key === 'team2'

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

/**
 * A line-up event that sets its team's service order for its set: it names
 * its first server (`payload.firstServer`). See the top of this file.
 */
export function isServiceOrderLineup(event) {
  return event?.type === 'lineup' && isTeam(event?.payload?.team) && has(event?.payload?.firstServer)
}

const setOf = (event) => Number(event?.setIndex || 1)
const bySeq = (a, b) => {
  const d = (Number(a?.seq) || 0) - (Number(b?.seq) || 0)
  if (d !== 0) return d
  return new Date(a?.ts || 0).getTime() - new Date(b?.ts || 0).getTime()
}

/** The latest service order line-up of `teamKey` in set `setIndex` (by seq), or null. */
export function latestServiceOrderLineup(events, setIndex, teamKey) {
  const found = (Array.isArray(events) ? events : [])
    .filter(e => isServiceOrderLineup(e) && e.payload.team === teamKey && setOf(e) === Number(setIndex || 1))
    .sort(bySeq)
  return found.length > 0 ? found[found.length - 1] : null
}

/** The first server a line-up of the set gives the team, or null without one. */
export function lineupFirstServer(events, setIndex, teamKey) {
  const event = latestServiceOrderLineup(events, setIndex, teamKey)
  return event ? event.payload.firstServer : null
}

/**
 * THE rule: the shirt number of the team's first server in set `setIndex`.
 * The set's latest service order line-up, else the match's first server of
 * the team (team1FirstServe / team2FirstServe), else null.
 */
export function teamFirstServer(match, events, setIndex, teamKey) {
  const fromLineup = lineupFirstServer(events, setIndex, teamKey)
  if (fromLineup !== null) return fromLineup
  const own = teamKey === 'team1' ? match?.team1FirstServe : teamKey === 'team2' ? match?.team2FirstServe : null
  return has(own) ? own : null
}

/**
 * The payload of a service order line-up: player 1 (`firstNumber`, serves
 * first) and player 2 under the set's keys (`servesFirst`: the team serves
 * first in the set), `firstServer` naming player 1.
 */
export function serviceOrderLineupPayload(teamKey, firstNumber, secondNumber, servesFirst) {
  return {
    team: teamKey,
    lineup: buildBeachLineup(firstNumber, secondNumber, servesFirst),
    isInitial: true,
    firstServer: firstNumber
  }
}

/**
 * A team's line-up in set `setIndex` from its service order (teamFirstServer)
 * and its players, under the set's keys of now (setFirstServer: a "Switch
 * serve" since the line-up moves its players from I / III to II / IV).
 * null without players.
 */
export function serviceOrderLineup(match, events, setIndex, teamKey, players) {
  const sorted = [...(players || [])]
    .filter(p => p && has(p.number))
    .sort((a, b) => Number(a.number) - Number(b.number))
  if (sorted.length === 0) return null
  const firstNumber = teamFirstServer(match, events, setIndex, teamKey)
  const first = sorted.find(p => has(firstNumber) && String(p.number) === String(firstNumber)) || sorted[0]
  const second = sorted.find(p => p !== first)
  const lineup = buildBeachLineup(first.number, second?.number, setFirstServer(match, setIndex) === teamKey)
  return Object.keys(lineup).length > 0 ? lineup : null
}

