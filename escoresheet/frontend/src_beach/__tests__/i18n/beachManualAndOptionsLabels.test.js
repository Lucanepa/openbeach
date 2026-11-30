import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import en from '../../i18n_beach/locales/en.json'
import de from '../../i18n_beach/locales/de.json'
import deCH from '../../i18n_beach/locales/de-CH.json'
import fr from '../../i18n_beach/locales/fr.json'
import it_ from '../../i18n_beach/locales/it.json'

// Owner answers of 2026-11-30 (follow-ups of #55):
//  - Manual changes › Add event: no "Substitution" type, its keys gone;
//  - the Options labels: fr «Configurer les touches», it «Configura i tasti»,
//    it «Modalità display» (and the other missing Italian accents), French
//    Options labels no longer English; the guide quotes the labels as the
//    Options show them;
//  - the technical time-out at 21 in sets 1 and 2 is in every match: the
//    guide says so.

const LOCALES = { en, de, 'de-CH': deCH, fr, it: it_ }
const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj)
const flatten = (obj, prefix = '') => Object.entries(obj || {}).flatMap(([k, v]) =>
  v && typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]])

describe('Manual changes: no substitution keys, a beach line-up', () => {
  const gone = [
    'scoreboard.manual.typeSubstitution', 'scoreboard.manual.subsHint', 'scoreboard.manual.out', 'scoreboard.manual.in',
    'scoreboard.confirm.deleteSubstitutionEvent',
    'scoreboard.actions.substitution', 'scoreboard.actions.exceptionalSubstitution', 'scoreboard.actions.substitutionDetail'
  ]
  it.each(Object.keys(LOCALES))('%s has none of the substitution keys', (l) => {
    for (const key of gone) expect(get(LOCALES[l], key), `${l} ${key}`).toBeUndefined()
  })

  it('the scoring screen uses none of them, and offers no substitution event', () => {
    const src = readFileSync(resolve(__dirname, '../../components_beach/Scoreboard_beach.jsx'), 'utf8')
    for (const key of gone) expect(src).not.toContain(`'${key}'`)
    expect(src).not.toMatch(/value="substitution"/)
    expect(src).not.toMatch(/'substitution'/)
  })

  it.each(Object.keys(LOCALES))('%s words the line-up as player 1 / player 2', (l) => {
    const m = LOCALES[l].scoreboard.manual
    expect(m.lineupPlayer).toMatch(/\{\{n\}\}/)
    expect(m.lineupHint).toMatch(/1/)
    expect(m.lineupHint).not.toMatch(/\bVI\b/)
  })
})

describe('Options labels', () => {
  it('fr «Configurer les touches», it «Configura i tasti», it «Modalità display»', () => {
    expect(fr.options.configureKeys).toBe('Configurer les touches')
    expect(it_.options.configureKeys).toBe('Configura i tasti')
    expect(it_.options.displayMode).toBe('Modalità display')
    expect(it_.options.screenMode).toBe('Modalità schermo')
  })

  it('no Italian Options text misses its accent', () => {
    for (const [key, v] of flatten(it_.options, 'options.')) {
      expect(v, key).not.toMatch(/\bmodalita\b/i)
      expect(v, key).not.toMatch(/\be (premuto|assegnato|fatta|stato|stata)\b/)
      expect(v, key).not.toMatch(/\b(piu|puo|gia|perche)\b/i)
    }
  })

  it('no French Options label is the English one (names and codes excepted)', () => {
    const same = new Set(['Options', 'Auto', 'Auto ({{mode}})', 'WebSocket', 'E-ink', 'Smartphone', 'Livescore', 'Cloud (backend.openvolley.app)', 'Lucide (ISC) · Phosphor (MIT)'])
    for (const [key, v] of flatten(en.options, 'options.')) {
      const f = get(fr, key)
      if (same.has(v)) continue
      expect(f, key).not.toBe(v)
    }
    // the bad machine translations of «Options» are gone
    const all = flatten(fr.options).map(([, v]) => v).join('\n')
    expect(all).not.toMatch(/correspondance|Raccords de touches|Configuration des clés|travailleur de service|Confirm Restore/)
    const allIt = flatten(it_.options).map(([, v]) => v).join('\n')
    expect(allIt).not.toMatch(/abbinamento|Legami con i tasti|Configurazione delle chiavi|Allow referee tablets|Start the live server/)
  })

  it.each(Object.keys(LOCALES))('%s: the guide quotes the Options labels as the Options show them', (l) => {
    const d = LOCALES[l]
    const tip = d.interactiveGuide.shortcuts.customizeTip
    expect(tip).toContain(d.options.keyboardShortcuts)
    expect(tip).toContain(d.options.configureKeys)
    const s = d.interactiveGuide.settings
    expect(s.display).toBe(d.options.displayMode)
    expect(s.accidentalRally).toBe(d.options.checkAccidentalRallyStart)
    expect(s.accidentalPoint).toBe(d.options.checkAccidentalPointAward)
    expect(s.autoBackup).toBe(d.options.autoBackup)
    expect(s.eventBackup).toBe(d.options.autoDownloadAtSetEnd)
  })
})

describe('the guide: the technical time-out is in every match', () => {
  const everyMatch = {
    en: /every match \(official and test matches alike\)/,
    de: /in jedem Spiel \(offizielles Spiel wie Testspiel\)/,
    'de-CH': /i jedem Spiil \(offiziells Spiil wie Testspiil\)/,
    fr: /dans chaque match \(match officiel comme match amical\)/,
    it: /in ogni partita \(ufficiale o test\)/
  }
  it.each(Object.keys(LOCALES))('%s', (l) => {
    const tip = LOCALES[l].interactiveGuide.scoreboard.toTip
    expect(tip).toMatch(everyMatch[l])
    expect(tip).toMatch(/21/)
  })
})
