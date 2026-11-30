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
    expect(team1.payload).toEqual({ team: 'team1', lineup: { I: 4, III: 7 }, isInitial: true })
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
    expect(team2.payload).toEqual({ team: 'team2', lineup: { II: 2, IV: 1 }, isInitial: true })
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
