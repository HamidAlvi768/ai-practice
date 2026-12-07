// Evals: fixed test messages with expectations, checked automatically.

import type { Trace } from "./trace";
import { sendMessage } from "./chat";

// One test: a message to send, and what should happen
type EvalCase = {
  name: string;
  input: string;
  expect: {
    outcome?: Trace["outcome"];
    tools?: string[];        // exact set of tool names; [] = none
    replyIncludes?: string;  // the reply must contain this text
    maxRounds?: number;      // must finish within this many rounds
  };
};

const evalCases: EvalCase[] = [
  {
    name: "Plain question uses no tools",
    input: "What is 2 + 2?",
    expect: { outcome: "answer", tools: [], replyIncludes: "4", maxRounds: 1 },
  },
  {
    name: "Fare with a full route",
    input: "What's the fare from I-8 Markaz to Blue Area?",
    expect: { outcome: "answer", tools: ["getCabFare"], replyIncludes: "415", maxRounds: 2 },
  },
  {
    name: "Vague fare request asks the user",
    input: "Give me the fare.",
    expect: { outcome: "askUser", tools: ["listRoutes", "askUser"] },
  },
  {
    name: "Route that doesn't exist",
    input: "What's the fare from Blue Area to I-8 Markaz?",
    expect: { outcome: "answer", tools: ["getCabFare"] },
  },
  {
    name: "Fare for every route (chained tools)",
    input: "What's the fare for every route you have?",
    expect: { outcome: "answer", tools: ["listRoutes", "getCabFare"], maxRounds: 3 },
  },
];

async function runEvals(runsPerCase = 5) {
  if (!Number.isSafeInteger(runsPerCase) || runsPerCase < 1) {
    throw new RangeError("runsPerCase must be a positive integer");
  }

  const results: Record<string, unknown>[] = [];
  const summary = [];

  for (const evalCase of evalCases) {
    let passed = 0;

    for (let run = 1; run <= runsPerCase; run++) {
      const result = await runEval(evalCase);
      results.push({ name: evalCase.name, run, ...result });
      if (result.status === "PASS") passed++;
    }

    summary.push({
      name: evalCase.name,
      runs: runsPerCase,
      passed,
      failed: runsPerCase - passed,
      passRate: `${((passed / runsPerCase) * 100).toFixed(1)}%`,
    });
  }

  console.table(results);
  console.table(summary);
}

// Grade one fresh, one-message conversation.
async function runEval({ input, expect }: EvalCase) {
  try {
    const { reply, trace } = await sendMessage(
      [{ role: "user", content: input }],
      "",
      0,
    );
    const toolsRun = trace.rounds.flatMap((r) => r.toolCalls.map((t) => t.name));
    const rounds = trace.rounds.length;
    const failures: string[] = [];

    // Check how the turn ended when the case specifies an outcome.
    if (expect.outcome !== undefined && trace.outcome !== expect.outcome) {
      failures.push(`Expected outcome ${expect.outcome}, got ${trace.outcome}`);
    }

    // Skip this check if tools is omitted. An empty list requires zero tools.
    if (expect.tools !== undefined) {
      const expectedTools = [...new Set(expect.tools)];
      const actualTools = new Set(toolsRun);

      // Fail if the unique counts differ or an expected tool is missing.
      if (
        expectedTools.length !== actualTools.size ||
        expectedTools.some((tool) => !actualTools.has(tool))
      ) {
        failures.push(
          `Expected tools [${expectedTools.join(", ")}], got [${[...actualTools].join(", ")}]`,
        );
      }
    }

    // Check for the required text in the reply when specified.
    if (expect.replyIncludes !== undefined && !reply.includes(expect.replyIncludes)) {
      failures.push(`Expected reply to include "${expect.replyIncludes}"`);
    }

    // Fail if the model used more rounds than the case allows.
    if (expect.maxRounds !== undefined && rounds > expect.maxRounds) {
      failures.push(`Expected at most ${expect.maxRounds} rounds, got ${rounds}`);
    }

    return {
      status: failures.length === 0 ? "PASS" : "FAIL",
      reason: failures.join(" | "),
      outcome: trace.outcome,
      tools: toolsRun.join(", "),
      rounds,
      tokens: trace.totalTokens,
      reply,
    };
  } catch (err) {
    const reason = String(err);
    return { status: "FAIL", reason, outcome: "error", reply: reason };
  }
}

// Call runEvals() or runEvals(10) from the browser console.
Object.assign(window, { runEvals });
