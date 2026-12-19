'use client'

import { useMemo, useState } from 'react'
import { ListFilter, Search, X } from 'lucide-react'
import { CheckboxBox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { useT } from '@/components/i18n/LocaleController'
import type { SheetFilterOption } from '@/lib/utils/sheetFilter'

interface SheetColumnFilterPopoverProps {
  columnLabel: string
  options: readonly SheetFilterOption[]
  selectedValues: readonly string[] | undefined
  onChange: (nextSelected: string[] | undefined) => void
}

export function SheetColumnFilterPopover({
  columnLabel,
  options,
  selectedValues,
  onChange,
}: SheetColumnFilterPopoverProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const isActive = selectedValues !== undefined
  const selectedSet = useMemo(
    () => (selectedValues ? new Set(selectedValues) : null),
    [selectedValues],
  )

  const visibleOptions = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return options
    return options.filter((opt) => opt.label.toLowerCase().includes(q))
  }, [options, search])

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (!nextOpen) setSearch('')
  }

  const toggleOption = (value: string, checked: boolean) => {
    const next = new Set(selectedSet ?? options.map((opt) => opt.value))
    if (checked) {
      next.add(value)
    } else {
      next.delete(value)
    }
    if (options.length > 0 && options.every((opt) => next.has(opt.value))) {
      onChange(undefined)
      return
    }
    onChange([...next])
  }

  const applySearchMatch = () => {
    if (!search.trim()) return
    onChange(visibleOptions.map((opt) => opt.value))
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={t(`${columnLabel}で絞り込み`, `Filter by ${columnLabel}`)}
            title={
              isActive
                ? t(`${columnLabel}で絞り込み中`, `Filtered by ${columnLabel}`)
                : t(`${columnLabel}をフィルター`, `Filter ${columnLabel}`)
            }
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className={`inline-flex size-5 shrink-0 items-center justify-center rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500 ${
              isActive
                ? 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
                : 'text-slate-400 hover:bg-slate-200/70 hover:text-slate-700'
            }`}
          >
            <ListFilter className="h-3 w-3" aria-hidden="true" />
          </button>
        }
      />
      <PopoverContent
        align="start"
        className="w-64 gap-2 p-2.5"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <PopoverTitle className="truncate text-xs font-semibold text-foreground">
            {columnLabel}
          </PopoverTitle>
          {isActive && (
            <button
              type="button"
              onClick={() => onChange(undefined)}
              className="shrink-0 text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              {t('解除', 'Clear')}
            </button>
          )}
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && search.trim()) {
                e.preventDefault()
                applySearchMatch()
              }
            }}
            placeholder={t('値を検索...', 'Search values...')}
            aria-label={t(`${columnLabel}の値を検索`, `Search ${columnLabel} values`)}
            className="h-7 w-full rounded-md border border-border bg-background pl-7 pr-6 text-xs outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label={t('検索語をクリア', 'Clear search')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5 text-[11px]">
          {search.trim() ? (
            <button
              type="button"
              disabled={visibleOptions.length === 0}
              onClick={applySearchMatch}
              className="font-medium text-indigo-600 hover:underline disabled:opacity-40 disabled:no-underline"
            >
              {t(`一致のみ選択 (${visibleOptions.length})`, `Select matching (${visibleOptions.length})`)}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChange(undefined)}
                className="font-medium text-indigo-600 hover:underline"
              >
                {t('すべて選択', 'Select all')}
              </button>
              <span className="text-border">|</span>
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-muted-foreground hover:text-foreground hover:underline"
              >
                {t('すべて解除', 'Clear all')}
              </button>
            </div>
          )}
        </div>

        <div className="max-h-56 overflow-y-auto space-y-0.5 pr-0.5">
          {visibleOptions.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              {t('一致する項目がありません', 'No matching items')}
            </p>
          ) : (
            visibleOptions.map((option) => {
              const checked = selectedSet === null ? true : selectedSet.has(option.value)
              return (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs select-none hover:bg-accent hover:text-accent-foreground"
                >
                  <span className="relative flex size-4 shrink-0 items-center justify-center">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => toggleOption(option.value, e.target.checked)}
                      className="peer sr-only"
                    />
                    <CheckboxBox
                      checked={checked}
                      className="peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 peer-focus-visible:ring-offset-1"
                    />
                  </span>
                  <span className="flex-1 truncate" title={option.label}>
                    {option.label}
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {option.count}
                  </span>
                </label>
              )
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
