// The PDF score sheet's service order boxes (I to IV) follow a line-up of the
// set (owner, 2026-11-30): a line-up added under Manual changes › Add event ›
// Lineup, or the Current set's "Server" switch, names the team's first
// server for that set (beachLineup_beach teamFirstServer), and the scoring
// screen serves by it. The sheet read the order from the first rallies
// served, else from the coin toss, so it kept the toss's order:
// - before the set's first rally: the boxes showed the toss's order;
// - mid-set (a correction of the recorded order, rule 7.7.2): the rows kept
//   the old order while the scorer served by the new one.
// Older line-ups (no first server) change nothing, as before.
import { describe, it, expect, beforeAll } from 'vitest'
import { render, cleanup } from '@testing-library/react'

let Sheet
beforeAll(async () => {
  Sheet = (await import('../../../scoresheet_pdf_beach/components_beach/eScoresheet_beach.tsx')).default
})

function fill(matchData) {
  let fields = null
  render(<Sheet matchData={matchData} onDataReady={(f) => { fields = f }} />)
  cleanup()
  if (!fields) throw new Error('the sheet never reported its fields')
  return fields
}

// team1 is A and serves first. The coin toss's order: A #1 then #2, B #1 then #2
const A = 'team1'
const B = 'team2'

// Set 1: `steps` are 'A' / 'B' (a rally won by that team) or
// { lineup: team, first } (a line-up of the set, as logged by the app; with
// `old: true` one without a first server, as older versions stored it).
// The scorer serves by the set's order at each moment (teamFirstServer).
function buildMatch(steps, { finished = false } = {}) {
  let seq = 0
  let clock = 0
  const events = []
  const ev = (type, payload) => {
    seq += 1
    clock += 15000
    events.push({ id: seq, seq, type, payload, setIndex: 1, ts: new Date(Date.UTC(2026, 10, 30, 9, 0, 0) + clock).toISOString() })
  }
  ev('coin_toss', { teamA: A, teamB: B, firstServe: A, coinTossWinner: A })
  ev('set_start', { setIndex: 1 })
  const first = { [A]: 1, [B]: 1 }
  const other = (n) => (n === 1 ? 2 : 1)
  const score = { team1: 0, team2: 0 }
  let serving = A
  const turns = { [A]: 1, [B]: 0 }
  const lineupEvent = (step) => {
    const keys = step.lineup === A ? ['I', 'III'] : ['II', 'IV']
    ev('lineup', { team: step.lineup, lineup: { [keys[0]]: step.first, [keys[1]]: other(step.first) }, isInitial: true, firstServer: step.first })
    first[step.lineup] = step.first
  }
  for (const step of steps) {
    // { inRally: { lineup, first }, winner }: a correction between a rally's
    // start and its point (the rally stays in play)
    if (typeof step === 'object' && step.inRally) {
      const server = turns[serving] % 2 === 1 ? first[serving] : other(first[serving])
      ev('rally_start', { servingTeam: serving, servingPlayerNumber: server })
      lineupEvent(step.inRally)
      const team = step.winner === 'A' ? A : B
      score[team] += 1
      ev('point', { team, score: { ...score } })
      if (team !== serving) {
        serving = team
        turns[team] += 1
      }
      continue
    }
    if (typeof step === 'object') {
      const keys = step.lineup === A ? ['I', 'III'] : ['II', 'IV']
      ev('lineup', {
        team: step.lineup,
        lineup: { [keys[0]]: step.first, [keys[1]]: other(step.first) },
        isInitial: true,
        ...(step.old ? {} : { firstServer: step.first })
      })
      if (!step.old) first[step.lineup] = step.first
      continue
    }
    const server = turns[serving] % 2 === 1 ? first[serving] : other(first[serving])
    ev('rally_start', { servingTeam: serving, servingPlayerNumber: server })
    const team = step === 'A' ? A : B
    score[team] += 1
    ev('point', { team, score: { ...score } })
    if (team !== serving) {
      serving = team
      turns[team] += 1
    }
  }
  return {
    match: {
      id: 7,
      scheduledAt: '2026-11-30T09:00:00.000Z',
      coinTossConfirmed: true,
      coinTossTeamA: A,
      coinTossTeamB: B,
      coinTossWinner: A,
      firstServe: A,
      team1FirstServe: 1,
      team2FirstServe: 1,
      coinTossData: { coinTossWinner: A, teamA: A, teamB: B }
    },
    team_1Team: { id: 1, name: 'Alpha / Beta' },
    team_2Team: { id: 2, name: 'Gamma / Delta' },
    team_1Players: [{ id: 1, teamId: 1, number: 1, lastName: 'Alpha' }, { id: 2, teamId: 1, number: 2, lastName: 'Beta' }],
    team_2Players: [{ id: 3, teamId: 2, number: 1, lastName: 'Gamma' }, { id: 4, teamId: 2, number: 2, lastName: 'Delta' }],
    sets: [{ id: 1, matchId: 7, index: 1, team1Points: score.team1, team2Points: score.team2, finished, startTime: '2026-11-30T09:00:00.000Z', ...(finished ? { endTime: '2026-11-30T09:30:00.000Z' } : {}) }],
    events
  }
}

const rows = (f) => [f.s1_r1_player, f.s1_r2_player, f.s1_r3_player, f.s1_r4_player]
const marks = (f) => Object.fromEntries(Object.entries(f).filter(([k, v]) => /^s1_r\d_pt_/.test(k) && v !== '' && v !== undefined))
const boxes = (f, row) => Array.from({ length: 21 }, (_, i) => f[`s1_${row}_pt_${i + 1}`]).filter(v => v !== undefined && v !== '')

describe('score sheet PDF: the service order boxes follow the set\'s line-up', () => {
  it('without a line-up: the coin toss\'s order (unchanged)', () => {
    const f = fill(buildMatch(['A', 'B', 'A']))
    expect(rows(f)).toEqual(['1', '1', '2', '2'])
  })

  it('a line-up before the set\'s first rally: its order, the rallies served by it', () => {
    const f = fill(buildMatch([{ lineup: A, first: 2 }, { lineup: B, first: 2 }]))
    // no rally yet: the line-up's order, not the coin toss's
    expect(rows(f)).toEqual(['2', '2', '1', '1'])
    const g = fill(buildMatch([{ lineup: A, first: 2 }, 'A', 'B', 'A', 'B']))
    expect(rows(g)).toEqual(['2', '1', '1', '2'])
  })

  it('mid-set: the rows show the corrected order, the service turns stay where they were', () => {
    // I (A) serves 1:0, loses at A 1; II (B) loses at B 1; III serves 2:1
    const steps = ['A', 'B', 'A']
    const before = fill(buildMatch(steps))
    const after = fill(buildMatch([...steps, { lineup: A, first: 2 }]))
    expect(rows(before)).toEqual(['1', '1', '2', '2'])
    expect(rows(after)).toEqual(['2', '1', '1', '2'])
    // every service box and tick as before: only the players in the rows changed
    expect(marks(after)).toEqual(marks(before))
    expect(boxes(after, 'r1')).toEqual(['1'])
    expect(boxes(after, 'r2')).toEqual(['1'])
    // the next service turns go on from there: III (#1 now) loses at A 2
    const later = fill(buildMatch([...steps, { lineup: A, first: 2 }, 'B']))
    expect(boxes(later, 'r3')).toEqual(['2'])
    expect(rows(later)).toEqual(['2', '1', '1', '2'])
  })

  it('a correction in the set\'s last rally: the final scores go where the rotation had that turn', () => {
    // A's I (#1) serves to 13:0 and loses at 13; B's II serves to 13:20 and
    // loses at 20; A's III (#2) serves from 14:20 to 21:20. In the last
    // rally A's order is corrected (#2 first): that rally is still III's
    // turn, so the final scores go where they go without the correction
    const steps = [...Array(13).fill('A'), 'B', ...Array(19).fill('B'), 'A']
    const plain = fill(buildMatch([...steps, ...Array(7).fill('A')], { finished: true }))
    const corrected = fill(buildMatch([...steps, ...Array(6).fill('A'), { inRally: { lineup: A, first: 2 }, winner: 'A' }], { finished: true }))
    expect([plain.s1_r1_player, plain.s1_r3_player]).toEqual(['1', '2'])
    expect([corrected.s1_r1_player, corrected.s1_r3_player]).toEqual(['2', '1'])
    const circled = (f) => Object.keys(f).filter(k => /^s1_r\d_pt_\d+_circled$/.test(k) && f[k] === 'true').map(k => `${k.split('_')[1]}=${f[k.replace('_circled', '')]}`).sort()
    expect(circled(corrected)).toEqual(circled(plain))
    expect(circled(plain)).toContain('r3=21')
  })

  it('an older line-up (no first server) changes nothing, as before', () => {
    const f = fill(buildMatch([{ lineup: A, first: 2, old: true }]))
    expect(rows(f)).toEqual(['1', '1', '2', '2'])
    const g = fill(buildMatch(['A', 'B', { lineup: A, first: 2, old: true }, 'A']))
    expect(rows(g)).toEqual(['1', '1', '2', '2'])
  })
})
