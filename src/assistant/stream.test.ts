import { expect, it, vi } from 'vitest'
import { readAnswer } from './stream'

it('renders partial Hindi text before the answer completes across split UTF-8 packets', async () => {
  let source!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({ start(c) { source = c } })
  const append = vi.fn()
  const result = readAnswer(new Response(body), new AbortController().signal, append)
  const bytes = new TextEncoder().encode('{"delta":"गाँव"}\n')
  source.enqueue(bytes.slice(0, 12))
  source.enqueue(bytes.slice(12))
  await vi.waitFor(() => expect(append).toHaveBeenCalledWith('गाँव'))
  source.enqueue(new TextEncoder().encode('{"delta":" की आय।"}\n{"done":true}\n'))
  await result
  expect(append.mock.calls.flat().join('')).toBe('गाँव की आय।')
})

it('distinguishes a completed answer, a disconnected stream and a rate limit', async () => {
  const read = (body: string) => readAnswer(new Response(body), new AbortController().signal, vi.fn())
  await expect(read('{"delta":"अधूरा"}\n')).rejects.toThrow('incomplete')
  await expect(read('{"error":"rate_limited"}\n')).rejects.toThrow('rate_limited')
  await expect(readAnswer(Response.json({ text: 'जवाब' }), new AbortController().signal, vi.fn())).resolves.toBeUndefined()
})
