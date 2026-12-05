import { describe, expect, it, vi } from 'vitest'
import { createAssistantHandler } from './assistant.js'
import askEndpoint from '../api/ask.js'
import listenEndpoint from '../api/listen.js'
import speakEndpoint from '../api/speak.js'

const origin = 'https://vasudha.example'
const example = { question: 'Explain our net income.', lang: 'en', context: { annualNet: 7 }, history: [] }
function request(body = example, path = '/api/ask', headers = {}) {
  return new Request(origin + path, { method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body) })
}

describe('assistant endpoints', () => {
  it.each([askEndpoint, listenEndpoint, speakEndpoint])('exposes POST-only Vercel Web handlers', async endpoint => {
    const res = await endpoint.fetch(new Request(origin + '/api/endpoint'))
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('POST')
    expect(res.headers.get('cache-control')).toContain('no-store')
  })
  it('blocks cross-origin callers, overlong uploads and invalid history before provider access', async () => {
    const provider = vi.fn()
    const handle = createAssistantHandler({}, provider)
    expect((await handle(request(example, '/api/ask', { origin: 'https://other.example' }), 'ask')).status).toBe(403)
    expect((await handle(request('a'.repeat(65537)), 'ask')).status).toBe(413)
    expect((await handle(request({ ...example, history: [{ role: 'system', text: 'unauthorized role' }] }), 'ask')).status).toBe(400)
    expect(provider).not.toHaveBeenCalled()
  })

  it('handles missing credentials, provider throttling, network failure and recovery', async () => {
    const call = vi.fn().mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(Response.json({ candidates: [{ content: { parts: [{ text: 'sample answer' }] } }] }))
    expect((await createAssistantHandler({}, call)(request(), 'ask')).status).toBe(503)
    const handle = createAssistantHandler({ GEMINI_API_KEY: 'test-only' }, call)
    expect((await handle(request(), 'ask')).status).toBe(429)
    expect((await handle(request(), 'ask')).status).toBe(502)
    expect(await (await handle(request(), 'ask')).json()).toEqual({ text: 'sample answer' })
    const upstream = JSON.parse(call.mock.calls[2][1].body)
    expect(JSON.parse(upstream.contents[0].parts[0].text).context).toEqual(example.context)
  })

  it('forwards visible Hindi text before generation finishes, across split UTF-8 and SSE frames', async () => {
    let source
    const upstream = new ReadableStream({ start(controller) { source = controller } })
    const call = vi.fn().mockResolvedValue(new Response(upstream))
    const handle = createAssistantHandler({ GEMINI_API_KEY: 'test-only' }, call)
    const res = await handle(request({ ...example, lang: 'hi', stream: true }), 'ask')
    expect(call.mock.calls[0][0]).toContain(':streamGenerateContent?alt=sse')
    expect(res.headers.get('content-type')).toContain('application/x-ndjson')
    const reader = res.body.getReader()
    const first = 'गाँव'
    const frame = Buffer.from('data: ' + JSON.stringify({ candidates: [{ content: { parts: [
      { thought: true, text: 'hidden' }, { text: first },
    ] } }] }) + '\r\n\r\n')
    const split = frame.indexOf(Buffer.from(first)) + 1
    source.enqueue(frame.subarray(0, split))
    source.enqueue(frame.subarray(split, -1))
    source.enqueue(frame.subarray(-1))
    const next = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value))
    expect(await next()).toEqual({ delta: first })
    source.enqueue(Buffer.from('data: {"candidates":[{"content":{"parts":[{"text":" की आय"}]},"finishReason":"STOP"}]}\n\n'))
    expect(await next()).toEqual({ delta: ' की आय' })
    expect(await next()).toEqual({ done: true })
    expect((await reader.read()).done).toBe(true)
  })

  it.each(['data: {broken}\n\n', 'data: {"candidates":[{"content":{"parts":[{"text":"partial"}]}}]}\n\n',
    'data: {"candidates":[{"finishReason":"SAFETY"}]}\n\n',
  ])('reports malformed or unfinished streams without a completion event', async body => {
    const handle = createAssistantHandler({ GEMINI_API_KEY: 'test-only' }, async () => new Response(body))
    const res = await handle(request({ ...example, stream: true }), 'ask')
    const events = (await res.text()).trim().split('\n').map(line => JSON.parse(line))
    expect(events.at(-1)).toEqual({ error: 'provider_error' })
    expect(events).not.toContainEqual({ done: true })
  })

  it('cancels an outstanding upstream stream when the client stops reading', async () => {
    const cancel = vi.fn()
    const input = new ReadableStream({ cancel })
    const handle = createAssistantHandler({ GEMINI_API_KEY: 'test-only' }, async () => new Response(input))
    const res = await handle(request({ ...example, stream: true }), 'ask')
    await res.body.cancel()
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('transcribes Gujarati audio and synthesizes English audio with Deepgram', async () => {
    const call = vi.fn().mockResolvedValueOnce(Response.json({ results: { channels: [{ alternatives: [{ transcript: 'પ્રશ્ન' }] }] } }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2])))
    const handle = createAssistantHandler({ DEEPGRAM_API_KEY: 'test-only' }, call)
    const audio = request(new Uint8Array([3]), '/api/listen?lang=gu', { 'content-type': 'audio/webm; codecs=opus' })
    expect(await (await handle(audio, 'listen')).json()).toEqual({ text: 'પ્રશ્ન' })
    expect(call.mock.calls[0][0].searchParams.get('language')).toBe('gu')
    expect((await handle(request({ text: 'Answer', lang: 'xx' }), 'speak')).status).toBe(422)
    expect((await handle(request({ text: 'Answer', lang: 'en' }), 'speak')).headers.get('content-type')).toBe('audio/mpeg')
  })

  it.each([['hi', 'flux-anjali-hi'], ['gu', 'flux-hetal-gu']])('selects the matching Flux voice for %s', async (lang, model) => {
    const call = vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2])))
    const handle = createAssistantHandler({ DEEPGRAM_API_KEY: 'test-only' }, call)
    expect((await handle(request({ text: 'Test', lang }), 'speak')).status).toBe(200)
    const url = call.mock.calls[0][0]
    expect(url.pathname).toBe('/v2/speak')
    expect(url.searchParams.get('model')).toBe(model)
  })

  it('limits abusive request bursts without making additional provider calls', async () => {
    const handle = createAssistantHandler({}, vi.fn())
    for (let n = 0; n < 30; n++) await handle(request(), 'ask', 'same-client')
    const limited = await handle(request(), 'ask', 'same-client')
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
  })
})
