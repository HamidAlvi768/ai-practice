// Everything about tools lives here.
// To add a tool: describe it in `tools`, then handle its name in `runTool`.

import OpenAI from "openai";
import { getCabDetails, calculateFare, cabData } from "./mockDb";

// What the model is told it can call
export const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "getCabFare",
      description:
        "Find and calculate the cab fare for a given pickup and destination.",
      parameters: {
        type: "object",
        properties: {
          pickup: {
            type: "string",
          },
          destination: {
            type: "string",
          },
        },
        required: ["pickup", "destination"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "listRoutes",
      description: "List all available cab routes as 'pickup → destination'."+
      " Only use when the user hasn't given a full pickup and destination.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  // askUser has no branch in runTool: sendMessage() in chat.ts handles it by
  // ending the turn and showing the options in the UI
  {
    type: "function",
    function: {
      name: "askUser",
      description:
        "Ask the user to choose when details are missing (e.g. a fare with no route). " +
        "Take options from tools like listRoutes; never invent them.",
      parameters: {
        type: "object",
        properties: {
          question: {
            type: "string",
          },
          options: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["question", "options"],
      },
    },
  },
];

// What actually happens when the model calls a tool.
// `args` is the parsed JSON the model sent; the return value is sent back to it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- model's JSON args are untyped
export function runTool(name: string, args: Record<string, any>): unknown {
  if (name === "getCabFare") {
    const cab = getCabDetails(args.pickup, args.destination);
    if (!cab) {
      return {
        error: "Sorry, this route is not available.",
        nextAction:
          "Report this route as unavailable. Answer directly if this was the only requested route. Offer other routes only if the user asked for alternatives.",
      };
    }
    return { fare: calculateFare(cab.baseFare, cab.distanceKm, cab.ratePerKm) };
  }

  if (name === "listRoutes") {
    return cabData.map((cab) => `${cab.pickup} → ${cab.destination}`);
  }

  return { error: `Unknown tool: ${name}` };
}
