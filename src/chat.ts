// Talking to the model. sendMessage() takes the conversation and returns
// Gemini's reply, summarizing old messages and running tools along the way.

import OpenAI from "openai";
import { tools, runTool } from "./tools";
import { finishTrace, type Trace, type TraceRound } from "./trace";

const MODEL = "gemini-3.1-flash-lite";
const MAX_HISTORY = 10; // more unsummarized messages than this → summarize
const KEEP_RECENT = 6; // how many recent messages are always sent as they are
const MAX_TOOL_ROUNDS = 5;
const MAX_TOOL_CALLS = 20;

// Gemini through its OpenAI-compatible endpoint.
// The x-stainless-* headers are extra headers the SDK adds; they are removed
// because Gemini's endpoint blocks them in the browser (CORS).
const client = new OpenAI({
  apiKey: import.meta.env.VITE_GEMINI_API_KEY,
  baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
  dangerouslyAllowBrowser: true,
  defaultHeaders: {
    "x-stainless-arch": null,
    "x-stainless-lang": null,
    "x-stainless-os": null,
    "x-stainless-package-version": null,
    "x-stainless-retry-count": null,
    "x-stainless-runtime": null,
    "x-stainless-runtime-version": null,
    "x-stainless-timeout": null,
  },
});

// One entry in the conversation history the app keeps
export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

// Sends the conversation to the model and returns its reply, in 3 steps:
//   1. Fold old messages into the summary if the history got long
//   2. Build what Gemini sees: the summary, then the messages not in it
//   3. Ask Gemini; if it asks for tools, run them and ask again, until it
//      answers with text (or asks the user to pick an option)
//
// The tool calls and results only live inside this function; the history the
// app keeps is just the user/assistant text messages.
export async function sendMessage(
  history: ChatMessage[],
  summary: string,
  summarizedCount: number,
): Promise<{
  reply: string;
  summary: string;
  summarizedCount: number;
  options?: string[];
  trace: Trace;
}> {
  const trace: Trace = {
    userMessage: history[history.length - 1].content,
    startedAt: performance.now(),
    time: new Date().toISOString(),
    rounds: [],
  };

  try {
    // 1. Summary
    const updated = await updateSummary(
      history,
      summary,
      summarizedCount,
      trace,
    );

    // 2. Messages sent to Gemini
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
    if (updated.summary) {
      messages.push({
        role: "system",
        content: `Summary of the earlier conversation:\n${updated.summary}`,
      });
    }
    messages.push(...history.slice(updated.summarizedCount));
    
    // 3. Ask Gemini, running tools, until it answers with text
    for (let round = 1; round <= MAX_TOOL_ROUNDS; round++) {
      const roundStart = performance.now();
      console.log(`Request to Gemini (round ${round}):`, structuredClone({ model: MODEL, messages, tools }));
      const response = await client.chat.completions.create({
        model: MODEL,
        messages,
        tools,
      });

      const currentRound: TraceRound = {
        geminiMs: performance.now() - roundStart,
        tokens: response.usage?.total_tokens,
        inputTokens: response.usage?.prompt_tokens,
        outputTokens: response.usage?.completion_tokens,
        toolCalls: [],
      };
      trace.rounds.push(currentRound);

      const reply = response.choices[0].message;
      console.log("Gemini response:", reply);

      // No tools requested: this is the final answer
      if (!reply.tool_calls) {
        console.log("summarizedCount:", updated.summarizedCount);
        finishTrace(trace, "answer", reply.content ?? "");
        return { reply: reply.content ?? "", ...updated, trace };
      }

      // Keep the model's tool request (sent back as-is, Gemini needs it),
      // then add one result per tool call
      messages.push(reply);
      let callsRun = 0;

      for (const toolCall of reply.tool_calls) {
        if (toolCall.type !== "function") continue;
        const args = JSON.parse(toolCall.function.arguments || "{}");

        // askUser isn't run: it ends the turn and shows the options in the UI
        if (toolCall.function.name === "askUser") {
          currentRound.toolCalls.push({
            name: "askUser",
            args,
            result: "waiting for the user",
            ms: 0,
          });
          finishTrace(trace, "askUser", args.question);
          return { reply: args.question, options: args.options, ...updated, trace };
        }

        // Over the cap: reply with an error instead of running the tool
        if (callsRun >= MAX_TOOL_CALLS) {
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: JSON.stringify({
              error: "Too many tool calls at once. Ask for fewer.",
            }),
          });
          continue;
        }
        callsRun++;

        const toolStart = performance.now();
        const result = runTool(toolCall.function.name, args);
        currentRound.toolCalls.push({
          name: toolCall.function.name,
          args,
          result,
          ms: performance.now() - toolStart,
        });
        console.log(`Tool ${toolCall.function.name}`, args, "->", result);

        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        });
      }
    }

    // Gemini kept asking for tools: stop instead of looping forever
    console.warn(`Stopped after ${MAX_TOOL_ROUNDS} tool rounds`);
    const fallback =
      "Sorry, I couldn't finish that. Please try asking in a simpler way.";
    finishTrace(trace, "roundLimit", fallback);
    return { reply: fallback, ...updated, trace };
  } catch (err) {
    trace.error = String(err);
    finishTrace(trace, "error");
    throw err;
  }
}

// Step 1 of sendMessage(). Once more than MAX_HISTORY messages aren't in the
// summary yet, asks Gemini to fold all but the last KEEP_RECENT of them into
// the summary. `summarizedCount` is how many messages (from the start of the
// history) the summary already covers.
async function updateSummary(
  history: ChatMessage[],
  summary: string,
  summarizedCount: number,
  trace: Trace,
): Promise<{ summary: string; summarizedCount: number }> {
  const unsummarized = history.length - summarizedCount;
  if (unsummarized <= MAX_HISTORY) return { summary, summarizedCount };

  const olderMessages = history.slice(
    summarizedCount,
    history.length - KEEP_RECENT,
  );
  const summaryStart = performance.now();

  const summaryResponse = await client.chat.completions.create({
    model: MODEL,
    messages: [
      {
        role: "system",
        content: `
          Summarize the conversation while preserving:
          - Important user information and preferences.
          - Decisions and conclusions.
          - Ongoing tasks context.
          - Unresolved questions.

          Remove irrelevant details and small talk.
          Do not invent information.
          Incorporate the previous summary into the new one.
        `,
      },
      {
        role: "user",
        content: `
          Previous summary:
          ${summary || "No previous summary."}
           Older messages:
          ${JSON.stringify(olderMessages)}
        `,
      },
    ],
  });

  trace.summary = {
    ms: performance.now() - summaryStart,
    tokens: summaryResponse.usage?.total_tokens,
    inputTokens: summaryResponse.usage?.prompt_tokens,
    outputTokens: summaryResponse.usage?.completion_tokens,
    messagesSummarized: olderMessages.length,
  };

  const generatedSummary = summaryResponse.choices[0]?.message?.content;
  if (!generatedSummary) return { summary, summarizedCount };

  return {
    summary: generatedSummary,
    summarizedCount: summarizedCount + olderMessages.length,
  };
}
