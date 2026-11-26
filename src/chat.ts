// Talking to the model: one user message in, one final reply out.

import OpenAI from "openai";
import { tools, runTool } from "./tools";

const MODEL = "gemini-3.1-flash-lite";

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
export async function sendMessage(history: ChatMessage[]): Promise<string> {
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    ...history,
  ];

  while (true) {
    const response = await client.chat.completions.create({
      model: MODEL,
      messages,
      tools,
    });
    const reply = response.choices[0].message;

    // No tools requested: this is the final answer
    if (!reply.tool_calls) {
      return reply.content ?? "";
    }

    // Keep the model's tool request (sent back as-is, Gemini needs it),
    // then add one result per tool call
    messages.push(reply);

    for (const toolCall of reply.tool_calls) {
      if (toolCall.type !== "function") continue;

      const args = JSON.parse(toolCall.function.arguments || "{}");
      const result = runTool(toolCall.function.name, args);
      console.log(`Tool ${toolCall.function.name}`, args, "->", result);

      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: JSON.stringify(result),
      });
    }
  }
}
