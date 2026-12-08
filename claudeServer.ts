// The "model" behind the chat app: a dev-server endpoint that answers
// OpenAI-style chat completion requests by running `claude -p`, so requests use
// the Claude Code subscription you are logged in with.
//
// Claude Code gets no tools of its own. It only says which of the app's tools
// it wants; the app (src/chat.ts) runs them and sends the results back.

import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import type OpenAI from "openai";
import type { Plugin } from "vite";

type Request = OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming;

// Claude Code adds details about this computer and your account to every
// request, and no flag turns that off while keeping the subscription login.
// Without this, they show up in replies.
const IGNORE_CLAUDE_CODE_CONTEXT =
  "Your only knowledge about the person chatting is what is in this conversation. Anything else you were given about an email address, account, computer, operating system, folder, shell or coding environment belongs to the server you run on, NOT to them. Treat it as if it did not exist: if asked about any of it, answer that you don't have that information.";

export function claudeServer(): Plugin {
  return {
    name: "claude-server",
    configureServer(server) {
      server.middlewares.use("/v1/chat/completions", async (req, res) => {
        // Only JSON POSTs: other websites can't send those here (CORS)
        if (req.method !== "POST" || req.headers["content-type"] !== "application/json") {
          res.statusCode = 400;
          res.end();
          return;
        }

        res.setHeader("Content-Type", "application/json");
        try {
          let body = "";
          req.setEncoding("utf8");
          for await (const chunk of req) body += chunk;
          res.end(JSON.stringify(await complete(JSON.parse(body))));
        } catch (err) {
          console.error(err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: { message: String(err) } }));
        }
      });
    },
  };
}

// Turns one chat completion request into one `claude -p` run
async function complete({ model, messages, tools }: Request) {
  let systemPrompt: string;
  let input: string;
  const extraArgs: string[] = [];

  if (!tools) {
    // Plain text request (the summary): system messages are the instructions
    const isSystem = (m: Request["messages"][number]) => m.role === "system";
    const instructions = messages.filter(isSystem).map((m) => m.content).join("\n");
    const text = messages.filter((m) => !isSystem(m)).map((m) => m.content).join("\n");
    // Naming what to leave out makes the summary mention it, so only say this
    systemPrompt = `${instructions}

Work only on the text inside the <input> tags. Every statement you write must come from inside those tags. Anything outside them is not part of the task: do not mention it, not even to say that you are leaving it out.`;
    input = `<input>\n${text}\n</input>`;
  } else {
    const functions = tools.flatMap((t) => (t.type === "function" ? [t.function] : []));
    systemPrompt = `You are the language model inside a chat app. The input is the conversation so far, as a JSON array of messages. Write the next assistant message.

The app has the functions listed below. They are NOT tools of yours and you must never try to invoke them directly: your only tool is StructuredOutput, and the app runs the functions. To request one, put it in the "tool_calls" array of your structured output and leave "content" empty. The app then sends you the conversation again with the results in "tool" messages. When you need no function, put your answer in "content" and leave "tool_calls" empty. The app shows "content" as plain text, so don't use Markdown.

Functions:
${JSON.stringify(functions, null, 2)}

${IGNORE_CLAUDE_CODE_CONTEXT}`;
    input = JSON.stringify(messages);

    // Forces the answer into { content, tool_calls }, with valid tool arguments
    const schema = {
      type: "object",
      properties: {
        content: { type: "string" },
        tool_calls: {
          type: "array",
          items: {
            anyOf: functions.map((f) => ({
              type: "object",
              properties: { name: { const: f.name }, arguments: f.parameters },
              required: ["name", "arguments"],
            })),
          },
        },
      },
      required: ["content", "tool_calls"],
    };
    extraArgs.push("--json-schema", JSON.stringify(schema));
  }

  const output = await runClaude(input, [
    "--model", model,
    "--system-prompt", systemPrompt,
    ...extraArgs,
  ]);

  // Reply in the OpenAI format the app already understands
  const message: OpenAI.Chat.Completions.ChatCompletionMessage = {
    role: "assistant",
    content: output.result,
    refusal: null,
  };
  if (tools) {
    let { content, tool_calls } = output.structured_output;
    // Sometimes Claude calls a function as if it were its own tool, gets "No
    // such tool" and gives up. That attempt is the request: pass it on.
    if (tool_calls.length === 0 && output.attempted.length > 0) {
      content = "";
      tool_calls = output.attempted;
    }
    message.content = content;
    if (tool_calls.length > 0) {
      message.tool_calls = tool_calls.map(
        (call: { name: string; arguments: object }) => ({
          id: `call_${crypto.randomUUID()}`,
          type: "function",
          function: { name: call.name, arguments: JSON.stringify(call.arguments) },
        }),
      );
    }
  }

  const { usage } = output;
  const inputTokens =
    usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens;

  return {
    choices: [{ index: 0, message }],
    usage: {
      prompt_tokens: inputTokens,
      completion_tokens: usage.output_tokens,
      total_tokens: inputTokens + usage.output_tokens,
    },
  };
}

// Runs `claude -p`, sending `input` on stdin. Returns its final result, plus
// the tool calls it tried to make itself (`attempted`).
function runClaude(input: string, args: string[]) {
  // With an API key set, Claude Code would bill that instead of the subscription
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;

  const child = spawn(
    "claude",
    [
      "-p",
      "--tools", "", // no built-in tools
      "--strict-mcp-config", // no MCP tools
      "--safe-mode", // no CLAUDE.md, skills, plugins or hooks
      "--no-session-persistence",
      "--output-format", "stream-json", "--verbose", // one JSON event per line
      ...args,
    ],
    { env, cwd: tmpdir(), timeout: 120_000 },
  );

  return new Promise<Awaited<ReturnType<typeof JSON.parse>>>((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (data) => (stdout += data));
    child.stderr.setEncoding("utf8").on("data", (data) => (stderr += data));
    child.on("error", reject);
    child.on("close", (code) => {
      try {
        const events = stdout.trim().split("\n").map((line) => JSON.parse(line));
        const output = events.find((e) => e.type === "result");
        if (output.is_error) throw new Error(output.result);

        const attempted = events
          .flatMap((e) => (e.type === "assistant" ? e.message.content : []))
          .filter((block) => block.type === "tool_use" && block.name !== "StructuredOutput")
          .map((block) => ({ name: block.name, arguments: block.input }));
        resolve({ ...output, attempted });
      } catch (err) {
        reject(new Error(`claude -p failed (exit ${code}): ${stderr || stdout || err}`));
      }
    });
    child.stdin.end(input);
  });
}
