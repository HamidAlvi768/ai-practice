// Evals: fixed test messages with expectations, checked automatically.

import type { Trace } from "./trace";
import { sendMessage } from "./chat";

// One test: a message to send, and what should happen
type EvalCase = {
  name: string;
  input: string;
  expect: {
    outcome?: Trace["outcome"];
    tools?: string[]; // exact set of tool names; [] = none
    allowedTools?: string[]; // may also be called, but don't have to be
    replyIncludes?: string; // the reply must contain this text
    maxRounds?: number; // must finish within this many rounds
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
    expect: {
      outcome: "answer",
      tools: ["getCabFare"],
      replyIncludes: "415",
      maxRounds: 2,
    },
  },
  {
    name: "Vague fare request asks the user",
    input: "Give me the fare.",
    expect: { outcome: "askUser", tools: ["listRoutes", "askUser"] },
  },
  {
    name: "Route that doesn't exist",
    input: "What's the fare from Blue Area to I-8 Markaz?",
    // No outcome: answering and offering other routes via askUser are both fine
    expect: {
      tools: ["getCabFare"],
      allowedTools: ["listRoutes", "askUser"],
      maxRounds: 3,
    },
  },
  {
    name: "Fare for every route (chained tools)",
    input: "What's the fare for every route you have?",
    expect: {
      outcome: "answer",
      tools: ["listRoutes", "getCabFare"],
      maxRounds: 3,
    },
  },
];

// Sends each test case as a fresh, one-message conversation and grades the result.
async function runEvals(runsPerCase = 5) {
  const results: Record<string, unknown>[] = [];

  for (const { name, input, expect } of evalCases) {
    for (let run = 1; run <= runsPerCase; run++) {
      try {
        const { reply, trace } = await sendMessage(
          [{ role: "user", content: input }],
          "",
          0,
        );
        const toolsRun = trace.rounds.flatMap((r) =>
          r.toolCalls.map((t) => t.name),
        );
        const rounds = trace.rounds.length;
        const failures: string[] = [];

        // Check how the turn ended when the case specifies an outcome.
        if (expect.outcome !== undefined && trace.outcome !== expect.outcome) {
          failures.push(
            `Expected outcome ${expect.outcome}, got ${trace.outcome}`,
          );
        }

        // Skip this check if tools is omitted. An empty list requires zero tools.
        if (expect.tools !== undefined) {
          const expectedTools = [...new Set(expect.tools)];
          // Allowed tools are left out, so they can't cause a failure.
          const actualTools = new Set(
            toolsRun.filter((tool) => !expect.allowedTools?.includes(tool)),
          );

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
        if (
          expect.replyIncludes !== undefined &&
          !reply.includes(expect.replyIncludes)
        ) {
          failures.push(`Expected reply to include "${expect.replyIncludes}"`);
        }

        // Fail if the model used more rounds than the case allows.
        if (expect.maxRounds !== undefined && rounds > expect.maxRounds) {
          failures.push(
            `Expected at most ${expect.maxRounds} rounds, got ${rounds}`,
          );
        }

        results.push({
          name,
          run,
          status: failures.length === 0 ? "PASS" : "FAIL",
          reason: failures.join(" | "),
          outcome: trace.outcome,
          tools: toolsRun.join(", "),
          rounds,
          tokens: trace.totalTokens,
          reply,
        });
      } catch (err) {
        const reason = String(err);
        results.push({
          name,
          run,
          status: "FAIL",
          reason,
          outcome: "error",
          reply: reason,
        });
      }
    }
  }

  console.table(results);

  const summary = evalCases.map(({ name }) => {
    const caseResults = results.filter((r) => r.name === name);
    const passed = caseResults.filter((r) => r.status === "PASS").length;
    const total = caseResults.length;

    return {
      name,
      runs: total,
      passed,
      failed: total - passed,
      passRate: `${((passed / total) * 100).toFixed(1)}%`,
    };
  });

  console.table(summary);

  // Show only failed evaluations for error analysis.
  const failedResults = results.filter((r) => r.status === "FAIL");

  console.table(failedResults);
}

// Lets you call runEvals() from the browser console
Object.assign(window, { runEvals });
