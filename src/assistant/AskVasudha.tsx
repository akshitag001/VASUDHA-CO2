import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useApp } from '../state/AppState'
import { LANGS, loadDict, makeT, type TKey } from '../i18n'
import type { Lang } from '../lib/format'
import { buildContext } from './context'
import { createSpeechQueue, playReply, startRecording, supportsRecording } from './voice'
import { readAnswer } from './stream'
import './ask.css'

type Fact = { label: string; value: string; href: string }
type Turn = { id: number; question: string; lang: Lang; facts: Fact[]; answer?: string; complete?: boolean; error?: TKey }
type Phase = 'idle' | 'requesting' | 'listening' | 'auto' | 'transcribing' | 'thinking' | 'loadingAudio' | 'speaking'
const starterByPage: Record<string, TKey> = { '/money': 'ask.money', '/pooling': 'ask.pool', '/offer': 'ask.offer' }

function failure(error: unknown): TKey {
  const code = error instanceof Error ? error.message : ''
  if (code === '429' || code === 'rate_limited') return 'ask.rate'
  if (code === '503' || code === 'unavailable') return 'ask.unavailable'
  if (code === '422') return 'ask.noSpeech'
  return 'ask.failed'
}

async function request(path: string, body: BodyInit, type: string, signal: AbortSignal) {
  const response = await fetch(path, { method: 'POST', body, signal, headers: { 'Content-Type': type } })
  if (!response.ok) throw new Error(String(response.status))
  return response
}

export default function AskVasudha() {
  const { village, analysis, state, lang, setLang, t } = useApp()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [interim, setInterim] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  const [notice, setNotice] = useState<TKey | null>(null)
  const [conversationLang, setConversationLang] = useState(lang)
  const dialog = useRef<HTMLDialogElement>(null)
  const launcher = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)
  const active = useRef<AbortController | null>(null)
  const finish = useRef<(() => void) | null>(null)
  const savedAudio = useRef<Blob | null>(null)
  const sendOnFinish = useRef(false)
  const seq = useRef(0)
  const canRecord = supportsRecording()

  // Keep completed turns when switching language, and end any in-flight speech.
  if (conversationLang !== lang) {
    setConversationLang(lang)
    setPhase('idle')
    setNotice(null)
    setTurns((items) => items.map((item) => item.complete || item.error ? item : { ...item, error: 'ask.stopped' }))
  }
  useLayoutEffect(() => () => {
    active.current?.abort()
    finish.current = null
    savedAudio.current = null
  }, [lang])
  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])
  useEffect(() => {
    if (list.current && followLatest.current) list.current.scrollTop = list.current.scrollHeight
  }, [turns, phase, open, notice])

  function stop() {
    active.current?.abort()
    active.current = null
    finish.current = null
    savedAudio.current = null
    sendOnFinish.current = false
    setPhase('idle')
    setTurns((items) => items.map((item) => item.complete || item.error ? item : { ...item, error: 'ask.stopped' }))
  }

  function close() {
    stop()
    dialog.current?.close()
    setOpen(false)
    launcher.current?.focus()
  }

  function newTask() {
    stop()
    setNotice(null)
    const task = new AbortController()
    active.current = task
    return task.signal
  }

  async function ask(raw: string, voice: boolean, signal: AbortSignal) {
    const question = raw.trim().slice(0, 1500)
    if (!question || signal.aborted) return
    const id = ++seq.current
    const replyLang = !voice && lang === 'en' && /\p{Script=Devanagari}/u.test(question) ? 'hi' : lang
    const translate = replyLang === lang ? t : await loadDict(replyLang).then(makeT, () => t)
    if (signal.aborted) return
    const { context, facts, localAnswer } = buildContext({
      village, analysis, state: { ...state, lang: replyLang }, path: pathname,
      question, previousQuestion: turns.at(-1)?.question, t: translate,
    })
    const history = turns.filter((turn) => turn.complete && turn.answer).slice(-4).flatMap((turn) => [
      { role: 'user', text: turn.question }, { role: 'assistant', text: turn.answer!.slice(0, 1800) },
    ])
    followLatest.current = true
    setTurns((items) => [...items, { id, question, lang: replyLang, facts }])
    setPhase('thinking')
    const speech = voice ? createSpeechQueue({
      signal,
      synthesize: async (text, audioSignal) => {
        const audio = await request('/api/speak', JSON.stringify({ text, lang: replyLang }), 'application/json', audioSignal)
        return audio.blob()
      },
      play: (audio, audioSignal) => playReply(audio, audioSignal, () => setPhase('speaking')),
      onWaiting: () => setPhase('loadingAudio'),
      onError: (error) => setNotice(failure(error) === 'ask.rate' ? 'ask.rate' : 'ask.audioFailed'),
    }) : undefined
    try {
      const append = (delta: string) => {
        setTurns((items) => items.map((item) => item.id === id ? { ...item, answer: (item.answer ?? '') + delta } : item))
        speech?.append(delta)
      }
      if (localAnswer) append(localAnswer)
      else {
        const response = await request('/api/ask', JSON.stringify({ question, context, lang: replyLang, history, stream: true }), 'application/json', signal)
        await readAnswer(response, signal, append)
      }
      if (signal.aborted) return
      setTurns((items) => items.map((item) => item.id === id ? { ...item, complete: true } : item))
      await speech?.finish()
    } catch (error) {
      speech?.cancel()
      if (!signal.aborted) setTurns((items) => items.map((item) => item.id === id ? { ...item, error: failure(error) } : item))
    } finally {
      if (!signal.aborted) setPhase('idle')
    }
  }

  function send(question: string) {
    if (!question.trim()) return
    setDraft('')
    void ask(question, false, newTask())
  }

  async function transcribe(blob: Blob, signal: AbortSignal) {
    savedAudio.current = null
    setPhase('transcribing')
    try {
      const response = await request('/api/listen?lang=' + lang, blob, blob.type, signal)
      const { text } = await response.json()
      if (signal.aborted) return
      if (typeof text !== 'string' || !text.trim()) throw new Error('422')
      await ask(text, true, signal)
    } catch (error) {
      if (!signal.aborted) { setNotice(failure(error)); setPhase('idle') }
    }
  }

  async function record() {
    const signal = newTask()
    setInterim('')
    setPhase('requesting')
    try {
      const end = await startRecording(signal, (blob) => {
        finish.current = null
        if (sendOnFinish.current) void transcribe(blob, signal)
        else { savedAudio.current = blob; setPhase('auto') }
      }, () => { setPhase('idle'); setNotice('ask.noSpeech') }, { lang: lang + '-IN', update: setInterim })
      if (!signal.aborted) { finish.current = end; setPhase('listening') }
    } catch (error) {
      if (signal.aborted) return
      setNotice(error instanceof DOMException && error.name === 'NotAllowedError' ? 'ask.permission' : 'ask.noMic')
      setPhase('idle')
    }
  }

  function finishRecording() {
    if (savedAudio.current && active.current) void transcribe(savedAudio.current, active.current.signal)
    else { sendOnFinish.current = true; finish.current?.() }
  }

  const name = village ? (lang === 'hi' && village.nameHi ? village.nameHi : village.name) : t('ask.general')
  const starters: TKey[] = village ? [starterByPage[pathname] ?? 'ask.prompt', 'ask.source'] : ['ask.guide']
  const capturing = phase === 'listening' || phase === 'auto'

  return (
    <div className="no-print">
      <button ref={launcher} className="ask-launch btn" type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 18.5 3 22l5-2.7c1.1.4 2.5.7 4 .7 5.3 0 9-3.7 9-8.5S17.1 3 12 3s-9 3.7-9 8.5c0 2.1.7 4 2.2 5.5Z"/><path d="M7.5 10h9m-9 4h6"/></svg>
        {t('ask.title')}
      </button>
      <dialog ref={dialog} className="ask-dialog no-print" aria-labelledby="ask-heading" onCancel={(e) => { e.preventDefault(); close() }}>
        <header className="ask-head">
          <div><p className="kicker">{name}</p><h2 id="ask-heading">{t('ask.title')}</h2></div>
          <label className="ask-language">
            <span>{t('ask.language')}</span>
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              {LANGS.map(language => <option key={language.code} lang={language.code} value={language.code}>{language.name}</option>)}
            </select>
          </label>
          <button type="button" className="btn btn-ghost" onClick={close}>{t('app.close')}</button>
        </header>
        <div className="ask-body" ref={list} onScroll={(event) => {
          const body = event.currentTarget
          followLatest.current = body.scrollHeight - body.scrollTop - body.clientHeight < 32
        }}>
          {!turns.length && <div className="ask-start">
            {starters.map((key) => <button type="button" key={key} onClick={() => send(t(key))}>{t(key)} <span aria-hidden="true">↗</span></button>)}
            {!village && <Link to="/select" onClick={close}>{t('app.chooseVillage')} →</Link>}
          </div>}
          <div role="log" aria-label={t('ask.conversation')} aria-live="polite" aria-relevant="additions text">
            {turns.map((turn) => <article className="ask-turn" key={turn.id} lang={turn.lang}>
              <p className="ask-question"><span className="sr-only">{t('ask.you')}. </span>{turn.question}</p>
              {turn.answer && <p className="ask-answer" aria-busy={!turn.complete && !turn.error}>{turn.answer}</p>}
              {turn.error && <p className="ask-error">{t(turn.error)}</p>}
              {turn.facts.length > 0 && <div className="ask-facts">
                <p className="kicker">{t('ask.figures')}</p>
                <ul>{turn.facts.map((fact, index) => <li key={index}><Link to={fact.href} onClick={close}>{fact.label} <strong>{fact.value}</strong> ↗</Link></li>)}</ul>
              </div>}
            </article>)}
          </div>
        </div>
        <form className="ask-compose" onSubmit={(e) => { e.preventDefault(); send(draft) }}>
          {capturing && interim && <p className="ask-preview" lang={lang}>{interim}</p>}
          <p role="status" className="small ask-status">{notice ? t(notice) : phase !== 'idle' ? t(`ask.${phase}`) : ''}</p>
          <label className="sr-only" htmlFor="ask-question">{t('ask.question')}</label>
          <div className="ask-entry"><input id="ask-question" className="input" type="text" maxLength={1500} value={draft}
            placeholder={t('ask.question')} enterKeyHint="send" onChange={(e) => {
              if (phase !== 'idle') stop()
              setDraft(e.target.value)
            }} /><button type="submit" className="btn" disabled={!draft.trim()}>{t('ask.send')}</button></div>
          <div className="ask-actions">
            {capturing
              ? <button className="btn btn-ghost" type="button" onClick={finishRecording}>{t('ask.finish')}</button>
              : <button className="btn btn-ghost" type="button" disabled={!canRecord || phase === 'requesting'} onClick={() => void record()}>{t('ask.mic')}</button>}
            {phase !== 'idle' && <button className="btn btn-ghost" type="button" onClick={stop}>{t('ask.stop')}</button>}
          </div>
          {(!canRecord || capturing) && <p className="ask-note">{t(canRecord ? 'ask.limit' : 'ask.noMic')}</p>}
          <p className="ask-note">{t('ask.privacy')}</p>
        </form>
      </dialog>
    </div>
  )
}
