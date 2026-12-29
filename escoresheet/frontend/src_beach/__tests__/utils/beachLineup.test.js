import { describe, it, expect } from 'vitest'
import { beachLineupKeys, buildBeachLineup, serviceOrderKeys, lineupServiceOrder, lineupHasPlayers, serviceOrderText, isServiceOrderLineup, latestServiceOrderLineup, lineupFirstServer, teamFirstServer, serviceOrderLineupPayload, serviceOrderLineup } from '../../utils_beach/beachLineup_beach'

// A beach line-up (rule 7.6): two players in service order, under the set's
// service order keys as every beach line-up in the app stores them.
describe('beachLineup_beach', () => {
  it('the keys: I / III for the team serving first in the set, II / IV for the other', () => {
    expect(beachLineupKeys(true)).toEqual(['I', 'III'])
    expect(beachLineupKeys(false)).toEqual(['II', 'IV'])
  })

  it('builds player 1 and player 2; never six places', () => {
    expect(buildBeachLineup(7, 4, true)).toEqual({ I: 7, III: 4 })
    expect(buildBeachLineup(2, 1, false)).toEqual({ II: 2, IV: 1 })
    // a team with one player on its roster
    expect(buildBeachLineup(5, undefined, true)).toEqual({ I: 5 })
    expect(buildBeachLineup(5, 5, false)).toEqual({ II: 5 })
  })

  it('reads the service order of every stored shape', () => {
    expect(lineupServiceOrder({ I: 7, III: 4 })).toEqual([7, 4])
    expect(lineupServiceOrder({ IV: 1, II: 2 })).toEqual([2, 1])
    expect(lineupServiceOrder({ 1: 11, 2: 12 })).toEqual([11, 12])
    expect(lineupServiceOrder({ II: { number: 3, isServing: true }, IV: { number: 9 } })).toEqual([3, 9])
    // an older six-place line-up: the first two players found
    expect(lineupServiceOrder({ I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 })).toEqual([1, 2])
    expect(serviceOrderKeys({ II: 2, IV: 1 })).toEqual(['II', 'IV'])
  })

  it('an empty line-up (the earlier "Add event › Lineup": I-VI all null) has no players', () => {
    const empty = { I: null, II: null, III: null, IV: null, V: null, VI: null }
    expect(lineupServiceOrder(empty)).toEqual([])
    expect(lineupHasPlayers(empty)).toBe(false)
    expect(lineupHasPlayers(null)).toBe(false)
    expect(lineupHasPlayers({ III: '' })).toBe(false)
    expect(lineupHasPlayers({ IV: 0 })).toBe(true)
    expect(serviceOrderText(empty)).toBe('')
  })

  it('the service order as text: "1 #7, 2 #4"', () => {
    expect(serviceOrderText({ I: 7, III: 4 })).toBe('1 #7, 2 #4')
    expect(serviceOrderText({ II: { number: 2 } })).toBe('1 #2')
  })
})

// The service order of a set (owner, 2026-11-30): a line-up event that names
// its first server (Add event › Lineup, the Current set's "Server" switch)
// is its team's order for that set; else the match's (coin toss, interval,
// set 3 toss). Older line-up events never drove the serve and still don't.
describe('beachLineup_beach: the service order of a set (teamFirstServer)', () => {
  const match = { firstServe: 'team1', coinTossTeamA: 'team1', team1FirstServe: 7, team2FirstServe: 2 }
  const ordered = (seq, team, firstServer, setIndex = 1, extra = {}) => ({
    type: 'lineup', seq, setIndex, payload: { team, lineup: {}, isInitial: true, firstServer, ...extra }
  })

  it('without a line-up of the set: the match\'s first server', () => {
    expect(teamFirstServer(match, [], 1, 'team1')).toBe(7)
    expect(teamFirstServer(match, undefined, 2, 'team2')).toBe(2)
    expect(teamFirstServer({}, [], 1, 'team1')).toBeNull()
    expect(teamFirstServer(match, [], 1, 'team3')).toBeNull()
  })

  it('the set\'s latest line-up with a first server wins, for its team and its set only', () => {
    const events = [ordered(3, 'team1', 4), ordered(5, 'team1', 7), ordered(9, 'team1', 4), ordered(6, 'team2', 1, 2)]
    expect(teamFirstServer(match, events, 1, 'team1')).toBe(4)
    expect(latestServiceOrderLineup(events, 1, 'team1').seq).toBe(9)
    // another team, another set
    expect(teamFirstServer(match, events, 1, 'team2')).toBe(2)
    expect(teamFirstServer(match, events, 2, 'team1')).toBe(7)
    expect(teamFirstServer(match, events, 2, 'team2')).toBe(1)
    expect(lineupFirstServer(events, 3, 'team1')).toBeNull()
    // an undo or a delete takes the event away: the order before it is back
    expect(teamFirstServer(match, events.filter(e => e.seq !== 9), 1, 'team1')).toBe(7)
    expect(teamFirstServer(match, events.filter(e => e.payload.team !== 'team1'), 1, 'team1')).toBe(7)
  })

  it('older line-up events do not drive the serve (they never did)', () => {
    const older = [
      // "Add event › Lineup" before this rule: players, no first server
      { type: 'lineup', seq: 3, setIndex: 1, payload: { team: 'team1', lineup: { I: 4, III: 7 }, isInitial: true } },
      // the earlier six empty places
      { type: 'lineup', seq: 4, setIndex: 1, payload: { team: 'team1', lineup: { I: null, II: null, III: null, IV: null, V: null, VI: null }, isInitial: true } },
      // what a restore builds from the cloud rows / the relay from the live state
      { type: 'lineup', seq: 0.5, setIndex: 1, payload: { team: 'team1', lineup: { I: 4, III: 7 }, isInitial: true } },
      { type: 'lineup', seq: 1, setIndex: 1, payload: { team: 'team1', lineup: { I: { number: 4, isServing: true } }, isRichFormat: true } },
      // not a line-up
      { type: 'point', seq: 6, setIndex: 1, payload: { team: 'team1', firstServer: 4 } }
    ]
    expect(older.some(isServiceOrderLineup)).toBe(false)
    expect(teamFirstServer(match, older, 1, 'team1')).toBe(7)
    expect(isServiceOrderLineup(ordered(1, 'team1', 4))).toBe(true)
    expect(isServiceOrderLineup(ordered(1, 'team1', ''))).toBe(false)
    expect(isServiceOrderLineup(ordered(1, null, 4))).toBe(false)
  })

  it('the payload: player 1 and 2 under the set\'s keys, with its first server', () => {
    expect(serviceOrderLineupPayload('team1', 4, 7, true)).toEqual({ team: 'team1', lineup: { I: 4, III: 7 }, isInitial: true, firstServer: 4 })
    expect(serviceOrderLineupPayload('team2', 1, 2, false)).toEqual({ team: 'team2', lineup: { II: 1, IV: 2 }, isInitial: true, firstServer: 1 })
  })

  it('the line-up shown: by the set\'s order and the set\'s keys of now ("Switch service" since)', () => {
    const players = [{ number: 7 }, { number: 4 }]
    const events = [ordered(3, 'team1', 4)]
    expect(serviceOrderLineup(match, events, 1, 'team1', players)).toEqual({ I: 4, III: 7 })
    // team 2 serves first now: team 1's players at II / IV, still #4 first
    expect(serviceOrderLineup({ ...match, firstServe: 'team2' }, events, 1, 'team1', players)).toEqual({ II: 4, IV: 7 })
    // without a line-up: the match's order
    expect(serviceOrderLineup(match, [], 1, 'team1', players)).toEqual({ I: 7, III: 4 })
    expect(serviceOrderLineup(match, events, 1, 'team1', [])).toBeNull()
  })
})
