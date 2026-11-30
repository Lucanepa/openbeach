// Menu › Manual changes › Advanced › "Add an event" for beach (owner,
// 2026-11-30): no "Substitution" type (beach has no substitutions, rule
// 15.2.2); "Lineup" is the team's two players in their service order (rule
// 7.6: player 1 serves first), stored under the set's service order keys as
// every beach line-up in the app (I / III for the team serving first in the
// set, II / IV for the other), not six empty places I to VI, and logged as a
// scored event (snapshot, cloud row, live state). Older data (a substitution
// event, an empty six-place line-up) still shows.
// The real scoring screen over the real Dexie database (fake IndexedDB);
// network off.
import '../helpers/fakeIndexedDb'
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest'
import { render, fireEvent, waitFor, cleanup } from '@testing-library/react'
import '../../i18n_beach'
import { AlertProvider } from '../../contexts_beach/AlertContext_beach'
import { ScaleProvider } from '../../contexts_beach/ScaleContext_beach'
import { LoggingProvider } from '../../contexts_beach/LoggingContext_beach'
import { db } from '../../db_beach/db_beach'
import Scoreboard from '../../components_beach/Scoreboard_beach'
import { UiHost } from '../../ui/volleyui/UiHost.jsx'

class OfflineSocket {
  constructor() { this.readyState = 3 }
  send() {}
  close() {}
  addEventListener() {}
  removeEventListener() {}
}

let saved
beforeAll(() => {
  saved = { WebSocket: globalThis.WebSocket, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT }
  globalThis.WebSocket = OfflineSocket
  globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('offline (test)')))
  globalThis.IS_REACT_ACT_ENVIRONMENT = false
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve())
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
})
beforeEach(async () => {
  cleanup()
  await Promise.all(db.tables.map(t => t.clear()))
})
afterAll(() => {
  cleanup()
  globalThis.WebSocket = saved.WebSocket
  globalThis.fetch = saved.fetch
  globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act
  vi.restoreAllMocks()
})

const button = (text) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text && !b.disabled)
const ofType = async (type) => (await db.events.toArray()).filter(e => e.type === type)

// Set 1 under way: team 1 serves first, team 1's first server is #7
async function addMatch(extraEvents = []) {
  const t1 = await db.teams.add({ name: 'Alpha / Beta' })
  const t2 = await db.teams.add({ name: 'Gamma / Delta' })
  await db.players.bulkAdd([
    { teamId: t1, number: 4, lastName: 'Alpha' }, { teamId: t1, number: 7, lastName: 'Beta' },
    { teamId: t2, number: 1, lastName: 'Gamma' }, { teamId: t2, number: 2, lastName: 'Delta' }
  ])
  const start = new Date(Date.now() - 20 * 60000).toISOString()
  const matchId = await db.matches.add({
    team1Id: t1, team2Id: t2, status: 'live', test: false, seed_key: 'manual_lineup_beach',
    scheduledAt: start, remarks: '', sanctions: {}, manualChanges: [],
    firstServe: 'team1', coinTossTeamA: 'team1', coinTossTeamB: 'team2', team1FirstServe: 7, team2FirstServe: 2
  })
  await db.sets.add({ matchId, index: 1, team1Points: 0, team2Points: 0, finished: false, startTime: start })
  await db.events.add({ matchId, setIndex: 1, type: 'coin_toss', payload: {}, seq: 1, ts: start })
  await db.events.add({ matchId, setIndex: 1, type: 'set_start', payload: { setIndex: 1, startTime: start }, seq: 2, ts: start })
  for (const e of extraEvents) await db.events.add({ matchId, ts: start, ...e })
  return matchId
}

const mount = (matchId) => render(<ScaleProvider><AlertProvider><LoggingProvider><Scoreboard matchId={matchId} /></LoggingProvider></AlertProvider></ScaleProvider>)

async function openMenuItem(label) {
  await waitFor(() => expect(document.querySelector('button[title="Menu"]')).toBeTruthy())
  fireEvent.click(document.querySelector('button[title="Menu"]'))
  await waitFor(() => expect([...document.querySelectorAll('button, [role="menuitem"]')].some(el => el.textContent.trim() === label)).toBe(true))
  fireEvent.click([...document.querySelectorAll('button, [role="menuitem"]')].find(el => el.textContent.trim() === label))
}

async function openAddEvent() {
  await openMenuItem('Manual changes')
  await waitFor(() => expect(button('Advanced')).toBeTruthy())
  fireEvent.click(button('Advanced'))
  await waitFor(() => expect(document.getElementById('newEventType')).toBeTruthy())
}

const choose = (id, value) => fireEvent.change(document.getElementById(id), { target: { value } })

describe('Manual changes › Add an event: beach line-up, no substitution', () => {
  it('the event types have no substitution; "Lineup" asks for player 1 and player 2, not I to VI', async () => {
    mount(await addMatch())
    await openAddEvent()
    const types = [...document.getElementById('newEventType').options]
    expect(types.map(o => o.value)).not.toContain('substitution')
    expect(types.map(o => o.textContent)).not.toContain('Substitution')
    expect(types.map(o => o.value)).toContain('lineup')
    expect(document.querySelector('[data-testid="manual-lineup-order"]')).toBeNull()

    choose('newEventType', 'lineup')
    await waitFor(() => expect(document.querySelector('[data-testid="manual-lineup-order"]')).toBeTruthy())
    const box = document.querySelector('[data-testid="manual-lineup-order"]')
    expect(box.textContent).toContain('Player 1:')
    expect(box.textContent).toContain('Player 2:')
    expect(box.textContent).not.toMatch(/\bVI\b|\bV\b/)
    // player 1 = the team's first server of the coin toss (#7), player 2 the other
    const first = document.getElementById('newEventLineupFirst')
    expect([...first.options].map(o => o.textContent)).toEqual(['#4 Alpha', '#7 Beta'])
    expect(first.value).toBe('7')
    expect(document.querySelector('[data-testid="manual-lineup-second"]').textContent).toBe('#4 Alpha')

    choose('newEventLineupFirst', '4')
    await waitFor(() => expect(document.querySelector('[data-testid="manual-lineup-second"]').textContent).toBe('#7 Beta'))

    // the other team: its own players
    choose('newEventTeam', 'team2')
    await waitFor(() => expect([...document.getElementById('newEventLineupFirst').options].map(o => o.textContent)).toEqual(['#1 Gamma', '#2 Delta']))
    expect(document.getElementById('newEventLineupFirst').value).toBe('2')
    cleanup()
  }, 90000)

  it('the line-up is stored by the set\'s service order: I / III serving first, II / IV the other team', async () => {
    mount(await addMatch())
    await openAddEvent()
    choose('newEventType', 'lineup')
    await waitFor(() => expect(document.getElementById('newEventLineupFirst')).toBeTruthy())
    choose('newEventLineupFirst', '4')
    fireEvent.click(button('Add event'))
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(1))
    const [team1] = await ofType('lineup')
    expect(team1.setIndex).toBe(1)
    expect(team1.payload).toEqual({ team: 'team1', lineup: { I: 4, III: 7 }, isInitial: true, firstServer: 4 })
    // logged as a scored event: its state snapshot (the live state's line-up)
    // and its cloud row
    await waitFor(async () => expect((await db.events.get(team1.id)).stateSnapshot).toBeTruthy())
    expect((await db.events.get(team1.id)).stateSnapshot.lineupA.I.number).toBe(4)
    await waitFor(async () => expect((await db.sync_queue.toArray()).some(j => j.resource === 'event' && JSON.stringify(j.payload || {}).includes('"lineup"'))).toBe(true))
    await waitFor(() => expect(document.body.textContent).toContain('Line-up added: 1 #4, 2 #7.'))

    choose('newEventTeam', 'team2')
    await waitFor(() => expect(document.getElementById('newEventLineupFirst').value).toBe('2'))
    fireEvent.click(button('Add event'))
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(2))
    const team2 = (await ofType('lineup')).find(e => e.payload.team === 'team2')
    expect(team2.payload).toEqual({ team: 'team2', lineup: { II: 2, IV: 1 }, isInitial: true, firstServer: 2 })
    cleanup()
  }, 90000)

  it('other event types still add as before', async () => {
    mount(await addMatch())
    await openAddEvent()
    choose('newEventType', 'sanction')
    fireEvent.click(button('Add event'))
    await waitFor(async () => expect(await ofType('sanction')).toHaveLength(1))
    expect((await ofType('sanction'))[0].payload).toEqual({ team: 'team1', type: 'warning' })
    await waitFor(() => expect(document.body.textContent).toContain('Event added. You can now edit it in the sections above.'))
    cleanup()
  }, 90000)

  it('older data still shows: a substitution event and an empty six-place line-up, no substitution editor', async () => {
    mount(await addMatch([
      { setIndex: 1, type: 'lineup', seq: 3, payload: { team: 'team1', lineup: { I: null, II: null, III: null, IV: null, V: null, VI: null }, isInitial: true } },
      { setIndex: 1, type: 'lineup', seq: 4, payload: { team: 'team2', lineup: { II: 2, IV: 1 }, isInitial: true } },
      { setIndex: 1, type: 'substitution', seq: 5, payload: { team: 'team1', position: 'I', playerOut: null, playerIn: null } }
    ]))
    // Manual changes: the event history has no substitution editor; the
    // delete list still lists the old event
    await openMenuItem('Manual changes')
    await waitFor(() => expect(button('Event history')).toBeTruthy())
    fireEvent.click(button('Event history'))
    fireEvent.click(button('Advanced'))
    await waitFor(() => expect(document.getElementById('newEventType')).toBeTruthy())
    expect(document.body.textContent).not.toMatch(/Edit Substitutions/)
    expect(document.body.textContent).toContain('Set 1 - substitution')
    expect(document.body.textContent).toContain('Set 1 - Lineup A')
    expect(document.body.textContent).toContain('Set 1 - Lineup B')
    cleanup()

    // the action log: both line-ups, the one with players in service order
    mount((await db.matches.toArray())[0].id)
    await openMenuItem('Show action log')
    await waitFor(() => expect(document.body.textContent).toMatch(/lineup set \(1 #2, 2 #1\)/))
    expect(document.body.textContent).toMatch(/lineup set(?! \()/)
    cleanup()
  }, 90000)
})


// The line-up drives the serve (owner, 2026-11-30): a line-up added by hand
// (or the Current set's "Server" switch, now a line-up of the set too) is
// the team's service order for that set, one rule for everything
// (beachLineup_beach teamFirstServer): the ball and the server on this
// screen, the live state (referee I / III, livescore, LedBox), the cloud row
// and the scoresheet. Undo and delete take it back; a reload keeps it. Points
// already played stay (a correction of the recorded order, rule 7.7.2), as
// the switch always did. Older line-ups keep the coin toss's serve.
describe('Manual changes: a line-up drives the serve', () => {
  const settle = () => new Promise(r => setTimeout(r, 450))
  const bAll = (text) => [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === text && !b.disabled)
  // The ball on the scoring screen: "team #number position"
  const ball = () => [...document.querySelectorAll('.court-player')]
    .filter(el => el.querySelector('img[alt="Volleyball"]'))
    .map(el => `${el.dataset.team} #${el.dataset.playerNumber} ${el.dataset.courtPosition}`)
  const place = (team, number) => [...document.querySelectorAll('.court-player')]
    .find(el => el.dataset.team === team && el.dataset.playerNumber === String(number))?.dataset.courtPosition
  const ordered = (seq, team, firstServer, lineup) => ({ setIndex: 1, type: 'lineup', seq, payload: { team, lineup, isInitial: true, firstServer } })

  async function undoLast() {
    fireEvent.keyDown(document, { key: 'Escape' })
    await settle()
    const undo = await waitFor(() => { const b = bAll('Undo')[0]; expect(b).toBeTruthy(); return b }, { timeout: 5000 })
    fireEvent.click(undo)
    await waitFor(() => expect(document.querySelector('[data-testid="undo-confirm"]')).toBeTruthy())
    await settle()
    fireEvent.click(bAll('Undo').at(-1))
  }

  it('player 1 serves: the ball, the live state and the cloud row follow; Undo takes it back', async () => {
    const matchId = await addMatch()
    mount(matchId)
    // the coin toss's order: #7 serves first (I), #4 second (III)
    await waitFor(() => expect(ball()).toEqual(['team1 #7 I']))
    expect(place('team1', 4)).toBe('III')

    await openAddEvent()
    choose('newEventType', 'lineup')
    await waitFor(() => expect(document.getElementById('newEventLineupFirst')).toBeTruthy())
    choose('newEventLineupFirst', '4')
    fireEvent.click(button('Add event'))
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(1))

    // the scoring screen serves by it
    await waitFor(() => expect(ball()).toEqual(['team1 #4 I']))
    expect(place('team1', 7)).toBe('III')
    // the live state (referee, livescore, LedBox) and the cloud row
    const [event] = await ofType('lineup')
    await waitFor(async () => expect((await db.events.get(event.id)).stateSnapshot).toBeTruthy())
    const snap = (await db.events.get(event.id)).stateSnapshot
    expect(snap.serverNumber).toBe(4)
    expect(snap.lineupA.I).toMatchObject({ number: 4, isServing: true })
    expect(snap.lineupA.III).toMatchObject({ number: 7, isServing: false })
    const job = (await db.sync_queue.toArray()).find(j => j.resource === 'event' && j.payload?.type === 'lineup')
    expect(job.payload).toMatchObject({ serve_team: 'team1', serve_player: 4 })
    expect(job.payload.payload.firstServer).toBe(4)
    const servingIn = (lineup) => Object.values(lineup || {}).filter(p => p.isServing).map(p => p.number)
    expect([...servingIn(job.payload.lineup_left), ...servingIn(job.payload.lineup_right)]).toEqual([4])
    // the match's own order (the coin toss's) is untouched
    expect((await db.matches.get(matchId)).team1FirstServe).toBe(7)

    // Undo: the line-up goes, the coin toss's order is back
    await undoLast()
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(0), { timeout: 5000 })
    await waitFor(() => expect(ball()).toEqual(['team1 #7 I']))
    expect(place('team1', 4)).toBe('III')
    cleanup()
  }, 90000)

  it('a reload keeps it; a delete under Manual changes › Advanced takes it back', async () => {
    const matchId = await addMatch([ordered(3, 'team1', 4, { I: 4, III: 7 })])
    mount(matchId)
    await waitFor(() => expect(ball()).toEqual(['team1 #4 I']))
    cleanup()
    // reloaded, with the app's dialog host (the delete asks in it)
    render(<ScaleProvider><AlertProvider><LoggingProvider><Scoreboard matchId={matchId} /><UiHost /></LoggingProvider></AlertProvider></ScaleProvider>)
    await waitFor(() => expect(ball()).toEqual(['team1 #4 I']))

    await openAddEvent()
    await waitFor(() => expect(document.body.textContent).toContain('Set 1 - Lineup A'))
    const row = [...document.querySelectorAll('span')].find(el => el.textContent.trim() === 'Set 1 - Lineup A').parentElement
    fireEvent.click(row.querySelector('button'))
    await waitFor(() => expect(document.querySelector('[data-testid="confirm-accept"]')).toBeTruthy())
    fireEvent.click(document.querySelector('[data-testid="confirm-accept"]'))
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(0), { timeout: 5000 })
    await waitFor(() => expect(ball()).toEqual(['team1 #7 I']))
    cleanup()
  }, 90000)

  it('mid-set: the points stay, the server follows the new order from now on', async () => {
    // 2:1 for team 1: #7 served and lost, team 2 (#2) served and lost:
    // team 1's second service turn, its second server (#4 by the coin toss)
    const matchId = await addMatch([
      { setIndex: 1, type: 'rally_start', seq: 3, payload: { servingTeam: 'team1', servingPlayerNumber: 7 } },
      { setIndex: 1, type: 'point', seq: 4, payload: { team: 'team1' } },
      { setIndex: 1, type: 'rally_start', seq: 5, payload: { servingTeam: 'team1', servingPlayerNumber: 7 } },
      { setIndex: 1, type: 'point', seq: 6, payload: { team: 'team2' } },
      { setIndex: 1, type: 'rally_start', seq: 7, payload: { servingTeam: 'team2', servingPlayerNumber: 2 } },
      { setIndex: 1, type: 'point', seq: 8, payload: { team: 'team1' } }
    ])
    const set = (await db.sets.toArray())[0]
    await db.sets.update(set.id, { team1Points: 2, team2Points: 1 })
    mount(matchId)
    await waitFor(() => expect(ball()).toEqual(['team1 #4 III']))

    await openAddEvent()
    choose('newEventType', 'lineup')
    await waitFor(() => expect(document.getElementById('newEventLineupFirst')).toBeTruthy())
    choose('newEventLineupFirst', '4')
    fireEvent.click(button('Add event'))
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(1))
    // #4 is player 1 now (I), so team 1's second turn is #7's (III)
    await waitFor(() => expect(ball()).toEqual(['team1 #7 III']))
    expect(place('team1', 4)).toBe('I')
    // the cloud row: the server is #7 (second turn), marked at #7 only
    const job = (await db.sync_queue.toArray()).find(j => j.resource === 'event' && j.payload?.type === 'lineup')
    expect(job.payload).toMatchObject({ serve_team: 'team1', serve_player: 7 })
    const servingIn = (lineup) => Object.values(lineup || {}).filter(p => p.isServing).map(p => p.number)
    expect([...servingIn(job.payload.lineup_left), ...servingIn(job.payload.lineup_right)]).toEqual([7])
    // nothing scored or taken back
    expect(await ofType('point')).toHaveLength(3)
    const after = (await db.sets.toArray())[0]
    expect([after.team1Points, after.team2Points]).toEqual([2, 1])
    cleanup()
  }, 90000)

  it('the Current set\'s "Server" switch is a line-up of the set: it serves at once and Undo takes it back', async () => {
    const matchId = await addMatch()
    mount(matchId)
    await waitFor(() => expect(ball()).toEqual(['team1 #7 I']))
    await openMenuItem('Manual changes')
    await waitFor(() => expect(button('Current set')).toBeTruthy())
    fireEvent.click(button('Current set'))
    await waitFor(() => expect(button('Alpha / Beta Server: #7')).toBeTruthy())
    await settle()
    fireEvent.click(button('Alpha / Beta Server: #7'))
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(1), { timeout: 5000 })
    expect((await ofType('lineup'))[0].payload).toEqual({ team: 'team1', lineup: { I: 4, III: 7 }, isInitial: true, firstServer: 4 })
    await waitFor(() => expect(button('Alpha / Beta Server: #4')).toBeTruthy())
    await waitFor(() => expect(ball()).toEqual(['team1 #4 I']))
    // the other team's switch: its own line-up (team 2 receives: II / IV)
    fireEvent.click(button('Gamma / Delta Server: #2'))
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(2), { timeout: 5000 })
    expect((await ofType('lineup')).find(e => e.payload.team === 'team2').payload).toMatchObject({ lineup: { II: 1, IV: 2 }, firstServer: 1 })
    await waitFor(() => expect(place('team2', 1)).toBe('II'))

    await undoLast()
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(1), { timeout: 5000 })
    await waitFor(() => expect(place('team2', 2)).toBe('II'))
    expect(ball()).toEqual(['team1 #4 I'])
    cleanup()
  }, 90000)

  it('a correction while the ball is in play keeps the rally in play: its point is given', async () => {
    const matchId = await addMatch([{ setIndex: 1, type: 'rally_start', seq: 3, payload: { servingTeam: 'team1', servingPlayerNumber: 7 } }])
    mount(matchId)
    await waitFor(() => expect(button('Point A')).toBeTruthy(), { timeout: 8000 })
    await openMenuItem('Manual changes')
    await waitFor(() => expect(button('Current set')).toBeTruthy())
    fireEvent.click(button('Current set'))
    await waitFor(() => expect(button('Alpha / Beta Server: #7')).toBeTruthy())
    await settle()
    fireEvent.click(button('Alpha / Beta Server: #7'))
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(1), { timeout: 5000 })
    fireEvent.keyDown(document, { key: 'Escape' })
    await settle()
    await waitFor(() => expect(button('Point A')).toBeTruthy(), { timeout: 5000 })
    fireEvent.click(button('Point A'))
    await waitFor(async () => expect(await ofType('point')).toHaveLength(1), { timeout: 5000 })
    expect((await ofType('point'))[0].payload.team).toBe('team1')
    // team 1 keeps the serve: its first server by the new order, #4
    await waitFor(() => expect(ball()).toEqual(['team1 #4 I']))
    cleanup()
  }, 90000)

  it('an older line-up (no first server) keeps the coin toss\'s serve, as before', async () => {
    const matchId = await addMatch([{ setIndex: 1, type: 'lineup', seq: 3, payload: { team: 'team1', lineup: { I: 4, III: 7 }, isInitial: true } }])
    mount(matchId)
    await waitFor(() => expect(ball()).toEqual(['team1 #7 I']))
    expect(place('team1', 4)).toBe('III')
    cleanup()
  }, 90000)

  it('in the interval: a line-up of the next set is its order there too, and "Change" goes on from it', async () => {
    const matchId = await addMatch()
    const set1 = (await db.sets.toArray())[0]
    const end = new Date(Date.now() - 5000).toISOString()
    await db.sets.update(set1.id, { team1Points: 21, team2Points: 15, finished: true, endTime: end })
    await db.sets.add({ matchId, index: 2, team1Points: 0, team2Points: 0, finished: false })
    await db.matches.update(matchId, { coinTossWinner: 'team1' })
    await db.events.bulkAdd([
      { matchId, setIndex: 1, type: 'set_end', payload: {}, seq: 3, ts: end },
      // added by hand in the interval: team 1's order for set 2, #4 first
      { matchId, ts: end, ...ordered(4, 'team1', 4, { II: 4, IV: 7 }), setIndex: 2 }
    ])
    mount(matchId)
    const order = (team) => [...document.querySelectorAll('[data-testid="serve-order"]')]
      .find(el => (el.querySelector('[data-testid="serve-order-change"]')?.getAttribute('aria-label') || '').includes(team))
    await waitFor(() => expect(order('Alpha / Beta')).toBeTruthy(), { timeout: 8000 })
    expect(order('Alpha / Beta').textContent).toContain('1 · #4 Alpha')
    expect(order('Gamma / Delta').textContent).toContain('1 · #2 Delta')
    await settle()
    // team 1 has a line-up of set 2: its "Change" is a line-up too
    fireEvent.click(order('Alpha / Beta').querySelector('[data-testid="serve-order-change"]'))
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(2), { timeout: 5000 })
    expect((await ofType('lineup')).at(-1)).toMatchObject({ setIndex: 2, payload: { team: 'team1', firstServer: 7 } })
    await waitFor(() => expect(order('Alpha / Beta').textContent).toContain('1 · #7 Beta'))
    expect((await db.matches.get(matchId)).team1FirstServe).toBe(7)
    await settle()
    // team 2 has none: the interval's own order, as before
    fireEvent.click(order('Gamma / Delta').querySelector('[data-testid="serve-order-change"]'))
    await waitFor(async () => expect((await db.matches.get(matchId)).team2FirstServe).toBe(1))
    expect(await ofType('lineup')).toHaveLength(2)
    cleanup()
  }, 90000)

  it('a line-up is for the set being played: the set field offers only that set', async () => {
    const matchId = await addMatch()
    const set1 = (await db.sets.toArray())[0]
    await db.sets.update(set1.id, { team1Points: 21, team2Points: 15, finished: true })
    await db.sets.add({ matchId, index: 2, team1Points: 0, team2Points: 0, finished: false })
    await db.events.add({ matchId, setIndex: 2, type: 'set_start', payload: { setIndex: 2 }, seq: 3, ts: new Date().toISOString() })
    mount(matchId)
    await openAddEvent()
    const setOptions = () => [...document.getElementById('newEventSet').options].map(o => o.textContent)
    expect(setOptions()).toEqual(['Set 1', 'Set 2'])
    choose('newEventType', 'lineup')
    await waitFor(() => expect(setOptions()).toEqual(['Set 2']))
    choose('newEventLineupFirst', '4')
    fireEvent.click(button('Add event'))
    await waitFor(async () => expect(await ofType('lineup')).toHaveLength(1))
    // set 2: team 2 serves first, team 1 at II / IV
    expect((await ofType('lineup'))[0]).toMatchObject({ setIndex: 2, payload: { team: 'team1', lineup: { II: 4, IV: 7 }, firstServer: 4 } })
    cleanup()
  }, 90000)
})
