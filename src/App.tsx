import { useState, type FormEvent, type KeyboardEvent } from "react";
import "./App.css";
import { sendMessage, type ChatMessage } from "./chat";

const MAX_LENGTH = 500;

function App() {
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [summary, setSummary] = useState("");
  const [summarizedCount, setSummarizedCount] = useState(0);
  const [options, setOptions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const trimmed = prompt.trim();
  const canSubmit = trimmed.length > 0 && !isLoading;

  async function submit(text: string) {
    if (!text || isLoading) return;

    // 1. Add the user's message to the history and show it right away
    const history: ChatMessage[] = [
      ...messages,
      { role: "user", content: text },
    ];
    setMessages(history);
    setPrompt("");
    setError("");
    setOptions([]);
    setIsLoading(true);

    // 2. Ask the model (runs any tools it needs) and add its reply
    try {
      const result = await sendMessage(history, summary, summarizedCount);
      setSummary(result.summary);
      setSummarizedCount(result.summarizedCount);
      setOptions(result.options ?? []);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: result.reply },
      ]);
    } catch (err) {
      console.error(err);
      setError("Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    submit(trimmed);
  }

  // Enter submits; Shift+Enter adds a new line
  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit(trimmed);
    }
  }

  return (
    <main className="prompt-page">
      <h1>Ask anything</h1>

      {messages.length > 0 && (
        <ul className="conversation">
          {messages.map((m, i) => (
            <li key={i} className={m.role}>
              <p>{m.content}</p>
            </li>
          ))}
          {isLoading && <li className="assistant thinking">Thinking...</li>}
        </ul>
      )}

      {options.length > 0 && (
        <fieldset className="options">
          {options.map((option) => (
            <label key={option}>
              <input type="radio" name="option" value={option} onChange={() => submit(option)} />
              {option}
            </label>
          ))}
        </fieldset>
      )}

      {error && <p className="error">{error}</p>}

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
    </main>
  );
}

export default App;
