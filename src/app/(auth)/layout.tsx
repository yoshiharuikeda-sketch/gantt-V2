import { ChartNoAxesGantt } from 'lucide-react'
import { LocaleSelector } from '@/components/i18n/LocaleController'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[calc(var(--app-vh)*100)] flex-col items-center justify-center bg-[radial-gradient(ellipse_at_top_left,#eef2ff,transparent_55%),linear-gradient(135deg,#f8fafc,#f1f5f9)] px-4 py-8 text-slate-900 sm:px-8 sm:py-8">
      <header className="mb-6 flex w-full max-w-5xl items-center justify-between gap-2.5 sm:mb-8">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-500/20"><ChartNoAxesGantt className="size-5" aria-hidden="true" /></span>
          <span className="text-lg font-semibold tracking-tight text-slate-800">GanttV2</span>
        </div>
        <LocaleSelector compact />
      </header>
      {children}
    </div>
  )
}
