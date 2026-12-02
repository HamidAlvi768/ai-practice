// Recording what happened during each sendMessage() call: how long things
// took, which tools ran, how many tokens were used and how it ended.
// Finished traces are saved in localStorage so many runs can be compared.

const MAX_SAVED_TRACES = 100;

// One request to Gemini, plus the tools it asked for
export type TraceRound = {
  geminiMs: number;
  tokens?: number;
  toolCalls: { name: string; args: unknown; result: unknown; ms: number }[];
};

// Everything that happened during one sendMessage() call
export type Trace = {
  userMessage: string;
  startedAt: number;
  time: string;
  rounds: TraceRound[];
  outcome?: "answer" | "askUser" | "roundLimit" | "error";
  error?: string;
  totalMs?: number;
  summary?: { ms: number; tokens?: number; messagesSummarized: number };
};

// Called at every exit of sendMessage(): record how it ended, print and save it
export function finishTrace(trace: Trace, outcome: Trace["outcome"]) {
  trace.outcome = outcome;
  trace.totalMs = performance.now() - trace.startedAt;
  console.log("Trace:", trace);

  const saved = JSON.parse(localStorage.getItem("traces") ?? "[]");
  saved.push(trace);
  localStorage.setItem(
    "traces",
    JSON.stringify(saved.slice(-MAX_SAVED_TRACES)),
  );
}

// Reads the saved traces and adds them up, to compare many messages at once
function traceStats() {
  const traces: Trace[] = JSON.parse(localStorage.getItem("traces") ?? "[]");
  if (traces.length === 0) return "No saved traces yet.";

  const outcomes: Record<string, number> = {};
  let totalMs = 0;
  let totalRounds = 0;
  let totalTokens = 0;

  for (const t of traces) {
    const outcome = t.outcome ?? "unknown";
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;

    totalMs += t.totalMs ?? 0;
    totalRounds += t.rounds.length;
    totalTokens += t.summary?.tokens ?? 0;
    for (const r of t.rounds) totalTokens += r.tokens ?? 0;
  }

  return {
    traces: traces.length,
    avgMs: Math.round(totalMs / traces.length),
    avgRounds: Number((totalRounds / traces.length).toFixed(1)),
    totalTokens,
    outcomes,
  };
}

// Lets you call traceStats() from the browser console
Object.assign(window, { traceStats });
