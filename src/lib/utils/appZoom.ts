export const APP_ZOOM_STORAGE_KEY = 'gantt-app-zoom'
export const APP_ZOOM_LEVELS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200] as const

export function readAppZoom(value: unknown): number {
  const zoom = typeof value === 'string' ? Number(value) : value
  return APP_ZOOM_LEVELS.some(level => level === zoom) ? Number(zoom) : 100
}

export function stepAppZoom(zoom: number, direction: -1 | 1): number {
  const index = APP_ZOOM_LEVELS.findIndex(level => level === readAppZoom(zoom))
  return APP_ZOOM_LEVELS[Math.max(0, Math.min(APP_ZOOM_LEVELS.length - 1, index + direction))]
}

export function getAppScale(): number {
  if (typeof document === 'undefined') return 1
  return Number(document.documentElement.style.getPropertyValue('--app-zoom')) || 1
}

// Pointer coordinates and DOM rectangles include CSS zoom; scroll offsets and layout widths do not.
export function toLayoutPixels(value: number): number {
  return value / getAppScale()
}

export function getLayoutViewport() {
  return { width: toLayoutPixels(window.innerWidth), height: toLayoutPixels(window.innerHeight) }
}

export function toLayoutRect(rect: { left: number; top: number; right: number; bottom: number; width?: number; height?: number }) {
  return { left: toLayoutPixels(rect.left), top: toLayoutPixels(rect.top),
    right: toLayoutPixels(rect.right), bottom: toLayoutPixels(rect.bottom),
    width: toLayoutPixels(rect.width ?? rect.right - rect.left), height: toLayoutPixels(rect.height ?? rect.bottom - rect.top) }
}

export const APP_ZOOM_INIT_SCRIPT = `(function(){try{var z=Number(localStorage.getItem('${APP_ZOOM_STORAGE_KEY}'));if(${JSON.stringify(APP_ZOOM_LEVELS)}.indexOf(z)<0)z=100;document.documentElement.style.setProperty('--app-zoom',String(z/100))}catch(e){}})()`
