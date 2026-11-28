'use client'

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from 'lucide-react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'
import { useEffect } from 'react'
import { showPendingPortalSuccess } from '@/lib/portal-toasts'

const Toaster = ({ ...props }: ToasterProps) => {
  useEffect(showPendingPortalSuccess, [])
  return (
    <Sonner
      theme="light"
      position="bottom-left"
      closeButton
      richColors
      duration={5000}
      expand
      gap={6}
      visibleToasts={6}
      className="toaster"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          '--width': '320px',
          '--normal-bg': '#f7d444',
          '--normal-text': '#302100',
          '--normal-border': '#d0a82d',
          '--info-bg': 'var(--normal-bg)',
          '--info-text': 'var(--normal-text)',
          '--info-border': 'var(--normal-border)',
          '--warning-bg': 'var(--normal-bg)',
          '--warning-text': 'var(--normal-text)',
          '--warning-border': 'var(--normal-border)',
          '--success-bg': '#237a09',
          '--success-text': '#ffffff',
          '--success-border': '#1e6908',
          '--error-bg': '#ad3028',
          '--error-text': '#ffffff',
          '--error-border': '#8c281e',
          '--border-radius': '5px',
        } as React.CSSProperties
      }
      toastOptions={{ style: { padding: '12px 30px 12px 13px' } }}
      {...props}
    />
  )
}

export { Toaster }
