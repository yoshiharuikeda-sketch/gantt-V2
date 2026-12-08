import { useRef } from 'react'
import { useT } from '@/components/i18n/LocaleController'

// ─── DatePickerButton ─────────────────────────────────────────────────────────

/** Calendar icon + hidden date input overlay. Shown at the right edge of a selected date cell. */
export function DatePickerButton({
  currentValue,
  onCommit,
  minDate,
  maxDate,
}: {
  currentValue: string | null | undefined
  onCommit: (dateVal: string) => void
  minDate?: string
  maxDate?: string
}) {
  const t = useT()
  const hiddenRef = useRef<HTMLInputElement>(null)
  return (
    <div style={{ position: 'absolute', right: 0, top: 0, height: '100%', display: 'flex', alignItems: 'center', pointerEvents: 'none' }}>
      <button
        tabIndex={-1}
        style={{ pointerEvents: 'auto', padding: '0 4px', background: 'none', border: 'none', cursor: 'pointer', lineHeight: 1, fontSize: 12, color: '#6366f1', display: 'flex', alignItems: 'center' }}
        onMouseDown={(e) => {
          e.preventDefault()
          e.stopPropagation()
          hiddenRef.current?.showPicker?.()
          hiddenRef.current?.click()
        }}
        title={t('日付を選択', 'Pick date')}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect x="1" y="3" width="14" height="12" rx="2" stroke="currentColor" strokeWidth="1.5"/>
          <path d="M1 7h14" stroke="currentColor" strokeWidth="1.5"/>
          <path d="M5 1v4M11 1v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        </svg>
      </button>
      <input
        ref={hiddenRef}
        type="date"
        tabIndex={-1}
        style={{ position: 'absolute', right: 0, top: 0, width: 0, height: 0, opacity: 0, pointerEvents: 'none' }}
        value={currentValue ?? ''}
        min={minDate}
        max={maxDate}
        onChange={(e) => {
          if (e.target.value) onCommit(e.target.value)
        }}
      />
    </div>
  )
}

