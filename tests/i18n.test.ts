import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { initialLanguage, languageDefaults, setLanguage, t } from '../src/i18n'
import { fingerName, fullName, keyName, library, localizeSong, setNoteLetters, strings } from '../src/music'
import { notation, glyphName } from '../src/notation'
import { evaluate, practiceAdvice } from '../src/analysis'

afterEach(() => {
  setLanguage('pt-BR')
  setNoteLetters(false)
})

test('New profiles follow the browser, saved choices and pre-language profiles take priority', () => {
  assert.deepEqual(initialLanguage({}, 'en-GB'), { language: 'en-US', letters: true })
  assert.deepEqual(initialLanguage({}, 'pt-BR'), { language: 'pt-BR', letters: false })
  assert.deepEqual(initialLanguage({ letters: true }, 'en-US'), { language: 'pt-BR', letters: true })
  assert.deepEqual(initialLanguage({ language: 'en-US', letters: false }, 'pt-BR'), { language: 'en-US', letters: false })
  assert.equal(languageDefaults('pt-BR').letters, false)
  assert.equal(languageDefaults('en-US').letters, true)
})

test('Both languages allow both note systems without changing pitches, spelling or timing', () => {
  const original = library[0]
  for (const language of ['en-US', 'pt-BR'] as const) {
    setLanguage(language)
    const english = language === 'en-US'
    for (const letters of [true, false]) {
      setNoteLetters(letters)
      const piece = localizeSong(original)
      assert.equal(piece.name, english ? 'Ode to Joy' : 'Ode à Alegria')
      assert.equal(keyName(piece), (letters ? 'D' : 'Ré') + (english ? ' major' : ' maior'))
      assert.equal(fingerName(1), english ? 'Index' : 'Indicador')
      assert.equal(notation(piece).bars[0][0].label, letters ? 'F♯' : 'Fá♯')
      assert.equal(glyphName(70, -1, { letter: 6, alter: -1 }), letters ? 'B♭' : 'Si♭')
      assert.deepEqual(strings.map(n => fullName(n)), letters ? ['G3','D4','A4','E5'] : ['Sol3','Ré4','Lá4','Mi5'])
      assert.equal(piece.notes, original.notes)
    }
  }
})

test('Switching languages preserves part selection, imported titles and independent note preferences', () => {
  const round = library.find(s => s.id === 'round')!
  setLanguage('en-US')
  const english = localizeSong(round)
  assert.equal(english.info, 'Violin 2')
  assert.equal(english.part, round.part)
  assert.equal(english.levels, round.levels)
  const imported = { ...round, imported: true, name: 'Meu estudo', composer: 'Maria' }
  assert.equal(localizeSong(imported).name, imported.name)
  assert.equal(localizeSong(imported).composer, imported.composer)
  setLanguage('pt-BR')
  assert.equal(localizeSong(english).info, 'Violino 2')
})

test('New assessment history can be displayed in another language', () => {
  const result = evaluate(library[0], 96, 0, 3, [])
  assert.match(result.advice[0], /microfone/)
  setLanguage('en-US')
  const advice = practiceAdvice(result.feedback!, result.count, result.worst, result.bpm, result.latency)
  assert.match(advice[0], /microphone/)
  assert.equal(t('Progresso', 'Progress'), 'Progress')
})
