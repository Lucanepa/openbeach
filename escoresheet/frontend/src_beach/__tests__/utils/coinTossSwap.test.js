/**
 * "Swap team A ↔ B" (Scoreboard manual changes) only re-labels the teams:
 * the team that serves first is the same team before and after, both on this
 * device and in the cloud coin toss a restore, the referee, the livescore and
 * the PDF read back; each team stays on its side (owner's decision,
 * 2026-10-09, as OpenVolley: the A/B sides follow the labels).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { swapTeamDesignation, coinTossCloud, setFirstServer, switchFirstServeUpdate, labelsInDesignation, eventTeamA } from '../../utils_beach/coinToss_beach'
import { isTeam1LeftInSet } from '../../utils_beach/courtSides_beach'

// what a restore makes of the cloud coin toss (backupManager_beach importMatch)
const restored = (coinToss) => ({
  coinTossTeamA: coinToss.team_a,
  coinTossTeamB: coinToss.team_b,
  coinTossServeA: coinToss.serve_a,
  firstServe: coinToss.first_serve
})
// the team serving first as the coin toss screen reads it back
const serverOfFlag = (m) => (m.coinTossServeA ? m.coinTossTeamA : m.coinTossTeamB)

describe('swapTeamDesignation (beach)', () => {
  it('swaps A and B so they stay two different teams', () => {
    const patch = swapTeamDesignation({ coinTossTeamA: 'team1', coinTossTeamB: 'team2', firstServe: 'team1', coinTossServeA: true })
    expect(patch.coinTossTeamA).toBe('team2')
    expect(patch.coinTossTeamB).toBe('team1')
  })

  for (const firstServe of ['team1', 'team2']) {
    for (const teamA of ['team1', 'team2']) {
      it(`keeps ${firstServe} serving first (A was ${teamA}), here and in the cloud`, () => {
        const match = {
          coinTossTeamA: teamA,
          coinTossTeamB: teamA === 'team1' ? 'team2' : 'team1',
          firstServe,
          coinTossServeA: firstServe === teamA
        }
        const patch = swapTeamDesignation(match)
        const local = { ...match, ...patch }
        expect(local.firstServe).toBe(firstServe)
        expect(serverOfFlag(local)).toBe(firstServe)

        const cloud = coinTossCloud(local)
        expect(cloud.first_serve).toBe(firstServe)
        expect(cloud.serve_a).toBe(local.coinTossServeA)
        expect(cloud.team_a).toBe(local.coinTossTeamA)
        expect(cloud.team_b).toBe(local.coinTossTeamB)
        // a restore from the cloud row comes back with the scorer's first server
        const back = restored(cloud)
        expect(back.firstServe).toBe(firstServe)
        expect(serverOfFlag(back)).toBe(firstServe)
      })
    }
  }

  it('the old A-serves flag no longer decides the first server after a swap', () => {
    // team1 is A and serves: after the swap team1 is B and still serves
    const patch = swapTeamDesignation({ coinTossTeamA: 'team1', coinTossTeamB: 'team2', firstServe: 'team1', coinTossServeA: true })
    expect(patch.coinTossServeA).toBe(false)
    expect(coinTossCloud({ ...patch }).first_serve).toBe('team1')
  })

  it('the B serve flag follows too: A and B never both serve (or both receive)', () => {
    for (const firstServe of ['team1', 'team2']) {
      for (const teamA of ['team1', 'team2']) {
        const teamB = teamA === 'team1' ? 'team2' : 'team1'
        const match = { coinTossTeamA: teamA, coinTossTeamB: teamB, firstServe, coinTossServeA: firstServe === teamA, coinTossServeB: firstServe === teamB }
        const local = { ...match, ...swapTeamDesignation(match) }
        expect(local.coinTossServeB).toBe(!local.coinTossServeA)
        // the coin toss screen reopens with the B flag for team B
        expect(local.coinTossServeB ? local.coinTossTeamB : local.coinTossTeamA).toBe(firstServe)
      }
    }
  })

  it('without firstServe, keeps the team the scoreboard plays first (team1) and writes it', () => {
    // the serve flag says team2 (A) but the scoreboard, with no firstServe,
    // has been playing team1 first: the swap must not change that mid-match
    const patch = swapTeamDesignation({ coinTossTeamA: 'team2', coinTossTeamB: 'team1', coinTossServeA: true })
    expect(patch.coinTossTeamA).toBe('team1')
    expect(patch.firstServe).toBe('team1')
    expect(patch.coinTossServeA).toBe(true)
    expect(patch.coinTossServeB).toBe(false)
    expect(coinTossCloud({ coinTossTeamA: 'team2', coinTossServeA: true }).first_serve).toBe('team1')
  })

  it('without a coin toss: team1 = A serving (the scoreboard defaults), then swapped', () => {
    const patch = swapTeamDesignation({})
    expect(patch.coinTossTeamA).toBe('team2')
    expect(patch.firstServe).toBe('team1')
    expect(patch.coinTossServeA).toBe(false)
  })

  it('the set 3 toss result (an A/B label) keeps naming the same team', () => {
    expect(swapTeamDesignation({ coinTossTeamA: 'team1', firstServe: 'team1', set3FirstServe: 'A' }).set3FirstServe).toBe('B')
    expect(swapTeamDesignation({ coinTossTeamA: 'team1', firstServe: 'team1', set3FirstServe: 'B' }).set3FirstServe).toBe('A')
    expect(swapTeamDesignation({ coinTossTeamA: 'team1', firstServe: 'team1' })).not.toHaveProperty('set3FirstServe')
  })

  it('flips the court sides of every set, so each team stays where it is', () => {
    const patch = swapTeamDesignation({ coinTossTeamA: 'team1', firstServe: 'team1', setLeftTeamOverrides: { 1: 'B', 2: 'A' }, set3LeftTeam: 'A' })
    expect(patch.setLeftTeamOverrides).toEqual({ 1: 'A', 2: 'B' })
    expect(patch.set3LeftTeam).toBe('B')
  })

  it('set 1 without a side (A on the left by default) is written: the team on the left stays', () => {
    const match = { coinTossTeamA: 'team1', coinTossTeamB: 'team2', firstServe: 'team1' }
    const after = { ...match, ...swapTeamDesignation(match) }
    for (const set of [1, 2, 3]) expect(isTeam1LeftInSet(set, after)).toBe(isTeam1LeftInSet(set, match))
    expect(after.setLeftTeamOverrides).toEqual({ 1: 'B' })
  })

  it('every set\'s side, the set 3 toss\'s side and its first server name the same team after a swap (and a swap back)', () => {
    const cases = [
      {},
      { setLeftTeamOverrides: { 2: 'B' } },
      { setLeftTeamOverrides: { 1: 'B', 2: 'A' }, set3LeftTeam: 'B', set3FirstServe: 'A' },
      { setLeftTeamOverrides: { 1: 'A', 2: 'B', 3: 'A' }, set3LeftTeam: 'B', set3FirstServe: 'B' }
    ]
    for (const teamA of ['team1', 'team2']) {
      for (const c of cases) {
        const match = { coinTossTeamA: teamA, coinTossTeamB: teamA === 'team1' ? 'team2' : 'team1', firstServe: 'team2', ...c }
        const once = { ...match, ...swapTeamDesignation(match) }
        const twice = { ...once, ...swapTeamDesignation(once) }
        for (const m of [once, twice]) {
          for (const set of [1, 2, 3]) {
            expect(isTeam1LeftInSet(set, m)).toBe(isTeam1LeftInSet(set, match))
            expect(setFirstServer(m, set)).toBe(setFirstServer(match, set))
          }
        }
        expect(twice.coinTossTeamA).toBe(teamA)
      }
    }
  })
})

describe('Scoreboard "Swap team A ↔ B" writes one patch to both places', () => {
  const sb = readFileSync(resolve(__dirname, '../../components_beach/Scoreboard_beach.jsx'), 'utf8')
  const start = sb.indexOf('// Swap Team A and Team B identity')
  const handler = sb.slice(start, sb.indexOf("t('scoreboard.manual.switchAB')", start))

  it('stores the swap patch (first server and serve flag included) locally', () => {
    expect(start).toBeGreaterThan(-1)
    expect(handler).toContain('swapTeamDesignation(data.match)')
    expect(handler).toMatch(/db\.matches\.update\(matchId, patch\)/)
  })

  it('sends the cloud coin toss built from that same patch', () => {
    expect(handler).toMatch(/coin_toss: coinTossCloud\(\{ \.\.\.data\.match, \.\.\.patch \}\)/)
    expect(handler).not.toContain('currentServeA ? newTeamA : newTeamB')
  })
})

// Manual changes > "Switch service": beach's deciding set is 3 (the button
// checked indoor's 5 and changed firstServe in set 3)
describe('setFirstServer / switchFirstServeUpdate', () => {
  const match = { coinTossTeamA: 'team2', coinTossTeamB: 'team1', firstServe: 'team1', coinTossServeA: false, coinTossServeB: true }

  it('the first server of each set as the scoreboard plays it', () => {
    expect(setFirstServer(match, 1)).toBe('team1')
    expect(setFirstServer(match, 2)).toBe('team2')
    expect(setFirstServer({ ...match, set2FirstServe: 'team1' }, 2)).toBe('team1')
    // set 3 without its toss: the other team than set 2's
    expect(setFirstServer(match, 3)).toBe('team1')
    expect(setFirstServer({ ...match, set3FirstServe: 'A' }, 3)).toBe('team2')
    expect(setFirstServer({ ...match, set3FirstServe: 'B' }, 3)).toBe('team1')
    expect(setFirstServer({}, 1)).toBe('team1')
  })

  it('set 3 flips its own toss, from the server it has now, and leaves firstServe alone', () => {
    expect(switchFirstServeUpdate({ ...match, set3FirstServe: 'A' }, 3)).toMatchObject({ update: { set3FirstServe: 'B' }, cloud: { set3FirstServe: 'B' } })
    // no toss yet: team1 serves (B), so it becomes A
    const { update } = switchFirstServeUpdate(match, 3)
    expect(update).toEqual({ set3FirstServe: 'A' })
  })

  it('sets 1 and 2 flip firstServe with both serve flags, and the cloud coin toss follows', () => {
    const { update, cloud } = switchFirstServeUpdate(match, 1)
    expect(update).toEqual({ firstServe: 'team2', coinTossServeA: true, coinTossServeB: false })
    expect(cloud.coin_toss).toMatchObject({ team_a: 'team2', team_b: 'team1', serve_a: true, first_serve: 'team2' })
    expect(switchFirstServeUpdate(match, 2).update.firstServe).toBe('team2')
  })
})

describe('labelsInDesignation', () => {
  it('flips the labels a swap flips when team A changed since they were written', () => {
    expect(labelsInDesignation({ set3FirstServe: 'A', set3LeftTeam: 'A', setLeftTeamOverrides: { 1: 'B', 2: 'A' }, firstServe: 'team1' }, 'team1', 'team2'))
      .toEqual({ set3FirstServe: 'B', set3LeftTeam: 'B', setLeftTeamOverrides: { 1: 'A', 2: 'B' }, firstServe: 'team1' })
  })
  it('sides with none for set 1 (A on the left): written, so the same team stays on the left', () => {
    expect(labelsInDesignation({ setLeftTeamOverrides: {} }, 'team1', 'team2')).toEqual({ setLeftTeamOverrides: { 1: 'B' } })
    expect(labelsInDesignation({ setLeftTeamOverrides: null }, 'team1', 'team2')).toEqual({ setLeftTeamOverrides: { 1: 'B' } })
    // a field not given stays not given
    expect(labelsInDesignation({ set3FirstServe: 'A' }, 'team1', 'team2')).toEqual({ set3FirstServe: 'B' })
  })
  it('keeps them with the same team A, or without a label', () => {
    const fields = { set3FirstServe: 'A' }
    expect(labelsInDesignation(fields, 'team1', 'team1')).toBe(fields)
    expect(labelsInDesignation({ set3FirstServe: null }, 'team1', 'team2')).toEqual({ set3FirstServe: null })
  })
  it('is what the swap itself does to the match', () => {
    const match = { coinTossTeamA: 'team1', set3FirstServe: 'B', set3LeftTeam: 'B', setLeftTeamOverrides: { 2: 'A' } }
    const patch = swapTeamDesignation(match)
    expect(labelsInDesignation({ set3FirstServe: 'B', set3LeftTeam: 'B', setLeftTeamOverrides: { 2: 'A' } }, 'team1', patch.coinTossTeamA))
      .toEqual({ set3FirstServe: patch.set3FirstServe, set3LeftTeam: patch.set3LeftTeam, setLeftTeamOverrides: patch.setLeftTeamOverrides })
  })
})

describe('eventTeamA', () => {
  it('the payload\'s teamA, else the snapshot\'s (local or cloud row), else null', () => {
    expect(eventTeamA({ payload: { teamA: 'team2' }, stateSnapshot: { teamAKey: 'team1' } })).toBe('team2')
    expect(eventTeamA({ payload: {}, stateSnapshot: { teamAKey: 'team1' } })).toBe('team1')
    expect(eventTeamA({ payload: {}, state_snapshot: { teamAKey: 'team2' } })).toBe('team2')
    expect(eventTeamA({ payload: {} })).toBe(null)
    expect(eventTeamA(null)).toBe(null)
  })
})
