import { createElement, useEffect, useRef } from 'react'

import { harnessIcon, workspaceIconColors } from '@/client/components/shared/workspace-icon'
import { useWorkspaceLayoutCtx } from '@/client/features/workspace/workspace-layout-context'
import { resolveIdentityIcon } from '@/client/lib/identity-icon-registry'

export function WorkspaceTabMetadata() {
  const { name, workspaceId, layout, harness } = useWorkspaceLayoutCtx()
  const { icon, theme } = layout
  const svg = useRef<SVGSVGElement>(null)
  const Glyph = icon?.type === 'glyph' ? resolveIdentityIcon(icon.value) : null
  const colors = workspaceIconColors(icon, theme)
  const image = icon?.type === 'upload' ? icon.value : harnessIcon[harness ?? 'claude-code']

  useEffect(() => {
    const originalTitle = document.title
    document.title = name || workspaceId
    return () => {
      document.title = originalTitle
    }
  }, [name, workspaceId])

  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!link) return
    const original = link.href
    link.href = svg.current
      ? `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg.current))}`
      : image
    return () => {
      link.href = original
    }
  }, [image, icon, theme])

  if (!Glyph && icon?.type !== 'emoji') return null
  const size = colors ? 17 : 23
  const inset = (24 - size) / 2
  return (
    <div hidden>
      <svg ref={svg} width="48" height="48" viewBox="0 0 24 24">
        {colors && <rect width="24" height="24" rx="5" fill={colors.primary} />}
        {Glyph &&
          createElement(Glyph, {
            x: inset,
            y: inset,
            size,
            stroke: 1.75,
            color: colors?.primaryForeground
          })}
        {icon?.type === 'emoji' && (
          <text
            x="12"
            y="12.5"
            dominantBaseline="central"
            textAnchor="middle"
            fontSize={colors ? 15 : 20}
            fontFamily="Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif"
          >
            {icon.value}
          </text>
        )}
      </svg>
    </div>
  )
}
