import { useNavigate } from 'react-router-dom'
import { Heart, Route, Sparkles } from 'lucide-react'
import { Page, SettingsButton } from '../components/layout/layout'
import { AlertCard, ReminderRow } from '../components/domain/domain'
import { Button, Card, ScreenHeader } from '../components/ui/primitives'
import { TODAY_LABEL } from '../data/demo'
import { useStore } from '../state/AppStore'
import { typeLabelInSentence } from '../api'

/** 01 — Today: what is due, across everyone. */
export function Today() {
  const navigate = useNavigate()
  const { reminders, toggleReminderDone, showToast, pendingReview } = useStore()
  const today = reminders.filter((r) => r.onToday).sort((a, b) => a.minutes - b.minutes)
  // The latest scan that hasn't been saved yet: Elena's thyroid handout at first, then whatever was scanned last.
  const pendingCount = pendingReview?.details.filter((d) => d.critical).length ?? 0

  return (
    <Page gap={16}>
      <ScreenHeader
        eyebrow={TODAY_LABEL}
        title="Good morning, Ana"
        right={<SettingsButton />}
      />

      <h2 className="t-h3">Needs attention</h2>
      <AlertCard
        tint="red"
        icon={Heart}
        iconColor="var(--red)"
        title="Elena’s blood pressure is low: 88/54"
        subtitle="Apple Watch · 9:12 AM · below her 90/60 line"
        onClick={() => showToast({ text: 'Wearable alerts are next on our roadmap' })}
        actions={
          <>
            <Button size="sm" onClick={() => showToast({ text: 'Calling is available on your iPhone' })}>
              Call Elena
            </Button>
            <Button size="sm" variant="outline" onClick={() => showToast({ text: 'Luca knows you’re checking' })}>
              I’m checking
            </Button>
          </>
        }
      />
      {pendingReview && (
        <AlertCard
          tint="mint"
          icon={Sparkles}
          iconColor="var(--green)"
          title={`${pendingCount} new ${pendingCount === 1 ? 'detail' : 'details'} to review`}
          subtitle={`${pendingReview.title} · from Elena’s ${typeLabelInSentence(pendingReview.typeLabel)}`}
          onClick={() => navigate('/scan/review?pending=handout')}
        />
      )}
      <AlertCard tint="amber" icon={Route} iconColor="var(--amber)" title="Cardiology referral: no decision in 9 days" subtitle="For Elena · Your next step is ready" onClick={() => navigate('/navigate/cases/cardiology')} />

      <div className="row-8" style={{ justifyContent: 'space-between' }}>
        <h2 className="t-h3">Today</h2>
        <button type="button" style={{ fontSize: 14, fontWeight: 500, color: 'var(--green)' }} onClick={() => navigate('/circle?tab=reminders')}>
          See all
        </button>
      </div>
      <Card pad={false}>
        {today.map((r) => (
          <ReminderRow key={r.id} reminder={r} onToggle={() => toggleReminderDone(r.id)} />
        ))}
      </Card>
    </Page>
  )
}
