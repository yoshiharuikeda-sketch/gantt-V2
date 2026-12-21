import { PpmpLogo } from '@/components/brand/PpmpLogo'
import { LocaleSelector } from '@/components/i18n/LocaleController'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[calc(var(--app-vh)*100)] flex-col items-center justify-center bg-[radial-gradient(ellipse_at_top_left,#eef2ff,transparent_55%),linear-gradient(135deg,#f8fafc,#f1f5f9)] px-4 py-8 text-slate-900 sm:px-8 sm:py-8">
      <header className="mb-6 flex w-full max-w-5xl items-center justify-between gap-2.5 sm:mb-8">
        <PpmpLogo variant="light" markClassName="size-9" className="text-lg" showSubtitle />
        <LocaleSelector compact />
      </header>
      {children}
    </div>
  )
}
