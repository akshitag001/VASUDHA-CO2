import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSpeechQueue, playReply, speechSegments, startRecording } from './voice'

it('keeps decimal prices together and bounds each speech request', () => {
  const text = 'जामगाँव। The figure is ₹2.8 lakh. ' + 'Estimated income '.repeat(35)
  const segments = [...speechSegments(text)]
  expect(segments.join(' ')).toBe(text.trim())
  expect(segments).toContain('The figure is ₹2.8 lakh.')
  expect(segments.every(segment => segment.length <= 150)).toBe(true)
})

class Recorder {
  static isTypeSupported = () => true
  static current: Recorder
  state = 'inactive'
  mimeType = 'audio/webm'
  onstop?: () => void
  ondataavailable?: (event: { data: Blob }) => void
  constructor() { Recorder.current = this }
  start() { this.state = 'recording' }
  stop() {
    this.state = 'inactive'
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(['test audio']) })
      this.onstop?.()
    })
  }
}

it('plays the first Hindi sentence immediately and fetches at most one segment ahead', async () => {
  const synthesize = vi.fn(async () => new Blob(['speech']))
  let end!: () => void
  const play = vi.fn(() => new Promise<void>(resolve => { end = resolve }))
  const queue = createSpeechQueue({ signal: new AbortController().signal, synthesize, play, onWaiting: vi.fn(), onError: vi.fn() })
  queue.append('गाँव की आय')
  expect(synthesize).not.toHaveBeenCalled()
  queue.append(' ₹2.')
  queue.append('8 लाख है।')
  await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(1))
  expect(synthesize.mock.calls[0]).toContain('गाँव की आय ₹2.8 लाख है।')
  queue.append(' दूसरी बात। तीसरी बात।')
  const done = queue.finish()
  await vi.waitFor(() => expect(synthesize).toHaveBeenCalledTimes(2))
  expect(play).toHaveBeenCalledTimes(1)
  end()
  await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2))
  expect(synthesize).toHaveBeenCalledTimes(3)
  end()
  await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(3))
  end()
  await done
})

it('discards prefetched speech when the user interrupts', async () => {
  const active = new AbortController()
  const synthesize = vi.fn(async () => new Blob())
  const play = vi.fn((_audio: Blob, signal: AbortSignal) =>
    new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true })))
  const queue = createSpeechQueue({ signal: active.signal, synthesize, play, onWaiting: vi.fn(), onError: vi.fn() })
  queue.append('एक। दो। तीन।')
  await vi.waitFor(() => expect(synthesize).toHaveBeenCalledTimes(2))
  active.abort()
  await queue.finish()
  expect(play).toHaveBeenCalledTimes(1)
  expect(synthesize).toHaveBeenCalledTimes(2)
})

describe('voice lifecycle with simulated media devices', () => {
  const stop = vi.fn()
  const stream = { getTracks: () => [{ stop }] }
  let getUserMedia = vi.fn()
  beforeEach(() => {
    getUserMedia = vi.fn().mockResolvedValue(stream)
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
    vi.stubGlobal('MediaRecorder', Recorder)
    stop.mockClear()
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('releases the microphone if permission arrives after the panel closes', async () => {
    const task = new AbortController()
    const capture = startRecording(task.signal, vi.fn(), vi.fn())
    task.abort()
    await expect(capture).rejects.toThrow()
    expect(stop).toHaveBeenCalled()
  })

  it('discards final recorder events after cancellation', async () => {
    const task = new AbortController()
    const complete = vi.fn()
    await startRecording(task.signal, complete, vi.fn())
    task.abort()
    await Promise.resolve()
    expect(stop).toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
  })

  it('limits recording to thirty seconds and releases the microphone', async () => {
    vi.useFakeTimers()
    const complete = vi.fn()
    await startRecording(new AbortController().signal, complete, vi.fn())
    await vi.advanceTimersByTimeAsync(30_000)
    expect(Recorder.current.state).toBe('inactive')
    expect(stop).toHaveBeenCalled()
    expect(complete).toHaveBeenCalledWith(expect.any(Blob))
  })

  it('stops playback synchronously and releases the object URL on interruption', async () => {
    const pause = vi.fn()
    const release = vi.spyOn(URL, 'revokeObjectURL')
    vi.stubGlobal('Audio', class {
      play = () => Promise.resolve()
      pause = pause
      load = vi.fn()
      removeAttribute = vi.fn()
    })
    const task = new AbortController()
    const playback = playReply(new Blob(['test']), task.signal, vi.fn())
    task.abort()
    expect(pause).toHaveBeenCalled()
    await playback
    expect(release).toHaveBeenCalledOnce()
  })
})
