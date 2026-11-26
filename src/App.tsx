import { useState, type FormEvent, type KeyboardEvent } from "react";
import "./App.css";
import OpenAI from "openai";
import { cabData, getCabDetails, calculateFare } from "./mockDb";

const MAX_LENGTH = 500;

// Tools the model is allowed to call
const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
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
];

type Submission = {
  id: number;
  text: string;
  time: string;
};

function App() {
  type ChatMessage = {
    role: "user" | "assistant";
    content: string;
  };
  const [prompt, setPrompt] = useState("");
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const trimmed = prompt.trim();
  const canSubmit = trimmed.length > 0;

  const openai = new OpenAI({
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

  function getCurrentTime(): string {
    return new Date().toLocaleTimeString();
  }

  function getRandomNumber(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  async function submit(): Promise<void> {
    if (!canSubmit) return;

    const userMessage: ChatMessage = { role: "user", content: trimmed };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);

    setSubmissions((prev) => [
      { id: Date.now(), text: trimmed, time: new Date().toLocaleTimeString() },
      ...prev,
    ]);
    setPrompt("");
    const response = await openai.chat.completions.create({
      model: "gemini-3.1-flash-lite",
      messages: updatedMessages,
      tools: tools,
      tool_choice: "auto",
    });

    // Inspect Gemini's response
    const message = response.choices[0].message;

    const assistantMessage: ChatMessage = {
      role: "assistant",
      content: message.content ?? "",
    };

    setMessages([...updatedMessages, assistantMessage]);

    if (message.tool_calls) {
      // The model can ask for more than one tool in a single reply
      for (const toolCall of message.tool_calls) {
        if (toolCall.type !== "function") continue;

        if (toolCall.function.name === "getCurrentTime") {
          const result = getCurrentTime();
          console.log("getCurrentTime result:", result);
        } else if (toolCall.function.name === "getRandomNumber") {
          const args = JSON.parse(toolCall.function.arguments);
          const result = getRandomNumber(args.min, args.max);
          console.log("getRandomNumber result:", result);
        } else if (toolCall.function.name === "getCabFare") {
          const args = JSON.parse(toolCall.function.arguments);
          const cabDetails = getCabDetails(args.pickup, args.destination);
          if (!cabDetails) {
            console.log("No cab route found for:", args);
          } else {
            const cab = getCabDetails(args.pickup, args.destination);

            if (!cab) {
              console.log("Sorry, this route is not available.");
            } else {
              const fare = calculateFare(
                cab.baseFare,
                cab.distanceKm,
                cab.ratePerKm,
              );

              console.log("Calculated fare:", fare);
              const finalResponse = await openai.chat.completions.create({
                model: "gemini-3.1-flash-lite",
                messages: [
                  ...updatedMessages,

                  // Gemini's original tool-call message
                  response.choices[0].message,

                  // Your application's tool result
                  {
                    role: "tool",
                    tool_call_id: toolCall.id,
                    content: JSON.stringify({ fare }),
                  },
                ],
                tools: tools,
              });

              console.log(finalResponse.choices[0].message.content);

              const assistantMessage: ChatMessage = {
                role: "assistant",
                content: finalResponse.choices[0].message.content ?? "",
              };

              setMessages([...updatedMessages, assistantMessage]);
            }
          }
        }
      }
    } else {
      console.log("Gemini's response:", message.content);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    submit();
  }

  // Enter submits; Shift+Enter adds a new line
  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <main className="prompt-page">
      <h1>Ask anything</h1>

      <form className="prompt-form" onSubmit={handleSubmit}>
        <textarea
          id="prompt"
          aria-label="Your prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={MAX_LENGTH}
          rows={3}
          placeholder="Type your prompt here..."
          autoFocus
        />

        <div className="prompt-footer">
          <div className="actions">
            <button type="submit" disabled={!canSubmit}>
              Submit
            </button>
          </div>
        </div>
      </form>

      {/* {submissions.length > 0 && (
        <section className="submissions">
          <h2>Submitted prompts ({submissions.length})</h2>
          <ul>
            {submissions.map((s) => (
              <li key={s.id}>
                <p>{s.text}</p>
                <time>{s.time}</time>
              </li>
            ))}
          </ul>
        </section>
      )} */}
    </main>
  );
}

export default App;
