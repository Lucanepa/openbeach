import { describe, it, expect, vi, beforeEach } from 'vitest'

// A line-up of the set that names its first server (Manual changes › Add
// event › Lineup, the Current set's "Server" switch; owner 2026-11-30) is
// the team's service order for that set. It is an event row in the cloud, so
// a match restored by its game PIN serves by it again: its payload comes back
// as it was, and no line-up is built from the rows on top of it. The match's
// own order (the coin toss's, from the latest snapshot) stays the one the
// line-up replaced: taking the line-up back still gives it.

vi.mock('../../utils_beach/backendConfig_beach', () => ({
  getApiUrl: (p) => `http://backend.test${p}`,
  getCloudApiUrl: (p) => `http://backend.test${p}`,
  isBackendAvailable: () => true
}))
const added = vi.hoisted(() => ({ matches: [], events: [] }))
vi.mock('../../db_beach/db_beach', () => {
  let id = 0
  const table = (name) => ({
    add: vi.fn(async (row) => { id += 1; if (name === 'matches') added.matches.push(row); if (name === 'events') added.events.push(row); return id }),
    filter: () => ({ toArray: async () => [] }),
    get: async () => null,
    hook: () => {}
  })
  return {
    db: {
      transaction: async (...args) => args[args.length - 1](),
      matches: table('matches'),
      teams: table('teams'),
      players: table('players'),
      sets: table('sets'),
      events: table('events'),
      sync_queue: { hook: () => {}, add: async () => 1 }
    }
  }
})

import { fetchMatchByPin, importMatchFromSupabase } from '../../utils_beach/backupManager_beach'
import { teamFirstServer } from '../../utils_beach/beachLineup_beach'

const snapshot = { teamAKey: 'team1', currentSetIndex: 1, team1FirstServe: 7, team2FirstServe: 2, firstServe: 'team1' }

async function restore(events) {
  const restoreByPin = async () => ({
    data: {
      match: { id: 'uuid', external_id: 'seed', game_n: 12, status: 'live', sport_type: 'beach', coin_toss: { team_a: 'team1', team_b: 'team2', confirmed: true, first_serve: 'team1' } },
      sets: [{ index: 1, team1_points: 1, team2_points: 0, finished: false }],
      events,
      liveState: null
    },
    error: null,
    status: 200
  })
  const out = await fetchMatchByPin('123456', 12, { restoreByPin })
  await importMatchFromSupabase(out)
  return { match: added.matches[0], events: added.events }
}

describe('restore by game PIN: a line-up of the set still drives the serve', () => {
  beforeEach(() => { added.matches.length = 0; added.events.length = 0 })

  it('the line-up comes back as it was; the restored match serves by it', async () => {
    const { match, events } = await restore([
      { seq: 3, set_index: 1, type: 'lineup', payload: { team: 'team1', lineup: { I: 4, III: 7 }, isInitial: true, firstServer: 4 }, state_snapshot: snapshot },
      { seq: 4, set_index: 1, type: 'point', payload: { team: 'team1' }, state_snapshot: snapshot }
    ])
    const lineups = events.filter(e => e.type === 'lineup')
    expect(lineups).toHaveLength(1)
    expect(lineups[0]).toMatchObject({ setIndex: 1, payload: { team: 'team1', firstServer: 4 } })
    expect(match.team1FirstServe).toBe(7)
    expect(teamFirstServer(match, events, 1, 'team1')).toBe(4)
    // taken back (an undo or a delete after the restore): the coin toss's order
    expect(teamFirstServer(match, events.filter(e => e.type !== 'lineup'), 1, 'team1')).toBe(7)
  })

  it('a line-up the restore builds from the rows (none synced) does not drive the serve', async () => {
    const { match, events } = await restore([
      { seq: 4, set_index: 1, type: 'point', payload: { team: 'team1' }, lineup_left: { I: { number: 4, isServing: true }, III: { number: 7 } }, state_snapshot: { ...snapshot, lineupA: { I: { number: 4 }, III: { number: 7 } } } }
    ])
    expect(events.filter(e => e.type === 'lineup').length).toBeGreaterThan(0)
    expect(teamFirstServer(match, events, 1, 'team1')).toBe(7)
  })
})
