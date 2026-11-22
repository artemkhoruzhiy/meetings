import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { I18nProvider } from '@heroui/react'
import { RouterProvider } from 'react-router'
import { LOCALE } from './locale'
import { router } from './router'

const queryClient = new QueryClient()

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider locale={LOCALE}>
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>
  )
}
