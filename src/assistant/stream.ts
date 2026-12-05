/** Gemini deltas may split anywhere in an HTTP packet, including inside a Devanagari character. */
export async function readAnswer(response: Response, signal: AbortSignal, append: (delta: string) => void) {
  signal.throwIfAborted()
  if (response.headers.get('content-type')?.includes('application/json')) {
    const { text } = await response.json()
    signal.throwIfAborted()
    if (typeof text !== 'string' || !text.trim()) throw new Error('empty')
    append(text)
    return
  }
  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader()
  if (!reader) throw new Error('empty')
  let pending = ''
  let receivedText = false
  const cancel = () => { void reader.cancel().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    while (true) {
      const { value, done } = await reader.read()
      signal.throwIfAborted()
      if (done) throw new Error('incomplete')
      pending += value
      let end: number
      while ((end = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, end).trim()
        pending = pending.slice(end + 1)
        if (!line) continue
        const event = JSON.parse(line)
        if (event.error) throw new Error(String(event.error))
        if (event.done === true && receivedText) return
        if (typeof event.delta !== 'string') throw new Error('invalid_stream')
        receivedText ||= Boolean(event.delta.trim())
        append(event.delta)
      }
      if (pending.length > 64 * 1024) throw new Error('invalid_stream')
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
    reader.releaseLock()
  }
}
