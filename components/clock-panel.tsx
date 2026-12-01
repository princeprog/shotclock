import type { ReactNode } from 'react'
import styles from './clock-panel.module.css'

export function ClockPanel({ label, reading, status, settings, children, footer, compact = false, tone = 'normal' }: {
  label: string; reading: ReactNode; status: ReactNode; settings?: ReactNode; children?: ReactNode;
  footer?: ReactNode; compact?: boolean; tone?: 'normal' | 'warning' | 'danger'
}) {
  return <section aria-label={`${label} controls`} className={`${styles.panel} ${compact ? styles.compact : ''}`}>
    <div className={styles.header}>
      <h2 className="text-sm font-semibold">{label}</h2>
      {settings}
    </div>
    <div className={styles.display}>
      <strong aria-live="off" className={`${styles.reading} ${tone === 'danger' ? 'text-destructive' : tone === 'warning' ? 'text-amber-700 dark:text-amber-400' : ''}`}>{reading}</strong>
      <p role="status" className="min-h-5 text-sm text-muted-foreground">{status}</p>
    </div>
    {children && <div className={styles.actions}>{children}</div>}
    {footer && <div className={styles.footer}>{footer}</div>}
  </section>
}
