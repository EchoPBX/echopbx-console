import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { dropTenantData } from '@/lib/session'
import { subscribeActiveTenant } from '@/lib/tenant-store'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
})

// Runs before React renders the next tenant, so nothing of the previous one is read.
subscribeActiveTenant(() => dropTenantData(queryClient))

// A data router, so the route editor can block navigation while it has unsaved changes.
const router = createBrowserRouter([{ path: '*', element: <App /> }])

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </React.StrictMode>,
)
