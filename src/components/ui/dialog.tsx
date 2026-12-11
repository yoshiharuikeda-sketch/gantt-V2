"use client"

import { getLayoutViewport, toLayoutPixels, toLayoutRect } from '@/lib/utils/appZoom'
import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { clampPopupPosition, placePopupAwayFromAnchor, type PopupAnchor } from "@/lib/utils/popupPlacement"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  draggable = false,
  overlayClassName,
  anchorRect,
  ref,
  style,
  onPointerDown,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  draggable?: boolean
  overlayClassName?: string
  anchorRect?: PopupAnchor
}) {
  const [position, setPosition] = React.useState<{ left: number; top: number } | null>(null)
  const [popupElement, setPopupElement] = React.useState<HTMLElement | null>(null)
  const popupRef = React.useCallback((element: HTMLDivElement | null) => {
    setPopupElement(element)
    if (typeof ref === 'function') ref(element)
    else if (ref) ref.current = element
  }, [ref])
  const hasDragged = React.useRef(false)
  const placedPosition = React.useRef<{ left: number; top: number } | null>(null)
  React.useLayoutEffect(() => {
    const popup = popupElement
    if (!popup || !anchorRect) return
    const apply = (pos: { left: number; top: number }) => {
      const maxHeight = Math.max(240, getLayoutViewport().height - pos.top - 8)
      Object.assign(popup.style, { left: `${pos.left}px`, top: `${pos.top}px`, maxHeight: `${maxHeight}px`, transform: 'none', translate: 'none' })
    }
    if (!hasDragged.current) {
      // Lock the initial placement on open so editing content height does not jump the popup under the pointer.
      const next = placePopupAwayFromAnchor(toLayoutRect(anchorRect), { width: popup.offsetWidth, height: popup.offsetHeight }, { width: getLayoutViewport().width, height: getLayoutViewport().height })
      placedPosition.current = next
      apply(next)
    }
    const onResize = () => {
      if (hasDragged.current || !placedPosition.current) return
      const clamped = clampPopupPosition(placedPosition.current, { width: popup.offsetWidth, height: popup.offsetHeight }, { width: getLayoutViewport().width, height: getLayoutViewport().height })
      placedPosition.current = clamped
      apply(clamped)
    }
    window.addEventListener('resize', onResize)
    return () => { window.removeEventListener('resize', onResize) }
  }, [anchorRect, popupElement])
  const dragCleanup = React.useRef<(() => void) | null>(null)
  React.useEffect(() => () => dragCleanup.current?.(), [])
  return (
    <DialogPortal>
      <DialogOverlay className={overlayClassName} />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        ref={popupRef}
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          draggable && "[&_[data-slot=dialog-title]]:cursor-move [&_[data-slot=dialog-title]]:touch-none [&_[data-slot=dialog-title]]:select-none",
          className
        )}
        style={{ ...style, ...(position ? { left: position.left, top: position.top, maxHeight: undefined, transform: "none", translate: "none" } : {}) }}
        onPointerDown={event => {
          onPointerDown?.(event)
          if (event.defaultPrevented || !draggable || event.button !== 0 || !(event.target instanceof Element)
            || !event.target.closest('[data-slot="dialog-title"]')) return
          hasDragged.current = true
          dragCleanup.current?.()
          const popup = event.currentTarget
          popup.style.maxHeight = ''
          const bounds = toLayoutRect(popup.getBoundingClientRect())
          const pointerId = event.pointerId
          const startX = event.clientX, startY = event.clientY
          const move = (pointer: PointerEvent) => {
            if (pointer.pointerId !== pointerId) return
            const current = toLayoutRect(popup.getBoundingClientRect())
            setPosition({
              left: Math.max(8, Math.min(bounds.left + toLayoutPixels(pointer.clientX - startX), getLayoutViewport().width - current.width - 8)),
              top: Math.max(8, Math.min(bounds.top + toLayoutPixels(pointer.clientY - startY), getLayoutViewport().height - current.height - 8)),
            })
          }
          const stop = (pointer: PointerEvent) => {
            if (pointer.pointerId === pointerId) dragCleanup.current?.()
          }
          dragCleanup.current = () => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', stop)
            window.removeEventListener('pointercancel', stop)
            dragCleanup.current = null
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', stop)
          window.addEventListener('pointercancel', stop)
          event.preventDefault()
          event.stopPropagation()
        }}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2"
                size="icon-sm"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
