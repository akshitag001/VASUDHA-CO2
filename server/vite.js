import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createAssistantHandler } from './assistant.js'

export function assistantPlugin(env) {
  const handle = createAssistantHandler(env)
  function setup(server) {
    server.middlewares.use(async (req, res, next) => {
      const route = /^\/api\/(ask|listen|speak)(?:\?|$)/.exec(req.url ?? '')
      if (!route) return next()
      const controller = new AbortController()
      res.once('close', () => controller.abort())
      try {
        const origin = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host
        const hostname = new URL(origin).hostname
        if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
          res.writeHead(403, { 'cache-control': 'no-store', 'content-type': 'application/json' })
          res.end('{"error":"forbidden"}')
          return
        }
        const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
        const request = new Request(new URL(req.url, origin), {
          method: req.method, headers: req.headers, signal: controller.signal,
          body: hasBody ? Readable.toWeb(req) : undefined, duplex: 'half'
        })
        const result = await handle(request, route[1], req.socket.remoteAddress)
        if (!res.destroyed) {
          res.writeHead(result.status, Object.fromEntries(result.headers))
          if (result.body) {
            res.flushHeaders()
            await pipeline(Readable.fromWeb(result.body), res, { signal: controller.signal })
          } else res.end()
        }
      } catch {
        if (!res.headersSent && !res.destroyed) {
          res.writeHead(400, { 'cache-control': 'no-store', 'content-type': 'application/json' })
          res.end('{"error":"invalid_request"}')
        }
      }
    })
  }
  return { name: 'vasudha-assistant', configureServer: setup, configurePreviewServer: setup }
}
