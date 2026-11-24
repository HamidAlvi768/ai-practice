import { useState, type FormEvent, type KeyboardEvent } from 'react'
import './App.css'

const MAX_LENGTH = 500

type Submission = {
  id: number
  text: string
  time: string
}

function App() {
  const [prompt, setPrompt] = useState('')
  const [submissions, setSubmissions] = useState<Submission[]>([])

  const trimmed = prompt.trim()
  const remaining = MAX_LENGTH - prompt.length
  const canSubmit = trimmed.length > 0

  function submit() {
    if (!canSubmit) return
    setSubmissions((prev) => [
      { id: Date.now(), text: trimmed, time: new Date().toLocaleTimeString() },
      ...prev,
    ])
    setPrompt('')
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    submit()
  }

  // Ctrl+Enter (or Cmd+Enter) submits without reaching for the mouse
  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <main className="prompt-page">
      <h1>Ask anything</h1>

      <form className="prompt-form" onSubmit={handleSubmit}>
        <label htmlFor="prompt">Your prompt</label>
        <textarea
          id="prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={MAX_LENGTH}
          rows={3}
          placeholder="Type your prompt here..."
          autoFocus
        />

        <div className="prompt-footer">
          <span className={remaining < 50 ? 'counter warn' : 'counter'}>
            {remaining} characters left
          </span>
          <div className="actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setPrompt('')}
              disabled={prompt.length === 0}
            >
              Clear
            </button>
            <button type="submit" disabled={!canSubmit}>
              Submit
            </button>
          </div>
        </div>
        <p className="hint">Press Ctrl + Enter to submit</p>
      </form>

      {submissions.length > 0 && (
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
      )}
    </main>
  )
}

export default App
