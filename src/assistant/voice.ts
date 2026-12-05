const mediaTypes = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']

function recordingType() {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return undefined
  return mediaTypes.find((type) => MediaRecorder.isTypeSupported(type))
}

export const supportsRecording = () => Boolean(recordingType())

// Short sentences let the first audio arrive within a serverless request's deadline.
export function* speechSegments(text: string) {
  // Split after sentence punctuation followed by whitespace so decimal prices stay intact.
  const sentences = text.split(/(?<=[.!?।])\s+|\n+/u)
  for (const sentence of sentences) {
    let chunk = ''
    for (const word of sentence.trim().split(/\s+/u)) {
      if (chunk && chunk.length + word.length + 1 > 150) {
        yield chunk
        chunk = ''
      }
      // Handle a long URL or a string without word boundaries.
      let rest = word
      while (rest.length > 150) {
        yield rest.slice(0, 150)
        rest = rest.slice(150)
      }
      chunk += (chunk && rest ? ' ' : '') + rest
    }
    if (chunk) yield chunk
  }
}

/** Synthesize one segment ahead of playback while text continues arriving independently. */
export function createSpeechQueue(options: {
  signal: AbortSignal
  synthesize: (text: string, signal: AbortSignal) => Promise<Blob>
  play: (audio: Blob, signal: AbortSignal) => Promise<void>
  onWaiting: () => void
  onError: (error: unknown) => void
}) {
  const controller = new AbortController()
  const signal = AbortSignal.any([options.signal, controller.signal])
  const queued: string[] = []
  let partial = ''
  let finished = false
  let wake: (() => void) | undefined
  const notify = () => wake?.()
  signal.addEventListener('abort', notify, { once: true })

  function fail(error: unknown) {
    if (!signal.aborted) {
      controller.abort()
      options.onError(error)
    }
  }
  async function consume() {
    let playback: Promise<void> | undefined
    let playing = false
    try {
      while (!signal.aborted) {
        if (!queued.length) {
          if (finished) break
          await new Promise<void>(resolve => { wake = resolve })
          continue
        }
        if (!playing) options.onWaiting()
        const audio = await options.synthesize(queued.shift()!, signal)
        await playback
        if (signal.aborted) break
        playing = true
        playback = options.play(audio, signal).catch(fail).finally(() => { playing = false })
      }
      await playback
    } catch (error) {
      fail(error)
    } finally {
      signal.removeEventListener('abort', notify)
      queued.length = 0
      wake = undefined
    }
  }
  const done = consume()
  return {
    append(delta: string) {
      if (signal.aborted || finished) return
      partial += delta
      // A period without following whitespace might still belong to a numeric amount.
      const completed = /[!?।]+|\.(?=\s)|\n+/gu
      let boundary = 0
      for (const match of partial.matchAll(completed)) {
        const end = match.index + match[0].length
        queued.push(...speechSegments(partial.slice(boundary, end)))
        boundary = end
      }
      partial = partial.slice(boundary)
      if (queued.length) notify()
    },
    finish() {
      if (!signal.aborted && !finished) queued.push(...speechSegments(partial))
      partial = ''
      finished = true
      notify()
      return done
    },
    cancel() { controller.abort() },
  }
}

interface LocalRecognizer {
  processLocally: boolean
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  start(track: MediaStreamTrack): void
  abort(): void
}

type LocalRecognition = {
  new(): LocalRecognizer
  available?(options: { langs: string[]; processLocally: true }): Promise<string>
}

// A local preview is optional. Only Deepgram's final transcript becomes a chat turn.
async function previewSpeech(track: MediaStreamTrack, lang: string, update: (text: string) => void, signal: AbortSignal) {
  const browser = window as Window & { SpeechRecognition?: LocalRecognition; webkitSpeechRecognition?: LocalRecognition }
  const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
  if (!Recognition?.available) return
  try {
    const available = await Recognition.available({ langs: [lang], processLocally: true })
    if (available !== 'available' || signal.aborted) return
    const preview = new Recognition()
    if (!('processLocally' in preview)) return
    preview.processLocally = true
    preview.lang = lang
    preview.continuous = true
    preview.interimResults = true
    preview.onresult = ({ results }) => {
      if (!signal.aborted) update(Array.from(results, result => result[0]?.transcript ?? '').join(' ').trim())
    }
    preview.start(track)
    signal.addEventListener('abort', () => { preview.onresult = null; preview.abort() }, { once: true })
  } catch { /* Recording still works when local speech recognition is unavailable. */ }
}

/** Resolves after recorder startup. Capture is bounded even if the user leaves it running. */
export async function startRecording(signal: AbortSignal, onComplete: (audio: Blob) => void, onFailure: () => void,
  preview?: { lang: string; update: (text: string) => void }) {
  const mimeType = recordingType()
  if (!mimeType) throw new Error('unsupported_media')
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true }, video: false })
  const release = () => stream.getTracks().forEach((track) => track.stop())
  if (signal.aborted) { release(); signal.throwIfAborted() }
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 48000 })
    recorder.start(500)
  } catch (error) {
    release()
    throw error
  }
  const chunks: Blob[] = []
  const previewTask = new AbortController()
  if (preview) void previewSpeech(stream.getAudioTracks()[0], preview.lang, preview.update, previewTask.signal)
  let totalBytes = 0
  let failed = false
  const stop = () => {
    previewTask.abort()
    if (recorder.state !== 'inactive') recorder.stop()
    release()
    window.clearTimeout(timer)
  }
  const timer = window.setTimeout(stop, 30000)
  signal.addEventListener('abort', stop, { once: true })
  recorder.ondataavailable = ({ data }) => {
    if (signal.aborted || failed) return
    totalBytes += data.size
    if (totalBytes > 1024 * 1024) { failed = true; stop(); return }
    chunks.push(data)
  }
  recorder.onerror = () => { failed = true; stop() }
  recorder.onstop = () => {
    previewTask.abort()
    release()
    window.clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    if (signal.aborted) return
    if (failed || !totalBytes) onFailure()
    else onComplete(new Blob(chunks, { type: recorder.mimeType || mimeType }))
  }
  return stop
}

export async function playReply(blob: Blob, signal: AbortSignal, onPlaying: () => void) {
  signal.throwIfAborted()
  const url = URL.createObjectURL(blob)
  const audio = new Audio(url)
  try {
    await new Promise<void>((resolve, reject) => {
      const ended = () => { signal.removeEventListener('abort', abort); resolve() }
      const abort = () => { audio.pause(); ended() }
      const fail = () => { signal.removeEventListener('abort', abort); reject(new Error('playback')) }
      signal.addEventListener('abort', abort, { once: true })
      audio.onplaying = () => { if (!signal.aborted) onPlaying() }
      audio.onended = ended
      audio.onerror = fail
      void audio.play().catch(fail)
    })
  } finally {
    audio.onplaying = audio.onended = audio.onerror = null
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    URL.revokeObjectURL(url)
  }
}
