'use client'

import { Redo2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/components/i18n/LocaleController'

interface UndoRedoButtonsProps {
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
}

/** Shared toolbar Undo/Redo icon buttons so Gantt and Sheet views render identically. */
export function UndoRedoButtons({ canUndo, canRedo, onUndo, onRedo }: UndoRedoButtonsProps) {
  const t = useT()

  return (
    <>
      <Button
        variant="outline"
        size="icon-sm"
        className="size-8 rounded-md"
        disabled={!canUndo}
        onClick={onUndo}
        aria-label={t('元に戻す', 'Undo')}
        title={t('元に戻す (Cmd+Z)', 'Undo (Cmd+Z)')}
      >
        <Undo2 className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="icon-sm"
        className="size-8 rounded-md"
        disabled={!canRedo}
        onClick={onRedo}
        aria-label={t('やり直す', 'Redo')}
        title={t('やり直し (Cmd+Shift+Z)', 'Redo (Cmd+Shift+Z)')}
      >
        <Redo2 className="h-4 w-4" aria-hidden="true" />
      </Button>
    </>
  )
}
