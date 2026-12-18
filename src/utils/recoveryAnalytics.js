// Seven-day recovery and completed-training insights for ShuttleTrack.
// These are descriptive wellness indicators, not medical assessments.
const insightClamp = value => Math.max(0, Math.min(100, Number(value) || 0))
const insightDate = value => String(value || '').slice(0, 10)
const insightLocalDate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const insightNumber = (entry, camelKey, dbKey) => {
  const value = entry?.[camelKey] ?? entry?.[dbKey]
  return value === '' || value === null || value === undefined ? null : Number(value)
}

export function calculateRecoveryCheckInScore(record) {
  if (!record) return null
  const sleep = insightNumber(record, 'sleep', 'sleep_hours')
  const tiredness = insightNumber(record, 'tiredness', 'fatigue_level')
  const muscleAche = insightNumber(record, 'muscleAche', 'soreness_level')
  if (![sleep, tiredness, muscleAche].every(Number.isFinite)) return null
  return Math.round(
    insightClamp(Math.min(8, sleep) / 8 * 100) * 0.30 +
    insightClamp((10 - tiredness) / 10 * 100) * 0.50 +
    insightClamp((10 - muscleAche) / 10 * 100) * 0.20
  )
}

export function calculateRecoveryInsights({
  recoveryLogs = [],
  sessions = [],
  scheduleList = [],
  activeInjuries = 0,
  referenceDate = new Date(),
} = {}) {
  const now = new Date(referenceDate)
  const today = insightLocalDate(now)
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + index)
    return { date: insightLocalDate(day), label: day.toLocaleDateString('en-MY', { weekday: 'short' }), score: null, sleep: null, tiredness: null, soreness: null, minutes: 0 }
  })
  const dayMap = new Map(days.map(day => [day.date, day]))
  const orderedCheckIns = [...recoveryLogs].sort((a, b) =>
    String(b.createdAt || b.created_at || b.updated_at || '').localeCompare(String(a.createdAt || a.created_at || a.updated_at || ''))
  )
  for (const item of orderedCheckIns) {
    const date = insightDate(item.date || item.log_date)
    const day = dayMap.get(date)
    if (!day || day.score !== null) continue
    const score = calculateRecoveryCheckInScore(item)
    if (score === null) continue
    day.score = score
    day.sleep = insightNumber(item, 'sleep', 'sleep_hours')
    day.tiredness = insightNumber(item, 'tiredness', 'fatigue_level')
    day.soreness = insightNumber(item, 'muscleAche', 'soreness_level')
  }

  const minutesFromDuration = value => {
    const raw = String(value || '').toLowerCase().trim()
    if (!raw) return 0
    const hours = Number(raw.match(/(\d+(?:\.\d+)?)\s*h/)?.[1] || 0)
    const minutes = Number(raw.match(/(\d+(?:\.\d+)?)\s*(?:min|m)\b/)?.[1] || 0)
    if (hours || minutes) return Math.round(hours * 60 + minutes)
    const simple = Number(raw)
    return Number.isFinite(simple) && simple > 0 ? simple : 0
  }
  const minutesBetween = (start, end) => {
    if (!start || !end) return 0
    const a = String(start).slice(0, 5).split(':').map(Number)
    const b = String(end).slice(0, 5).split(':').map(Number)
    if (a.length !== 2 || b.length !== 2 || [...a, ...b].some(n => !Number.isFinite(n))) return 0
    const diff = (b[0] * 60 + b[1] - a[0] * 60 - a[1] + 1440) % 1440
    return diff
  }
  const trainingRecords = new Map()
  const addTraining = (item, source) => {
    const date = insightDate(item.date || item.training_date || item.event_date)
    if (!dayMap.has(date)) return
    const meta = (() => {
      const raw = String(item.notes || '')
      if (!raw.startsWith('__SHUTTLETRACK_TRAINING__:')) return {}
      try { return JSON.parse(raw.slice('__SHUTTLETRACK_TRAINING__:'.length)) || {} } catch { return {} }
    })()
    const coachId = item.coachSessionId || item.coach_session_id
    const key = coachId ? `coach-${coachId}` : `${source}-${item.id || `${date}-${item.startTime || item.time || ''}`}`
    const duration = minutesFromDuration(item.duration) ||
      minutesBetween(item.startTime || item.start_time || item.time || item.event_time,
        item.endTime || item.end_time || meta.endTime)
    const old = trainingRecords.get(key)
    if (!old || duration > old.minutes) trainingRecords.set(key, { date, minutes: duration })
  }
  // Caller supplies verified completed sessions; coach attendance remains authoritative.
  sessions.forEach(item => addTraining(item, 'training'))
  scheduleList.forEach(item => {
    const rawStatus = String(item.scheduleStatus || item.attendanceStatus || item.attendance_status || item.status || '').toLowerCase()
    let metadataStatus = ''
    if (String(item.notes || '').startsWith('__SHUTTLETRACK_TRAINING__:')) {
      try { metadataStatus = String(JSON.parse(item.notes.slice('__SHUTTLETRACK_TRAINING__:'.length))?.status || '').toLowerCase() } catch { /* older notes */ }
    }
    const isCoach = Boolean(item.coachSessionId || item.coach_session_id || item.isCoachCreated || item.is_coach_created)
    const isCompleted = isCoach
      ? String(item.attendanceStatus || item.attendance_status || '').toLowerCase() === 'completed'
      : rawStatus === 'completed' || metadataStatus === 'completed'
    const type = String(item.type || item.schedule_type || '').toLowerCase()
    if (isCompleted && type !== 'rest day' && (type === 'training' || isCoach)) addTraining(item, 'schedule')
  })
  trainingRecords.forEach(record => {
    const day = dayMap.get(record.date)
    if (day) day.minutes += record.minutes
  })

  const recorded = days.filter(day => day.score !== null)
  const latest = recorded[recorded.length - 1] || null
  const mostRecent = [...recoveryLogs]
    .filter(item => insightDate(item.date || item.log_date) <= today)
    .sort((a, b) => insightDate(b.date || b.log_date).localeCompare(insightDate(a.date || a.log_date)))[0]
  const latestDate = insightDate(mostRecent?.date || mostRecent?.log_date)
  const isToday = latestDate === today
  const latestScore = calculateRecoveryCheckInScore(mostRecent)
  const weeklyMinutes = days.reduce((sum, day) => sum + day.minutes, 0)
  const trainedDays = days.filter(day => day.minutes > 0).length
  const averageScore = recorded.length
    ? Math.round(recorded.reduce((sum, day) => sum + day.score, 0) / recorded.length)
    : null
  const previous = recorded.length > 1 ? recorded[recorded.length - 2] : null
  const scoreChange = latest && previous ? latest.score - previous.score : null
  const highFatigue = latest && latest.tiredness >= 7
  const lowSleep = latest && latest.sleep < 6
  const heavyRecentTraining = days.slice(-3).reduce((sum, day) => sum + day.minutes, 0) >= 240
  const cautions = []
  if (activeInjuries > 0) cautions.push('An active injury is recorded; avoid activities that aggravate symptoms and seek appropriate professional advice.')
  if (highFatigue) cautions.push('Tiredness is high on your most recent check-in.')
  if (lowSleep) cautions.push('Your most recent recorded sleep was below 6 hours.')
  if (heavyRecentTraining && latest && latest.score < 75) cautions.push('You recorded at least 4 hours of training in the last 3 days alongside a moderate or low recovery score.')
  const readiness = !isToday || latestScore === null
    ? 'Check in today'
    : activeInjuries > 0 || latestScore < 55 || highFatigue
      ? 'Rest / caution'
      : latestScore < 75 || heavyRecentTraining
        ? 'Light'
        : 'Normal'
  const recommendation = !isToday
    ? 'Complete today’s check-in for a current training suggestion. Earlier readings are shown for trends only.'
    : activeInjuries > 0
      ? 'An active injury is recorded. Avoid aggravating the injured area; consult an appropriate professional if needed.'
      : latestScore < 55 || highFatigue
        ? 'Consider rest or gentle mobility today, and avoid high-intensity badminton sessions.'
        : latestScore < 75 || heavyRecentTraining
          ? 'Consider lighter technique, movement or footwork practice rather than intense conditioning.'
          : 'Your self-reported recovery is favourable. Choose training intensity based on how you feel and your coach’s guidance.'
  return {
    days, latestScore, averageScore, scoreChange, weeklyMinutes,
    trainedDays, checkInDays: recorded.length, readiness, recommendation,
    cautions, isToday,
  }
}