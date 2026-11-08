import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // tailwindcss() يحوّل الفئات التي نكتبها في الـ markup (bg-brand ...) إلى CSS.
  plugins: [react(), tailwindcss()],
})