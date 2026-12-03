/**
 * "Remind now": send a reminder to this phone as a real notification.
 * Used on Circle → Reminders (everyone) and Elena → Reminders. Logic: src/state/useRemindNow.ts.
 */
import { BellRing, Route } from 'lucide-react'
import type { Reminder } from '../../data/types'
import { Button, Card, Chip, Toggle } from '../ui/primitives'
import { PersonTag } from './domain'

/** "Try it on this phone" card with Remind now / In 10 s. */
export function RemindNowCard({ reminder, sending, onRemind }: { reminder: Reminder; sending: boolean; onRemind: (r: Reminder, delaySeconds?: number) => void }) {
  return (
    <Card shadow gap={10}>
      <span className="t-section">Try it on this phone</span>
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
        <Button variant="outline" onClick={() => onRemind(reminder, 10)} disabled={sending}>
          In 10 s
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
