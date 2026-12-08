import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { claudeServer } from './claudeServer.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), claudeServer()],
})
