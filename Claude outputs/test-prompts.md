# Test prompts for the ai-practice chatbot

Mock routes in `mockDb.ts` (fare = base + distance × rate per km):

| Pickup | Destination | Expected fare |
| --- | --- | --- |
| I-8 Markaz | Blue Area | PKR 415 |
| G-11 Markaz | F-6 Markaz | PKR 450 |
| Saddar Rawalpindi | Blue Area | PKR 790 |

Routes only work in the direction listed. Names are matched exactly but ignore upper/lower case.

---

## 1. Tool calling

Refresh the page before each group so the history starts empty.

### getCabFare: should work

| Prompt | Expect |
| --- | --- |
| What's the fare from I-8 Markaz to Blue Area? | PKR 415 |
| How much is a cab from G-11 Markaz to F-6 Markaz? | PKR 450 |
| I need a ride from Saddar Rawalpindi to Blue Area. How much? | PKR 790 |
| fare from i-8 markaz to blue area | PKR 415 (case doesn't matter) |

### getCabFare: edge cases

| Prompt | Expect |
| --- | --- |
| What's the fare from Blue Area to I-8 Markaz? | "Route not available": only the other direction exists |
| How much from F-10 to Blue Area? | "Route not available" |
| Fare from Saddar to Blue Area? | Depends on whether Gemini expands "Saddar" to "Saddar Rawalpindi". Check the `Tool getCabFare` log to see what it sent |
| Book me a cab to Blue Area. | Gemini should ask for the pickup instead of guessing one |

### Other tools

| Prompt | Expect |
| --- | --- |
| What time is it? | Calls `getCurrentTime` |
| Give me a random number between 1 and 10. | Calls `getRandomNumber` with min 1, max 10 |
| Pick a random number from 1 to 6, then tell me the fare from I-8 Markaz to Blue Area. | Two tools in one turn: the tool loop runs both |

### No tool needed

| Prompt | Expect |
| --- | --- |
| What is 2 + 2? | Plain answer, no tool log |
| Explain what a base fare is. | Plain answer, no tool log |

---

## 2. Conversation summarizing

Send these **in order, in one session** (don't refresh). Each user message and each reply counts as one entry in the history, and summarizing starts once more than 10 entries aren't in the summary yet (`MAX_HISTORY = 10`, `KEEP_RECENT = 6`).

Watch two console logs: `Sent to Gemini:` and `summarizedCount:`.

| # | Prompt | Expected `summarizedCount` | What it tests |
| --- | --- | --- | --- |
| 1 | Hi, my name is Hamid and I live near I-8 Markaz. | 0 | A fact to recall later |
| 2 | What's the fare from I-8 Markaz to Blue Area? | 0 | Fare 415, saved for later |
| 3 | What time is it? | 0 | |
| 4 | Give me a random number between 1 and 50. | 0 | Number saved for the second summary |
| 5 | How much from G-11 Markaz to F-6 Markaz? | 0 | Fare 450 |
| 6 | What's my name and where do I live? | **5** | **First summary.** Message 1 now exists only in the summary, so a correct answer means the summary was sent |
| 7 | Which of the two fares you calculated was cheaper? | 5 | 415 is in the summary, 450 is still in the recent messages, so it has to use both |
| 8 | Thanks. What's the fare from Saddar Rawalpindi to Blue Area? | 5 | No new summary: only 10 entries are unsummarized |
| 9 | Remind me what we've talked about so far. | **11** | **Second summary.** The new summary should still include your name and home from the first one |
| 10 | What was the random number you gave me earlier? | 11 | That number (message 4's reply) is now only in the merged summary |

### What to check in the logs

- **Message 6:** `Sent to Gemini:` starts with one `system` message ("Summary of the earlier conversation…") followed by **6** messages, not 11.
- **Messages 7–8:** no extra summary request, and the summary text stays the same.
- **Message 9:** the summary text changes and now covers more of the conversation.

If a request fails, its reply isn't added to the history, so the numbers above shift by one from that point. Refresh and start again.
