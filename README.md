# ai-practice

A small chat app (React + Vite) that talks to Gemini and lets it call tools.

## Run it

1. Put your Gemini key in `.env.local`:
   ```
   VITE_GEMINI_API_KEY=your-key-here
   ```
2. `npm install`
3. `npm run dev`

## Files

| File | What it does |
|---|---|
| `src/App.tsx` | The page: input box, conversation, loading/error state. Keeps the conversation history. |
| `src/chat.ts` | Talks to the model. `sendMessage(history)` returns the final reply, running tools along the way. |
| `src/tools.ts` | Tool list the model sees (`tools`) and what each tool does (`runTool`). |
| `src/mockDb.ts` | Fake cab routes used by the `getCabFare` tool. |

## What happens when you send a message

1. **`App.tsx` → `submit()`**: adds your message to `messages` (the history) and calls `sendMessage(history)`.
2. **`chat.ts` → `sendMessage()`**: sends the whole history plus the tool list to Gemini.
   - If Gemini answers with text, that text is returned.
   - If Gemini asks for tools, each one is run with `runTool()` from `tools.ts`, the results are added to the request, and Gemini is asked again. This repeats until it answers with text.
3. **Back in `App.tsx`**: the reply is added to `messages` and shown.

The history in `App.tsx` only holds user and assistant text. Tool requests and results exist only inside one `sendMessage()` call.

## Adding things

- **A new tool:** in `tools.ts`, add its description to `tools` and an `if (name === "...")` branch to `runTool`.
- **Changing what gets sent to the model** (e.g. trimming or summarizing old messages): do it in `sendMessage()` in `chat.ts`, where `history` becomes `messages`.
