// Everything about tools lives here.
// To add a tool: describe it in `tools`, then handle its name in `runTool`.

import OpenAI from "openai";
import { getCabDetails, calculateFare, cabData } from "./mockDb";

// What the model is told it can call
export const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "getCurrentTime",
      description: "Get the current local time.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getRandomNumber",
      description:
        "Get a random whole number between min and max (both included).",
      parameters: {
        type: "object",
        properties: {
          min: { type: "number", description: "Smallest allowed number" },
          max: { type: "number", description: "Largest allowed number" },
        },
        required: ["min", "max"],
      },
    },
  },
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
            description: "The passenger's pickup location.",
          },
          destination: {
            type: "string",
            description: "The passenger's destination.",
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
      description: "List all available cab routes as 'pickup → destination'.",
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
        "Ask the user to pick one option when their request is missing details " +
        "(for example, a fare request with no route). Get real options from " +
        "other tools, such as listRoutes, instead of inventing them.",
      parameters: {
        type: "object",
        properties: {
          question: {
            type: "string",
            description: "The question to show the user.",
          },
          options: {
            type: "array",
            items: { type: "string" },
            description: "The choices the user can pick from.",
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
  if (name === "getCurrentTime") {
    return new Date().toLocaleTimeString();
  }

  if (name === "getRandomNumber") {
    return Math.floor(Math.random() * (args.max - args.min + 1)) + args.min;
  }

  if (name === "getCabFare") {
    const cab = getCabDetails(args.pickup, args.destination);
    if (!cab) return { error: "Sorry, this route is not available." };
    return { fare: calculateFare(cab.baseFare, cab.distanceKm, cab.ratePerKm) };
  }
  
  if (name === "listRoutes") {
    return cabData.map((cab) => `${cab.pickup} → ${cab.destination}`);
  }

  return { error: `Unknown tool: ${name}` };
}
