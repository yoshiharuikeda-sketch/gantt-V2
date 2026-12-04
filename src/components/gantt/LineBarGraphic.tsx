'use client'

import { barLineColor, lineBarSpan, wavyLinePath, type LineCapPlacement, type LineEndCap, type LinePattern } from '@/lib/utils/barAppearance'

export function LineBarGraphic({ width, color, pattern = 'solid', endCap = 'none', leftCap = 'inset', rightCap = 'inset', compact = false, inline = false }: {
  width: number
  color: string
  pattern?: LinePattern
  endCap?: LineEndCap
  leftCap?: LineCapPlacement
  rightCap?: LineCapPlacement
  compact?: boolean
  inline?: boolean
}) {
  if (width <= 0) return null
  const strokeColor = barLineColor(color)
  const svgHeight = compact ? 6 : 10
  const cy = svgHeight / 2
  const { x1, x2, capSize } = lineBarSpan(width, endCap, compact, leftCap, rightCap)
  const strokeWidth = compact ? 1.5 : 2
  const hasSpan = x2 > x1 + 0.01

  return (
    <svg
      aria-hidden="true"
      data-line-pattern={pattern}
      data-line-end-cap={endCap}
      data-left-cap={leftCap}
      data-right-cap={rightCap}
      width={width}
      height={svgHeight}
      viewBox={`0 0 ${width} ${svgHeight}`}
      className={inline ? 'block overflow-visible' : 'pointer-events-none absolute inset-x-0 overflow-visible'}
      style={inline ? undefined : { bottom: compact ? 0 : -3 }}
    >
      {hasSpan && pattern === 'solid' && (
        <line x1={x1} y1={cy} x2={x2} y2={cy} stroke={strokeColor} strokeWidth={strokeWidth} />
      )}
      {hasSpan && pattern === 'dotted' && (
        <line x1={x1} y1={cy} x2={x2} y2={cy} stroke={strokeColor} strokeWidth={strokeWidth}
          strokeLinecap="round" strokeDasharray={compact ? '0.4 3.2' : '0.5 4.5'} />
      )}
      {hasSpan && pattern === 'dashed' && (
        <line x1={x1} y1={cy} x2={x2} y2={cy} stroke={strokeColor} strokeWidth={strokeWidth}
          strokeDasharray={compact ? '4 2.5' : '6 4'} />
      )}
      {hasSpan && pattern === 'double' && (
        <>
          <line x1={x1} y1={cy - (compact ? 1.2 : 1.8)} x2={x2} y2={cy - (compact ? 1.2 : 1.8)} stroke={strokeColor} strokeWidth={compact ? 1 : 1.25} />
          <line x1={x1} y1={cy + (compact ? 1.2 : 1.8)} x2={x2} y2={cy + (compact ? 1.2 : 1.8)} stroke={strokeColor} strokeWidth={compact ? 1 : 1.25} />
        </>
      )}
      {hasSpan && pattern === 'wavy' && (
        <path
          d={wavyLinePath(x1, x2, cy, compact ? 1.4 : 2.2, compact ? 3.5 : 5)}
          fill="none"
          stroke={strokeColor}
          strokeWidth={compact ? 1.2 : 1.6}
          strokeLinecap="round"
        />
      )}

      {endCap === 'arrow' && capSize > 0 && (
        <>
          {leftCap !== 'none' && <polygon points={`0,${cy} ${capSize},${cy - capSize * 0.55} ${capSize},${cy + capSize * 0.55}`} fill={strokeColor} />}
          {rightCap !== 'none' && <polygon points={`${width},${cy} ${width - capSize},${cy - capSize * 0.55} ${width - capSize},${cy + capSize * 0.55}`} fill={strokeColor} />}
        </>
      )}
      {endCap === 'dot' && capSize > 0 && (
        <>
          {leftCap !== 'none' && <circle cx={leftCap === 'seam' ? 0 : capSize} cy={cy} r={capSize} fill={strokeColor} />}
          {rightCap !== 'none' && <circle cx={rightCap === 'seam' ? width : width - capSize} cy={cy} r={capSize} fill={strokeColor} />}
        </>
      )}
      {endCap === 'bar' && capSize > 0 && (
        <>
          {leftCap !== 'none' && <line x1={leftCap === 'seam' ? 0 : x1} y1={cy - capSize / 2} x2={leftCap === 'seam' ? 0 : x1} y2={cy + capSize / 2} stroke={strokeColor} strokeWidth={strokeWidth} />}
          {rightCap !== 'none' && <line x1={rightCap === 'seam' ? width : x2} y1={cy - capSize / 2} x2={rightCap === 'seam' ? width : x2} y2={cy + capSize / 2} stroke={strokeColor} strokeWidth={strokeWidth} />}
        </>
      )}
    </svg>
  )
}
