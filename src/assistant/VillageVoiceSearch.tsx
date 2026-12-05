import { useLayoutEffect, useRef, useState } from 'react'
import type { TKey } from '../i18n'
import { useApp } from '../state/AppState'
import { startRecording, supportsRecording } from './voice'

type Phase = 'idle' | 'requesting' | 'listening' | 'transcribing'

export default function VillageVoiceSearch({ onTranscript }: { onTranscript: (value: string) => void }) {
  const { lang, t } = useApp()
  const [phase, setPhase] = useState<Phase>('idle')
  const [notice, setNotice] = useState<TKey | null>(null)
  const [preview, setPreview] = useState('')
  const active = useRef<AbortController | null>(null)
  const endRecording = useRef<(() => void) | null>(null)
  useLayoutEffect(() => () => active.current?.abort(), [])

  function reset() {
    active.current?.abort()
    active.current = null
    endRecording.current = null
    setPhase('idle')
    setPreview('')
  }

  async function begin() {
    reset()
    setNotice(null)
    const task = new AbortController()
    active.current = task
    setPhase('requesting')
    const transcribe = async (blob: Blob) => {
      if (task.signal.aborted) return
      setPhase('transcribing')
      try {
        const response = await fetch('/api/listen?lang=' + lang, {
          method: 'POST', headers: { 'Content-Type': blob.type }, body: blob, signal: task.signal,
        })
        if (!response.ok) {
          const message: TKey = response.status === 422 ? 'ask.noSpeech' : response.status === 429 ? 'ask.rate' : 'ask.failed'
          if (!task.signal.aborted) setNotice(message)
          return
        }
        const { text } = await response.json()
        if (task.signal.aborted) return
        if (typeof text === 'string' && text.trim()) onTranscript(text.trim())
        else setNotice('ask.noSpeech')
      } catch {
        if (!task.signal.aborted) setNotice('ask.failed')
      } finally {
        if (!task.signal.aborted) reset()
      }
    }
    try {
      const stop = await startRecording(task.signal, blob => void transcribe(blob), () => {
        if (!task.signal.aborted) { setNotice('ask.noSpeech'); reset() }
      }, { lang: lang + '-IN', update: setPreview })
      if (!task.signal.aborted) { endRecording.current = stop; setPhase('listening') }
    } catch (error) {
      if (task.signal.aborted) return
      setNotice(error instanceof DOMException && error.name === 'NotAllowedError' ? 'ask.permission' : 'ask.noMic')
      reset()
    }
  }

  if (!supportsRecording()) return null
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-ghost" type="button" disabled={phase === 'requesting' || phase === 'transcribing'}
          onClick={() => phase === 'listening' ? endRecording.current?.() : void begin()}>
          {t(phase === 'listening' ? 'select.voiceFinish' : 'select.voiceStart')}
        </button>
        {phase !== 'idle' && <button className="btn-quiet" type="button" onClick={reset}>{t('ask.stop')}</button>}
      </div>
      <p className="hint">{t('select.voiceHint')}</p>
      <p role="status" className="small">{notice ? t(notice) : phase !== 'idle' ? t(`ask.${phase}`) : ''}</p>
      {phase === 'listening' && preview && <p lang={lang}>{preview}</p>}
    </div>
  )
}
