import { createAssistantHandler } from './assistant.js'

const handle = createAssistantHandler(process.env)
export function endpoint(action) {
  return {
    fetch(request) {
      return handle(request, action, request.headers.get('x-vercel-forwarded-for') || 'unknown')
    }
  }
}
