'use client'

import { ThemeController } from '@/components/theme/ThemeController'
import { AppZoomController } from '@/components/layout/AppZoom'
import { LocaleController } from '@/components/i18n/LocaleController'
import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { TooltipProvider } from '@/components/ui/tooltip'

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
          },
        },
      })
  )

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeController />
      <AppZoomController />
      <LocaleController />
      <TooltipProvider>
        {children}
      </TooltipProvider>
      {process.env.NODE_ENV === 'development' && <ReactQueryDevtools />}
    </QueryClientProvider>
  )
}
