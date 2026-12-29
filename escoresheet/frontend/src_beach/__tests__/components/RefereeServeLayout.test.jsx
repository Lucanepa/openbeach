import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act, waitFor, fireEvent, screen } from '@testing-library/react'

// The referee court's layout contract (owner, 2026-10-08: "here ball can be
// smaller, and the serve can get much more space that is there"):
// - the serve ball is clearly smaller than a player disc and sits outside the
//   server's disc, with room kept for it inside the players' column;
// - the SERVE block beside the big score has a slot on both sides (nothing
//   moves when the serve changes side) and shows on the serving team's side,
//   in both referee views;
// - the block's number is as big as the score row allows, never taller.

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key, fallback) => (typeof fallback === 'string' ? fallback : key), i18n: { language: 'en', changeLanguage: () => {} } })
}))
vi.mock('../../i18n', () => ({ default: { language: 'en', changeLanguage: () => {} } }))
vi.mock('../../contexts_beach/AlertContext_beach', () => ({ useAlert: () => ({ showAlert: vi.fn() }) }))
vi.mock('../../hooks_beach/useSyncQueue_beach', () => ({ useSyncQueue: () => ({ syncStatus: 'idle', retryErrors: vi.fn() }) }))
vi.mock('../../lib_beach/supabaseClient_beach', () => ({ supabase: null }))
vi.mock('../../lib_beach/apiClient_beach', () => ({ apiFrom: () => { throw new Error('no cloud') } }))
// vmin(v) = 10 v px: a 1000 px tablet at 100 %
vi.mock('../../hooks_beach/useScaledLayout_beach', () => ({ useScaledLayout: () => ({ vmin: (v) => v * 10, scaleFactor: 1 }) }))
vi.mock('../../components_beach/WsDebugOverlay_beach', () => ({ default: () => null }))
vi.mock('../../utils_beach/backendConfig_beach', async (importOriginal) => ({
  ...(await importOriginal()),
  isBackendAvailable: () => false,
  isVenueMode: () => true
}))

const relay = vi.hoisted(() => ({ subscriber: null }))
vi.mock('../../utils_beach/serverDataSync_beach', () => ({
  getMatchData: () => new Promise(() => {}),
  subscribeToMatchData: (_id, cb) => { relay.subscriber = cb; return () => { relay.subscriber = null } },
  listAvailableMatches: async () => ({ success: true, matches: [] }),
  getWebSocketStatus: () => 'connected',
  forceReconnect: vi.fn()
}))
vi.mock('../../hooks_beach/useRealtimeConnection_beach', async (importOriginal) => {
  const real = await importOriginal()
  return {
    ...real,
    useRealtimeConnection: () => ({
      status: real.CONNECTION_STATUS.CONNECTED,
      activeConnection: 'websocket',
      error: null,
      lastUpdate: null,
      forceReconnect: vi.fn()
    })
  }
})

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }

const {
  default: Referee,
  REF_DISC_VMIN, REF_BALL_VMIN, REF_BALL_GAP_VMIN, REF_SERVE_SLOT_VMIN, REF_SERVE_SLOT_MAX
} = await import('../../components_beach/Referee_beach')

const px = (v) => parseFloat(String(v))

// Team A (team1) on the left for the 2nd referee; servingTeam picks the side
function bundle(servingTeam) {
  const lineupA = { I: { number: 7, isServing: servingTeam === 'team1', sanctions: [] }, III: { number: 12, isServing: false, sanctions: [] } }
  const lineupB = { II: { number: 3, isServing: false, sanctions: [] }, IV: { number: 21, isServing: servingTeam === 'team2', sanctions: [] } }
  return {
    success: true,
    match: { id: 'match_seed', status: 'live', coinTossTeamA: 'team1', firstServe: 'team1' },
    team1: { name: 'Müller/Weber', color: '#2563eb' },
    team2: { name: 'Schmidt/Fischer', color: '#dc2626' },
    team1Players: [{ number: 7 }, { number: 12 }],
    team2Players: [{ number: 3 }, { number: 21 }],
    sets: [{ index: 1, team1Points: 14, team2Points: 13, finished: false, servingTeam }],
    events: [],
    liveState: {
      updated_at: new Date().toISOString(), current_set: 1, points_a: 14, points_b: 13,
      side_a: 'left', match_status: 'live', lineup_a: lineupA, lineup_b: lineupB
    }
  }
}

const settle = () => act(async () => { await new Promise(r => setTimeout(r, 200)) })

async function mount(servingTeam) {
  const view = render(<Referee matchId="match_seed" onExit={() => {}} isMasterMode={false} />)
  await waitFor(() => expect(relay.subscriber).toBeTypeOf('function'))
  await act(async () => { relay.subscriber(bundle(servingTeam)) })
  await settle()
  await waitFor(() => expect(document.querySelector('[data-diag="referee-score"]')).not.toBeNull())
  return view
}

const slot = (side) => document.querySelector(`[data-serve-slot="${side}"]`)
const block = (side) => document.querySelector(`[data-serve-block="${side}"]`)
const ball = () => document.querySelector('img[alt="Ball"]')

// The score row's height, as the browser lays it out (jsdom has no layout)
let rowHeight = 0
const clientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')

describe('Referee_beach: serve ball and SERVE block layout', () => {
  beforeEach(() => {
    relay.subscriber = null
    rowHeight = 0
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1000 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get() { return this.dataset?.diag === 'referee-score' ? rowHeight : 0 }
    })
  })
  afterEach(() => {
    if (clientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', clientHeight)
  })

  it('the serve ball is clearly smaller than a player disc (55-65 %)', async () => {
    await mount('team1')
    const disc = ball().closest('[data-player-disc]')
    const ratio = px(ball().style.width) / px(disc.style.width)
    expect(px(disc.style.width)).toBe(REF_DISC_VMIN * 10)
    expect(ratio).toBeGreaterThanOrEqual(0.55)
    expect(ratio).toBeLessThanOrEqual(0.65)
    expect(px(ball().style.height)).toBe(px(ball().style.width))
  })

  it('the ball sits outside the disc on the back-line side, with its room kept in the column', async () => {
    await mount('team1')
    // Left team serving (2nd referee view): the ball left of the disc
    expect(ball().dataset.serveBall).toBe('left')
    expect(ball().style.right).toBe(`calc(100% + ${REF_BALL_GAP_VMIN * 10}px)`)
    expect(ball().style.left).toBe('auto')
    // Every disc keeps the ball's room on both sides (its side margins)
    const discs = document.querySelectorAll('[data-player-disc]')
    expect(discs.length).toBe(4)
    for (const disc of discs) {
      expect(px(disc.style.marginLeft)).toBeGreaterThanOrEqual((REF_BALL_VMIN + REF_BALL_GAP_VMIN) * 10)
      expect(px(disc.style.marginRight)).toBeGreaterThanOrEqual((REF_BALL_VMIN + REF_BALL_GAP_VMIN) * 10)
    }
    // ... and the court's halves never grow with a long name
    const court = document.querySelector('[data-player-stack="left"]').parentElement.parentElement
    expect(court.style.gridTemplateColumns).toBe('minmax(0, 1fr) minmax(0, 1fr)')
    for (const side of ['left', 'right']) {
      const stack = document.querySelector(`[data-player-stack="${side}"]`)
      expect(stack.style.width).toBe('100%')
      expect(stack.style.minWidth).toBe('0px')
    }
  })

  it('reserves a SERVE slot on both sides of the score and shows the block on the serving side', async () => {
    await mount('team1')
    const row = document.querySelector('[data-diag="referee-score"]')
    // The score's column first (auto, never squeezed), the two equal slots
    // share what is left up to their width: the block never covers the score
    const slotWidth = `min(${REF_SERVE_SLOT_VMIN * 10}px, ${REF_SERVE_SLOT_MAX})`
    expect(row.dataset.columns).toBe(`minmax(0, ${slotWidth}) auto minmax(0, ${slotWidth})`)
    const digits = row.querySelector('[data-score-digits]')
    expect(digits.style.minWidth).toBe('min-content')
    // Two digits a side reserved, whatever the score (nothing moves at 10)
    const [leftScore, , rightScore] = digits.children
    expect(leftScore.style.minWidth).toBe('calc(2ch + 5px)')
    expect(rightScore.style.minWidth).toBe('calc(2ch + 5px)')
    // The block's text is sized to the slot's width too
    expect(slot('left').style.containerType).toBe('inline-size')
    expect(slot('left')).not.toBeNull()
    expect(slot('right')).not.toBeNull()
    // The slots are the row's first and last cells, the score between them
    expect(row.firstElementChild).toBe(slot('left'))
    expect(row.lastElementChild).toBe(slot('right'))
    expect(block('left')).not.toBeNull()
    expect(block('right')).toBeNull()
    expect(slot('right').getAttribute('aria-hidden')).toBe('true')
    // The server's number and place in the serve order
    expect(block('left').querySelector('[data-serve-number]').textContent).toBe('7')
    expect(block('left').querySelector('[data-serve-order]').textContent).toBe('I')
    expect(screen.getByRole('status', { name: 'Serve 7' })).toBe(block('left'))
  })

  it('the block follows the serving team to the right, and to the other side in the 1st referee view', async () => {
    await mount('team2')
    expect(block('right')).not.toBeNull()
    expect(block('left')).toBeNull()
    expect(block('right').querySelector('[data-serve-number]').textContent).toBe('21')
    expect(block('right').querySelector('[data-serve-order]').textContent).toBe('IV')
    expect(ball().dataset.serveBall).toBe('right')
    expect(ball().style.left).toBe(`calc(100% + ${REF_BALL_GAP_VMIN * 10}px)`)
    // The 1st referee sees the court from the other side
    const row = document.querySelector('[data-diag="referee-score"]')
    const columns = row.dataset.columns
    expect(columns).toMatch(/^minmax\(0, min\(.+\)\) auto minmax\(0, min\(.+\)\)$/)
    fireEvent.click(screen.getByRole('button', { name: /^1 / }))
    await settle()
    expect(block('left')).not.toBeNull()
    expect(block('right')).toBeNull()
    expect(ball().dataset.serveBall).toBe('left')
    // Same reserved slots: nothing moves
    expect(row.dataset.columns).toBe(columns)
  })

  it('the SERVE number fits the score row (never makes it taller)', async () => {
    rowHeight = 114
    await mount('team1')
    await waitFor(() => expect(px(block('left').querySelector('[data-serve-number]').dataset.maxPx)).toBeGreaterThan(0))
    const row = document.querySelector('[data-diag="referee-score"]')
    const b = block('left')
    // The largest the text gets (the slot's width can make it smaller)
    const number = px(b.querySelector('[data-serve-number]').dataset.maxPx)
    const label = px(b.querySelector('[data-serve-label]').dataset.maxPx)
    const used = number * 0.95 + label + px(b.style.gap) + 2 * px(b.style.paddingTop) + 2 * px(b.style.borderTopWidth)
    expect(used).toBeLessThanOrEqual(rowHeight - 2 * px(row.style.paddingTop))
    // ... and bigger than the old 6 vmin box
    expect(number).toBeGreaterThan(60)
  })
})

// A line-up of plain shirt numbers from the match's events (a line-up added
// by hand under Manual changes, no live state yet): the ball at the set's
// server only, not beside both players of the serving team (2026-11-30).
describe('Referee_beach: a plain-number line-up', () => {
  beforeEach(() => { relay.subscriber = null })

  it('shows one serve ball, at the server', async () => {
    render(<Referee matchId="match_seed" onExit={() => {}} isMasterMode={false} />)
    await waitFor(() => expect(relay.subscriber).toBeTypeOf('function'))
    await act(async () => {
      relay.subscriber({
        ...bundle('team1'),
        liveState: null,
        sets: [{ index: 1, team1Points: 3, team2Points: 2, finished: false, servingTeam: 'team1', serverNumber: 12 }],
        events: [
          { type: 'lineup', setIndex: 1, seq: 1, payload: { team: 'team1', lineup: { I: 12, III: 7 }, isInitial: true } },
          { type: 'lineup', setIndex: 1, seq: 2, payload: { team: 'team2', lineup: { II: 3, IV: 21 }, isInitial: true } }
        ]
      })
    })
    await settle()
    await waitFor(() => expect(document.querySelectorAll('[data-player-disc]').length).toBe(4))
    const balls = document.querySelectorAll('img[alt="Ball"]')
    expect(balls.length).toBe(1)
    expect(balls[0].closest('[data-player-disc]').textContent).toContain('12')
  })
})

// A line-up of the set that names its first server (Manual changes › Add
// event › Lineup, the Current set's "Server" switch; owner 2026-11-30) is the
// team's service order: from the match's events (no live state yet) the
// referee shows it under the set's keys of now, as the scorer's live state
// does, not the keys stored when it was added ("Switch service" since: team 2
// serves first, so team 1 is II / IV). An older line-up shows as stored.
describe('Referee_beach: a line-up of the set from the events', () => {
  beforeEach(() => { relay.subscriber = null })

  // the place in the serve order a team 1 player's disc has
  const disc = (number) => [...document.querySelectorAll('[data-player-disc]')]
    .find(el => el.textContent.includes(number) && ['I', 'II', 'III', 'IV'].includes(el.dataset.playerDisc) &&
      el.closest('[data-player-stack="left"]'))?.dataset.playerDisc
  const send = async (team1Payload, extraEvents = []) => {
    render(<Referee matchId="match_seed" onExit={() => {}} isMasterMode={false} />)
    await waitFor(() => expect(relay.subscriber).toBeTypeOf('function'))
    await act(async () => {
      relay.subscriber({
        ...bundle('team1'),
        match: { id: 'match_seed', status: 'live', coinTossTeamA: 'team1', firstServe: 'team2', team1FirstServe: 7, team2FirstServe: 3 },
        liveState: null,
        sets: [{ index: 1, team1Points: 3, team2Points: 2, finished: false, servingTeam: 'team1', serverNumber: 12 }],
        events: [{ type: 'lineup', setIndex: 1, seq: 1, payload: team1Payload }, ...extraEvents]
      })
    })
    await settle()
    await waitFor(() => expect(document.querySelectorAll('[data-player-disc]').length).toBe(4))
  }

  it('the service order line-up: player 1 at II (team 2 serves first now), the ball at the server', async () => {
    await send({ team: 'team1', lineup: { I: 12, III: 7 }, isInitial: true, firstServer: 12 })
    expect(disc('12')).toBe('II')
    expect(disc('7')).toBe('IV')
    expect(block('left').querySelector('[data-serve-number]').textContent).toBe('12')
    expect(block('left').querySelector('[data-serve-order]').textContent).toBe('II')
    const balls = document.querySelectorAll('img[alt="Ball"]')
    expect(balls.length).toBe(1)
    expect(balls[0].closest('[data-player-disc]').textContent).toContain('12')
  })

  it('the players keep their sanction cards (a warning on #7)', async () => {
    await send({ team: 'team1', lineup: { I: 12, III: 7 }, isInitial: true, firstServer: 12 }, [
      { type: 'sanction', setIndex: 1, seq: 2, ts: new Date().toISOString(), payload: { team: 'team1', type: 'warning', playerNumber: 7 } }
    ])
    const card = (number) => [...document.querySelectorAll('[data-player-disc]')]
      .find(el => el.querySelector('[data-disc-number]')?.textContent === number && el.closest('[data-player-stack="left"]'))
      ?.innerHTML.includes('rgb(253, 224, 71)') // the yellow card
    expect(card('7')).toBe(true)
    expect(card('12')).toBe(false)
  })

  it('an older line-up (no first server) as stored, as before', async () => {
    await send({ team: 'team1', lineup: { I: 12, III: 7 }, isInitial: true })
    expect(disc('12')).toBe('I')
    expect(disc('7')).toBe('III')
  })
})
