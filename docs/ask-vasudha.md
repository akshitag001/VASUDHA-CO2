# Ask Vasudha setup

## Run locally

On the village picker, choose **हिन्दी** and **बोलकर गाँव खोजें**, say the name of a village or district, and finish the recording to see matching places. Select a village and open **वसुधा से पूछें**. You can also switch to Hindi inside the chat. A question typed in Devanagari from the English interface receives a Hindi answer. Hindi directory searches and simple annual village income questions use local data immediately. Other answers stream from Gemini, and spoken replies can begin after the first sentence.

Use Node 22.12+ or Node 24. From the project root run `npm ci`. Set `GEMINI_API_KEY` and `DEEPGRAM_API_KEY` in the root `.env.local` file, then run `npm run dev` and open the localhost URL printed by Vite. Restart Vite after changing keys or model settings. The existing `*.local` ignore rule covers this file. Use unprefixed variable names as shown below. A `VITE_` prefix would expose a value to client code.

| Server environment variable | Purpose / default |
| --- | --- |
| `GEMINI_API_KEY` | Gemini text generation |
| `DEEPGRAM_API_KEY` | Deepgram transcription and speech synthesis |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `DEEPGRAM_STT_MODEL` | `nova-3` |
| `DEEPGRAM_TTS_MODEL` | `aura-2-thalia-en` |
| `DEEPGRAM_TTS_MODEL_HI` | `flux-anjali-hi` |
| `DEEPGRAM_TTS_MODEL_GU` | `flux-hetal-gu` |

For a local production-build check, run `npm run build` and `npm run preview`. Both Vite servers mount the same localhost-only HTTP middleware. Open Ask Vasudha, select a demo village, and ask for its central annual net income. Microphone recording requires a secure browser context such as localhost or HTTPS.

## Deploy on Vercel

Use the Vite project preset, `npm run build`, and the `dist` output directory. In **Project Settings → Environment Variables**, add the two credentials to the desired environments, then redeploy. Rotate credentials previously pasted into chat before deploying. Vercel runs the three files in `api/` as Node functions. The SPA fallback excludes `/api/`. The Node handler shares the same provider logic as the local development server. Cancellation is enabled for all three functions. [Vercel Node runtime](https://vercel.com/docs/functions/runtimes/node-js) · [Request cancellation](https://vercel.com/docs/functions/functions-api-reference#cancel-requests)

For a public deployment, configure a Vercel Firewall rate-limit rule for the three assistant paths and usage limits for each provider account. The server enforces a same-origin POST, caps request sizes and output tokens, cancels upstream requests after 30 seconds, and limits each warm function instance to 30 requests per client and 240 total requests per minute. Vercel can run multiple instances or cold-start new ones, so these in-process counters alone cannot enforce a deployment-wide spending cap.

## Provider choices

Gemini receives a question, a bounded recent history, and the current question's app context over REST. The model identifier is server-configurable for account-specific availability. [Gemini model card](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) · [GenerateContent](https://ai.google.dev/api/generate-content)

Deepgram Nova-3 transcribes English, Hindi and Gujarati after the member sends a recording. Browsers with an installed on-device speech recognizer for the active language can also show a draft transcript while recording. The recorder stops after 30 seconds. The member can send or discard the clip. Deepgram synthesizes English replies with Aura-2 and Hindi and Gujarati replies with Flux. Gujarati voice synthesis has early-access status and limited number normalization. The linked figures in the transcript remain available during playback. The app keeps conversations in memory. Gemini processes questions, recent turns and relevant app facts. Deepgram processes submitted audio and text for spoken replies. [Deepgram STT models](https://developers.deepgram.com/docs/models-languages-overview) · [Flux voice catalog](https://developers.deepgram.com/docs/flux-tts/voices) · [Flux batch speech synthesis](https://developers.deepgram.com/reference/speak/v-2/audio/generate) · [Chrome on-device recognition](https://developer.chrome.com/blog/new-in-chrome-139/)

Google also documents `gemini-4-live`, with input and output transcription and support for English, Hindi and Gujarati. The Live protocol uses 16-bit little-endian PCM, typically 16 kHz input and 24 kHz output. Browser connections can use a short-lived, single-use credential constrained to a model and session configuration. This implementation uses the requested Deepgram speech provider and bounded HTTP turns. The browser opens no Gemini Live session and receives no provider credential. [Live capabilities](https://ai.google.dev/gemini-api/docs/live-guide) · [Ephemeral authentication](https://ai.google.dev/gemini-api/docs/ephemeral-tokens)

## Server ownership and checks

- `server/assistant.js` validates requests, applies limits and invokes providers.
- `server/vite.js` mounts the development and preview endpoints. `api/ask.js`, `api/listen.js` and `api/speak.js` expose their Vercel equivalents.
- `npm test -- server/assistant.test.js` exercises these boundaries with fake providers. To check actual providers, use a selected village on localhost, send a question, then use the microphone for a spoken question and inspect the resulting transcript and playback.
- `src/assistant/AskVasudha.tsx` owns the dialog and conversation. `src/assistant/voice.ts` owns microphone capture and interruptible playback. `src/App.tsx` resets the conversation when the village changes.
- `src/assistant/context.ts` selects facts for the question and screen. For a temporary price scenario, try “What if the carbon price is ₹650?” on Money. The assistant runs the same calculation engine using the proposed central price and leaves the saved settings intact.
