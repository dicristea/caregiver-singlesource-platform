/**
 * "Remind now": send a reminder to this phone as a real notification.
 * Used on Circle → Reminders (everyone) and Elena → Reminders. Logic: src/state/useRemindNow.ts.
 */
import { useState, type ReactNode } from 'react'
import { BellRing, ChevronDown, Plus, Route } from 'lucide-react'
import type { Reminder } from '../../data/types'
import { Button, Card, Chip, Toggle } from '../ui/primitives'
import { PersonTag } from './domain'

/** "Send reminder now" card with Remind now / In 5 s. */
export function RemindNowCard({ reminder, sending, onRemind }: { reminder: Reminder; sending: boolean; onRemind: (r: Reminder, delaySeconds?: number) => void }) {
  return (
    <Card shadow gap={10}>
      <span className="t-section">Send reminder now</span>
      <span className="stack-2">
        <PersonTag id={reminder.personId} />
        <span className="list-row__title">
          {reminder.time} · {reminder.title}
        </span>
        <span className="list-row__sub">{reminder.note}</span>
      </span>
      <div className="btn-row">
        <Button icon={BellRing} onClick={() => onRemind(reminder)} disabled={sending}>
          Remind now
        </Button>
        <Button variant="outline" onClick={() => onRemind(reminder, 5)} disabled={sending}>
          In 5 s
        </Button>
      </div>
    </Card>
  )
}

/** One reminder: time, title, note, a bell to send it now, and the on/off toggle. */
export function RemindableRow({ reminder: r, showPerson, sending, onRemind, onToggle }: { reminder: Reminder; showPerson?: boolean; sending: boolean; onRemind: (r: Reminder) => void; onToggle: (enabled: boolean) => void }) {
  const apixaban = r.id.startsWith('r-apix')
  return (
    <div className="list-row">
      <span style={{ width: 82, fontSize: 13, fontWeight: 600, color: 'var(--muted)', flexShrink: 0 }}>{apixaban ? '8 AM · 8 PM' : r.time}</span>
      <span className="list-row__body">
        {showPerson && <PersonTag id={r.personId} />}
        <span className="list-row__title">{r.title}</span>
        <span className="list-row__sub">{apixaban ? 'With meals' : r.note}</span>
        {r.caseChip && (
          <span style={{ marginTop: 2 }}>
            <Chip tone="red" size="xs" icon={Route}>
              {r.caseChip}
            </Chip>
          </span>
        )}
      </span>
      <button type="button" className="remind-now" aria-label={`Remind now: ${r.title}`} disabled={sending} onClick={() => onRemind(r)}>
        <BellRing size={16} strokeWidth={2} />
      </button>
      <Toggle label={`${r.title} reminder`} checked={r.enabled} onChange={onToggle} />
    </div>
  )
}

/** "+ New reminder" (not built yet: points people to scanning, which drafts reminders). */
export function NewReminderButton({ onToast }: { onToast: (text: string) => void }) {
  return (
    <Button size="sm" icon={Plus} onClick={() => onToast('Scan a document and CareCircle drafts the reminders')}>
      New reminder
    </Button>
  )
}

/** A collapsible list of one person's reminders (Circle → Reminders). */
export function ReminderGroup({ title, count, defaultOpen = false, children }: { title: string; count: number; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="stack-8">
      <button type="button" className="reminder-group" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="reminder-group__name">{title}</span>
        <span className="reminder-group__count">{count}</span>
        <ChevronDown size={20} strokeWidth={2} className="reminder-group__chevron" style={{ transform: open ? 'rotate(180deg)' : undefined }} />
      </button>
      {open && <Card pad={false}>{children}</Card>}
    </section>
  )
}
