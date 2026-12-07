# ai-practice: manual test checklist

One section per feature. For each case: **do** something, **watch** the logs and the UI, and check that you can explain **why** it behaves that way. If you can't explain the result, that part of the code is worth re-reading.

Logs you'll use (all in `chat.ts`): `Sent to Gemini:`, `Gemini response:`, `Tool <name>`, `summarizedCount:`.
Tip: log `[...messages]` instead of `messages`, so the logs show the array as it was when the line ran.

---

## 1. Calling Gemini through the OpenAI-compatible endpoint

| # | Do | Expect | What it teaches |
| --- | --- | --- | --- |
| 1.1 | Ask "What is 2 + 2?" | One `Gemini response` with `content`, no `tool_calls` | The basic request → response cycle |
| 1.2 | Put a wrong key in `.env.local`, restart `npm run dev` | "Something went wrong" in the UI, an auth error in the console | Where the key is read, and that errors land in `App.tsx`'s `catch` |
| 1.3 | Comment out one `x-stainless-*` line, reload, ask anything | A CORS error in the console | Why those headers are set to `null` |
| 1.4 | Remove `dangerouslyAllowBrowser: true` | The OpenAI SDK refuses to start in the browser | The SDK's built-in protection against exposing keys |
| 1.5 | Open DevTools → Network, send a message, find the request to `generativelanguage.googleapis.com` | Your API key is visible in the request headers | Why this setup is only for local practice |

Undo each change after testing it.

---

## 2. Conversation history (memory)

| # | Do | Expect | What it teaches |
| --- | --- | --- | --- |
| 2.1 | "My name is Hamid." → "What's my name?" | It answers Hamid | Gemini has no memory of its own; it only knows what's in `messages` |
| 2.2 | Same as 2.1, but refresh the page between the two | It doesn't know your name | History lives in React state, which is lost on refresh |
| 2.3 | "Fare from I-8 Markaz to Blue Area?" → "And from G-11 Markaz to F-6 Markaz?" | The second question is understood as a fare question | The earlier turns give context to a short follow-up |
| 2.4 | After a tool question, expand `Sent to Gemini` on the **next** message | Only user/assistant text: no `tool` messages from the previous turn | Tool calls and results live only inside one `sendMessage()` call |
| 2.5 | Turn off Wi-Fi, send a message, turn it back on, send another | Two `user` messages in a row in the history (the first got no reply) | What a failed request leaves behind in `messages` |

---

## 3. Tool calling (one tool)

| # | Do | Expect | What it teaches |
| --- | --- | --- | --- |
| 3.1 | "What time is it?" | `getCurrentTime` with `{}` → final answer | A tool with no arguments (`properties: {}`) |
| 3.2 | "Random number between 1 and 10" | `getRandomNumber` with `{min: 1, max: 10}` | Gemini fills in arguments from your schema |
| 3.3 | "Fare from I-8 Markaz to Blue Area?" | `getCabFare` → `{fare: 415}` → answer says 415 | `arguments` arrives as a JSON string → `JSON.parse` → `runTool` |
| 3.4 | "Fare from Blue Area to I-8 Markaz?" | `{error: "...not available"}` → Gemini explains politely | Tool errors are just results; Gemini turns them into words |
| 3.5 | "fare from i-8 markaz to blue area" | Still 415 | `toLowerCase()` in `getCabDetails` |
| 3.6 | "Fare from Saddar to Blue Area?" | Check the `Tool getCabFare` log: did Gemini send "Saddar" or "Saddar Rawalpindi"? | Gemini chooses the argument values; your database needs an exact match |
| 3.7 | Temporarily rename the `getCabFare` branch in `runTool` and ask for a fare | `Unknown tool: getCabFare` comes back as the result | `tools` (what Gemini is told) and `runTool` (what actually runs) are separate and must match |
| 3.8 | Change `getCabFare`'s `description` to something vague, like "Does a thing." | Gemini stops using it, or uses it badly | Gemini picks tools based on their descriptions |

---

## 4. Several tools in one round

| # | Do | Expect | What it teaches |
| --- | --- | --- | --- |
| 4.1 | "What time is it, and give me a random number between 1 and 5." | **One** `Gemini response` with **2** `tool_calls` | Gemini can ask for independent tools at the same time |
| 4.2 | Same prompt; look at the `tool_call_id` in each `tool` message | Each result carries the `id` of its own call | How Gemini matches results to requests |

---

## 5. Chained tools (the agentic loop)

| # | Do | Expect | What it teaches |
| --- | --- | --- | --- |
| 5.1 | "What's the fare for every route you have?" | Round 1: `listRoutes` → round 2: 3× `getCabFare` → round 3: answer | One tool's output (the routes) becomes the next tools' input |
| 5.2 | "Which route is the cheapest?" | Same chain, and the answer picks the 415 route | Gemini reasons over several tool results |
| 5.3 | *(after adding `multiply`)* "Random number from 1 to 10 times the fare from G-11 Markaz to F-6 Markaz" | Round 1: random + fare → round 2: `multiply` → round 3: answer | Dependent tools must wait for the next round |
| 5.4 | Count the `Gemini response` logs in 5.1 and 5.3 | One log per round | What a "round" is, which you need for section 6 |

---

## 6. Tool-round limit (`MAX_TOOL_ROUNDS`)

| # | Do | Expect | What it teaches |
| --- | --- | --- | --- |
| 6.1 | Set it to `1`, ask for a fare | The tool runs, then the warning and the fallback reply | The tool ran, but there was no round left to send its result back |
| 6.2 | Set it to `1`, ask "What is 2 + 2?" | A normal answer | A text answer exits on round 1, so the limit isn't reached |
| 6.3 | Set it to `2`, run 5.1 (fare for every route) | The fallback reply: that chain needs 3 rounds | How chain length relates to the limit |
| 6.4 | Set it to `2`, ask "Give me the fare." | The options still appear | `askUser` exits early, in round 2, before the limit |

Set it back to `5` afterwards.

---

## 7. Options for vague requests (`askUser`)

| # | Do | Expect | What it teaches |
| --- | --- | --- | --- |
| 7.1 | "Give me the fare." | `listRoutes` → `askUser` → loop stops → question plus 3 radio buttons | `askUser` is the one tool your code doesn't run: it returns to `App.tsx` instead |
| 7.2 | Pick a route | Sent as a normal user message → `getCabFare` → fare; buttons disappear | The choice goes back through the same `submit()` as typed text |
| 7.3 | "Fare from I-8 Markaz to Blue Area?" | **No** options; straight to the fare | Gemini only asks when details are missing (the tool description) |
| 7.4 | "Fare to Blue Area?" | Are the options only routes ending at Blue Area, or all three? | How well Gemini narrows real options |
| 7.5 | When options show, **type** a route instead of clicking | Works the same as clicking | Options are a shortcut; the history only ever stores text |
| 7.6 | When options show, ask something unrelated ("What time is it?") | Buttons disappear, time is answered | `setOptions(result.options ?? [])` clears old options |
| 7.7 | "Give me a random number." | Does it ask for min/max, make up option values, or just pick a range? | What happens when there's no real data source for the options |
| 7.8 | After 7.2, expand the history | The question appears as an `assistant` message right before your pick | Why Gemini understands a bare "G-11 Markaz → F-6 Markaz" |

---

## 8. Summarizing old messages

Use part 2 of `test-prompts.md` (10 prompts in one session) as the base.

| # | Do | Expect | What it teaches |
| --- | --- | --- | --- |
| 8.1 | Send 5 messages | `summarizedCount: 0` each time, no summary request | Nothing happens until more than `MAX_HISTORY` messages are unsummarized |
| 8.2 | Send the 6th | Count → 5; `Sent to Gemini` = 1 `system` summary + 6 messages | `splitIndex = length − KEEP_RECENT` |
| 8.3 | Ask about something from message 1 | Answered correctly | The summary really reaches Gemini |
| 8.4 | Messages 7–8 | Count stays 5; the number of recent messages grows 7 → 10 | Each message is summarized only once |
| 8.5 | Message 9 | Count → 11; summary text changes and still includes message-1 facts | The new summary merges the previous one |
| 8.6 | Set `MAX_HISTORY = 4`, `KEEP_RECENT = 2` | Summaries happen much sooner | How the two numbers control size and frequency |
| 8.7 | Temporarily change `if (generatedSummary)` to `if (false)` | Count never moves; all messages keep being sent | Why the count only moves when a summary actually came back |
| 8.8 | Trigger an `askUser` round around message 6 | The question and your pick count as normal history entries | Every user/assistant text message counts toward the limit |

Undo the temporary changes afterwards.
