import { describe, it, expect } from 'vitest'
import { beachLineupKeys, buildBeachLineup, serviceOrderKeys, lineupServiceOrder, lineupHasPlayers, serviceOrderText } from '../../utils_beach/beachLineup_beach'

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
