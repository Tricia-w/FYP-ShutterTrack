import { useState } from 'react'

const cardStyle = {
  border: '1px solid var(--line, #E8EEF8)',
  background: 'var(--soft, #F7F9FF)',
  borderRadius: 12,
  padding: '11px 12px',
  minWidth: 0,
}

export default function RecoveryInsightsPanel({ insights }) {
  const [metric, setMetric] = useState('score')
  const [expanded, setExpanded] = useState(false)
  if (!insights) return null

  const {
    days = [], latestScore, averageScore, scoreChange,
    weeklyMinutes = 0, checkInDays = 0, trainedDays = 0,
    readiness, recommendation, cautions = [], isToday,
  } = insights

  const metricChoices = [
    { key: 'score', name: 'Recovery', max: 100, suffix: '/100' },
    { key: 'sleep', name: 'Sleep', max: 10, suffix: 'h' },
    { key: 'tiredness', name: 'Tiredness', max: 10, suffix: '/10' },
    { key: 'soreness', name: 'Soreness', max: 10, suffix: '/10' },
  ]
  const selected = metricChoices.find(item => item.key === metric) || metricChoices[0]
  const labelColor = readiness === 'Normal' ? '#047857' : readiness === 'Light' ? '#B45309' : '#B91C1C'
  const readinessColor = readiness === 'Check in today' ? 'var(--text-muted, #64748B)' : labelColor
  const maxTraining = Math.max(60, ...days.map(day => day.minutes || 0))

  return (
    <section aria-label="Recovery insights" style={{ marginTop: 16, borderTop: '1px solid var(--line, #E8EEF8)', paddingTop: 14 }}>
      <button
        type="button"
        onClick={() => setExpanded(current => !current)}
        aria-expanded={expanded}
        aria-controls="shuttletrack-recovery-insights-content"
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '3px 0 11px',
          border: 'none',
          background: 'transparent',
          color: 'var(--text, #0D1B3E)',
          cursor: 'pointer',
          textAlign: 'left',
          font: 'inherit',
        }}
      >
        <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <span style={{ fontWeight: 700, fontSize: 13 }}>Recovery insights</span>
          <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-muted, #64748B)' }}>
            Last 7 days · estimated wellness
          </span>
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0, fontSize: 11, fontWeight: 700, color: 'var(--text-muted, #64748B)' }}>
          {expanded ? 'Hide details' : 'View details'}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"
            style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 180ms ease' }}
          >
            <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>

      {expanded && (
        <div id="shuttletrack-recovery-insights-content">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        <div style={cardStyle}>
          <div style={{ fontSize: 11, color: 'var(--text-muted, #64748B)', marginBottom: 5 }}>Today's readiness</div>
          <div style={{ fontSize: 15, fontWeight: 800, color: readinessColor }}>{readiness}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted, #64748B)', marginTop: 4 }}>{isToday ? `Recovery ${latestScore}/100` : 'Today’s check-in needed'}</div>
        </div>
        <div style={cardStyle}>
          <div style={{ fontSize: 11, color: 'var(--text-muted, #64748B)', marginBottom: 5 }}>7-day average recovery</div>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #0D1B3E)' }}>{averageScore === null ? 'No data' : `${averageScore}/100`}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted, #64748B)', marginTop: 4 }}>{checkInDays}/7 days recorded{scoreChange !== null ? ` · Last change ${scoreChange > 0 ? '+' : ''}${scoreChange}` : ''}</div>
        </div>
      </div>

      <div style={{ ...cardStyle, marginTop: 9 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #0D1B3E)', marginBottom: 8 }}>7-day wellness trend</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 12 }} role="group" aria-label="Recovery trend measurement">
          {metricChoices.map(item => (
            <button
              key={item.key}
              type="button"
              aria-pressed={metric === item.key}
              onClick={() => setMetric(item.key)}
              style={{
                borderRadius: 7,
                border: `1px solid ${metric === item.key ? '#2563EB' : 'var(--line, #E8EEF8)'}`,
                background: metric === item.key ? 'color-mix(in srgb, #2563EB 12%, var(--card, #FFFFFF))' : 'var(--card, #FFFFFF)',
                color: metric === item.key ? '#2563EB' : 'var(--text, #0D1B3E)',
                padding: '5px 7px', cursor: 'pointer', fontSize: 10, fontWeight: 700,
              }}
            >{item.name}</button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5, alignItems: 'end' }}>
          {days.map(day => {
            const value = day[metric]
            const valid = value !== null && Number.isFinite(Number(value))
            const percentage = valid ? Math.max(3, Math.min(100, Number(value) / selected.max * 100)) : 0
            return (
              <div key={day.date} title={`${day.date}: ${valid ? `${value}${selected.suffix}` : 'No check-in'}`} style={{ minWidth: 0, textAlign: 'center' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted, #64748B)', whiteSpace: 'nowrap' }}>{valid ? value : '–'}</div>
                <div style={{ height: 65, background: 'var(--line, #E8EEF8)', borderRadius: 5, display: 'flex', alignItems: 'end', overflow: 'hidden', marginTop: 4 }}>
                  {valid && <div style={{ background: '#06B6D4', opacity: 0.85, height: `${percentage}%`, width: '100%', borderRadius: 5 }} />}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted, #64748B)', marginTop: 5 }}>{day.label}</div>
              </div>
            )
          })}
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-muted, #64748B)', marginTop: 7 }}>– means no check-in that day, not a score of zero.</div>
      </div>

      <div style={{ ...cardStyle, marginTop: 9 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #0D1B3E)' }}>Completed training vs recovery</div>
        <div style={{ fontSize: 11, color: 'var(--text-muted, #64748B)', marginTop: 4, marginBottom: 11 }}>
          {(weeklyMinutes / 60).toFixed(1)} hours across {trainedDays} training {trainedDays === 1 ? 'day' : 'days'} in the last 7 days
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5, alignItems: 'end' }}>
          {days.map(day => (
            <div key={day.date} title={`${day.date}: ${day.minutes} training minutes; Recovery ${day.score ?? 'not recorded'}`} style={{ textAlign: 'center', minWidth: 0 }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted, #64748B)' }}>{day.minutes ? `${day.minutes}m` : '–'}</div>
              <div style={{ height: 54, background: 'var(--line, #E8EEF8)', display: 'flex', alignItems: 'end', overflow: 'hidden', borderRadius: 5, marginTop: 4 }}>
                <div style={{ width: '100%', height: `${day.minutes ? Math.max(5, day.minutes / maxTraining * 100) : 0}%`, background: '#8B5CF6', borderRadius: 5 }} />
              </div>
              <div style={{ fontSize: 10, marginTop: 5, color: day.score === null ? 'var(--text-muted, #64748B)' : day.score < 55 ? '#DC2626' : day.score < 75 ? '#B45309' : '#047857' }}>
                {day.score === null ? '—' : `${day.score}`}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted, #64748B)' }}>{day.label}</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-muted, #64748B)', marginTop: 7 }}>Purple bars = completed training minutes · Numbers below bars = recovery score when recorded. Training time is not an intensity measure.</div>
      </div>

      <div style={{ ...cardStyle, marginTop: 9 }}>
        <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 5, color: 'var(--text, #0D1B3E)' }}>Suggested approach</div>
        <div style={{ fontSize: 12, lineHeight: 1.55, color: 'var(--text, #0D1B3E)' }}>{recommendation}</div>
        {cautions.length > 0 && (
          <ul style={{ margin: '8px 0 0', paddingLeft: 17, fontSize: 11, lineHeight: 1.55, color: 'var(--text-muted, #64748B)' }}>
            {cautions.map(text => <li key={text}>{text}</li>)}
          </ul>
        )}
        <div style={{ fontSize: 10, lineHeight: 1.4, color: 'var(--text-muted, #64748B)', marginTop: 9 }}>ShuttleTrack readiness rules are estimates, not a medical or injury-risk diagnosis.</div>
      </div>
        </div>
      )}
    </section>
  )
}