# ai-practice

A small chat app (React + Vite) that talks to Claude and lets it call tools.

## Run it

1. Install [Claude Code](https://claude.com/claude-code) and log in with your subscription (run `claude`, then `/login`). No API key is needed.
2. `npm install`
3. `npm run dev`

The model only works under `npm run dev`: the endpoint that runs Claude is part of the Vite dev server, so a built or previewed app has nothing to talk to.

## Files

| File | What it does |
|---|---|
| `src/App.tsx` | The page: input box, conversation, option buttons, loading/error state. Keeps the history, summary and `summarizedCount`. |
| `src/chat.ts` | Talks to the model. `sendMessage()` returns the reply, summarizing old messages and running tools along the way. |
| `claudeServer.ts` | Dev-server endpoint that runs `claude -p` with all of Claude Code's tools disabled. Claude only says which of the app's tools it wants; `chat.ts` runs them. |
| `src/tools.ts` | Tool list the model sees (`tools`) and what each tool does (`runTool`). |
| `src/trace.ts` | Records each `sendMessage()` call (timings, tool calls, tokens, outcome) and saves it to localStorage. Type `traceStats()` in the browser console to see totals. |
| `src/mockDb.ts` | Fake cab routes used by the cab tools. |

## What happens when you send a message

1. **`App.tsx` → `submit()`**: adds your message to `messages` and calls `sendMessage(history, summary, summarizedCount)`.
2. **`chat.ts` → `sendMessage()`**, in 3 steps:
   1. **Summary** (`updateSummary()`): once more than 10 messages aren't in the summary yet, all but the last 6 are folded into the summary.
   2. **Messages**: Claude gets the summary as a system message, then the messages the summary doesn't cover.
   3. **Tool loop**: if Claude answers with text, that's the reply. If it asks for tools, each one runs through `runTool()` and Claude is asked again (at most 5 rounds). If it calls `askUser`, the loop stops and the question and options are returned instead.
   - Every way out of `sendMessage()` calls `finishTrace()` from `trace.ts`.
3. **Back in `App.tsx`**: the reply is added to `messages`, the new summary and count are saved, and any options are shown.

The history in `App.tsx` only holds user and assistant text. Tool requests and results exist only inside one `sendMessage()` call (and in its trace).

## Adding things

- **A new tool:** in `tools.ts`, add its description to `tools` and an `if (name === "...")` branch to `runTool`.
- **Changing what gets sent to the model:** step 2 of `sendMessage()` in `chat.ts`.
- **Evals:** the trace already holds what an eval checks (which tools ran with which args, the outcome, tokens, time). Call `sendMessage()` with a test conversation and check the reply and its trace.
