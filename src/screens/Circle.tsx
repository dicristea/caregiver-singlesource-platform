import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, Plus } from 'lucide-react'
import { Page, SettingsButton } from '../components/layout/layout'
import { PersonCard, PersonTag } from '../components/domain/domain'
import { NewReminderButton, RemindableRow, RemindNowCard, ReminderGroup } from '../components/domain/RemindNow'
import { featuredReminder, useRemindNow } from '../state/useRemindNow'
import { Button, Card, IconTile, ListRow, ScreenHeader, SegmentedControl } from '../components/ui/primitives'
import { circleOrder, people } from '../data/demo'
import { useStore } from '../state/AppStore'

type Tab = 'people' | 'reminders' | 'todos'

/** 02 — Your Circle: everyone Ana cares for, all their reminders, and shared to-dos. */
export function Circle() {
  const navigate = useNavigate()
  const { showToast, reminders, setReminderEnabled } = useStore()
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>(() => (['people', 'reminders', 'todos'].includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : 'people'))
  const todos = reminders.filter((r) => r.status !== 'done' && r.onToday)
  const { remindNow, sending } = useRemindNow()
  // Apixaban's 8 PM dose shows on the same row as 8 AM.
  const all = reminders.filter((r) => r.id !== 'r-apix-pm')
  const featured = featuredReminder(all)

  return (
    <Page gap={16}>
      <ScreenHeader title="Your Circle" subtitle="You and 2 people you care for · Luca helps" right={<SettingsButton />} />
      <SegmentedControl
        large
        value={tab}
        onChange={setTab}
        options={[
          { value: 'people', label: 'People' },
          { value: 'reminders', label: 'Reminders' },
          { value: 'todos', label: 'Shared to-dos' },
        ]}
      />
      {tab === 'people' ? (
        <>
          <Card radius={16} pad={false} onClick={() => setTab('todos')}>
            <ListRow leading={<IconTile icon={Check} tone="red" size={36} radius={10} iconSize={18} />} title="6 shared to-dos · 1 overdue" subtitle="Luca has the 8 PM dose tonight" chevron padding="12px 14px" />
          </Card>
          {circleOrder.map((id) => (
            <PersonCard key={id} person={people[id]} onOpen={() => navigate(`/people/${id}`)} onToast={(text) => showToast({ text })} />
          ))}
          <Button variant="outline" size="lg" icon={Plus} full style={{ fontSize: 14, borderStyle: 'dashed', borderColor: 'var(--line-strong)', background: 'transparent' }} onClick={() => showToast({ text: 'Inviting people is coming next' })}>
            Add someone you care for
          </Button>
        </>
      ) : tab === 'reminders' ? (
        <>
          <div className="row-8" style={{ justifyContent: 'space-between' }}>
            <h2 className="t-h3">{all.length} reminders</h2>
            <NewReminderButton onToast={(text) => showToast({ text })} />
          </div>
          {featured && <RemindNowCard reminder={featured} sending={!!sending} onRemind={(r, d) => void remindNow(r, d)} />}
          {/* Everyone in the circle, you last. Tap a name to open their list. */}
          {circleOrder.map((id) => {
            const list = all.filter((r) => r.personId === id)
            return (
              <ReminderGroup key={id} title={id === 'ana' ? 'Myself' : people[id].firstName} count={list.length}>
                {list.length ? (
                  list.map((r) => <RemindableRow key={r.id} reminder={r} sending={!!sending} onRemind={(x) => void remindNow(x)} onToggle={(v) => setReminderEnabled(r.id, v)} />)
                ) : (
                  <ListRow title="No reminders yet" subtitle="Scan a document and CareCircle drafts them" />
                )}
              </ReminderGroup>
            )
          })}
        </>
      ) : (
        <Card pad={false}>
          {todos.map((r) => (
            <ListRow key={r.id} title={r.title} subtitle={`${r.time} · ${r.note}`} leading={<PersonTag id={r.personId} />} alignTop />
          ))}
        </Card>
      )}
    </Page>
  )
}
