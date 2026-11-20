import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { shouldRetry } from './api/retry.ts'
import { AuthProvider } from './features/auth/AuthContext.tsx'
import { LocaleProvider } from './i18n/LocaleProvider.tsx'
import './index.css'

// ذاكرة واحدة لكل بيانات الخادم. الترتيب من الخارج: الذاكرة > التوجيه > من سجّل الدخول > الشاشات.
// `retry`: one quick retry for network/server hiccups, none for 4xx (api/retry.ts).
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: shouldRetry } } })
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </LocaleProvider>
  </StrictMode>,
)