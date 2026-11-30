// Talking to the model: one user message in, one final reply out.

import OpenAI from "openai";
import { tools, runTool } from "./tools";

const MODEL = "gemini-3.1-flash-lite";
const MAX_HISTORY = 10;
const KEEP_RECENT = 6;
const MAX_TOOL_ROUNDS = 5;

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

// Sends the conversation to the model and returns its final text reply.
//
// If the model asks for tools, we run them, send the results back, and ask
// again, until it answers with plain text. The tool calls and results only
// live inside this function; the history the app keeps is just the
// user/assistant text messages.
export async function sendMessage(
  history: ChatMessage[],
  summary: string,
  summarizedCount: number,
): Promise<{ reply: string; summary: string; summarizedCount: number; options?: string[]; }> {
  let updatedSummary = summary;
  let updatedCount = summarizedCount;

  // Only look at messages that aren't in the summary yet
  const unsummarized = history.length - summarizedCount;

  let olderMessages: ChatMessage[] = [];

  if (unsummarized > MAX_HISTORY) {
    const splitIndex = history.length - KEEP_RECENT;
    olderMessages = history.slice(summarizedCount, splitIndex);
  }

  if (olderMessages.length > 0) {
    const summaryResponse = await client.chat.completions.create({
      model: MODEL, // Use the same model variable as your existing request.
      messages: [
        {
          role: "system",
          content: `
          Summarize the conversation while preserving:
          - Important user information and preferences.
          - Decisions and conclusions.
          - Ongoing tasks and project context.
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
          ${updatedSummary || "No previous summary."}

          Older messages:
          ${JSON.stringify(olderMessages)}
        `,
        },
      ],
    });
    
    
    const generatedSummary = summaryResponse.choices[0]?.message?.content;
    
    if (generatedSummary) {
      updatedSummary = generatedSummary;
      updatedCount = summarizedCount + olderMessages.length;
    }
  }
  const recentHistory = history.slice(updatedCount);

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];

  if (updatedSummary) {
    messages.push({
      role: "system",
      content: `Summary of the earlier conversation:\n${updatedSummary}`,
    });
  }

  messages.push(...recentHistory);
  console.log("Sent to Gemini:", messages);

  for (let round = 1; round <= MAX_TOOL_ROUNDS; round++) {
    const response = await client.chat.completions.create({
      model: MODEL,
      messages,
      tools,
    });
    const reply = response.choices[0].message;
    console.log("Gemini response:", reply);
    
    // No tools requested: this is the final answer
    if (!reply.tool_calls) {
      console.log("summarizedCount:", updatedCount);
      return { 
        reply: reply.content ?? "",
        summary: updatedSummary,
        summarizedCount: updatedCount,
      };
    }

    // Keep the model's tool request (sent back as-is, Gemini needs it),
    // then add one result per tool call
    messages.push(reply);

    for (const toolCall of reply.tool_calls) {
      if (toolCall.type !== "function") continue;

      const args = JSON.parse(toolCall.function.arguments || "{}");
      if (toolCall.function.name === "askUser") {
        return {
          reply: args.question,
          options: args.options,
          summary: updatedSummary,
          summarizedCount: updatedCount,
        };
      }
      const result = runTool(toolCall.function.name, args);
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
  return {
    reply: "Sorry, I couldn't finish that. Please try asking in a simpler way.",
    summary: updatedSummary,
    summarizedCount: updatedCount,
  };
}
