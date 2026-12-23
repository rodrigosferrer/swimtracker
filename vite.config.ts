import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    // Las pruebas comparten una base local: correrlas en serie evita interferencias.
    fileParallelism: false,
  },
})
