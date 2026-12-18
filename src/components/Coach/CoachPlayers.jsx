import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { QRCodeCanvas } from 'qrcode.react'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../context/AuthContext'
import styles from '../Layout/Pages.module.css'
import Loader from '../Loader/Loader'
import useLoadingDelay from '../Loader/LoadingDelay'
import { Avatar, CoachPageHeader } from './CoachShared'
import CoachNotificationBell from '../Notifications/CoachNotificationBell'

const DEFAULT_SKILL = 0

// Coach QR codes should always open the public ShuttleTrack deployment,
// so they work from another phone, Wi-Fi network, or mobile data.
const PUBLIC_APP_ORIGIN = 'https://fyp-shutter-track.vercel.app'

const REPORT_REASON_OPTIONS = [
  'Harassment or bullying',
  'Fake or misleading profile',
  'Inappropriate content',
  'Spam or scam',
  'Unsafe behaviour',
  'Impersonation',
  'Other',
]

function getLocalISODate(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function getPlayerId(row) {
  return row?.user_id || row?.player_id || row?.id || null
}

function normalizeMatchResult(value) {
  return String(value || '').trim().toLowerCase()
}

function getNumericValue(value) {
  if (value === null || value === undefined || value === '') return null
  const direct = Number(value)
  if (Number.isFinite(direct)) return direct
  const match = String(value).match(/\d+(?:\.\d+)?/)
  if (!match) return null
  const parsed = Number(match[0])
  return Number.isFinite(parsed) ? parsed : null
}

function getProfileAge(profile) {
  const saved = getNumericValue(profile?.age)
  if (saved !== null && saved >= 0) return saved

  const birthValue =
    profile?.date_of_birth || profile?.dateOfBirth || profile?.dob || null

  if (!birthValue) return null
  const birth = new Date(birthValue)
  if (Number.isNaN(birth.getTime())) return null

  const today = new Date()
  let age = today.getFullYear() - birth.getFullYear()
  const diff = today.getMonth() - birth.getMonth()

  if (
    diff < 0 ||
    (diff === 0 && today.getDate() < birth.getDate())
  ) {
    age -= 1
  }

  return age >= 0 ? age : null
}

function getProfileExperienceYears(profile) {
  const directFields = [
    profile?.experience_years,
    profile?.years_experience,
    profile?.playing_experience_years,
    profile?.playing_experience,
    profile?.experience,
  ]

  for (const value of directFields) {
    const parsed = getNumericValue(value)
    if (parsed !== null && parsed >= 0) return Math.round(parsed)
  }

  const playingSince =
    profile?.playing_since ||
    profile?.since ||
    profile?.started_playing_year ||
    profile?.start_year ||
    null

  if (playingSince) {
    const text = String(playingSince).trim()
    if (/^\d{4}$/.test(text)) {
      const startYear = Number(text)
      const currentYear = new Date().getFullYear()
      if (startYear >= 1900 && startYear <= currentYear) {
        return currentYear - startYear
      }
    }

    const startDate = new Date(playingSince)
    if (!Number.isNaN(startDate.getTime())) {
      const currentYear = new Date().getFullYear()
      const startYear = startDate.getFullYear()
      if (startYear >= 1900 && startYear <= currentYear) {
        return currentYear - startYear
      }
    }
  }

  const age = getProfileAge(profile)
  const startAge = getNumericValue(
    profile?.started_playing_age ??
      profile?.starting_age ??
      profile?.start_age
  )

  if (
    age !== null &&
    startAge !== null &&
    startAge >= 0 &&
    startAge <= age
  ) {
    return Math.max(0, Math.round(age - startAge))
  }

  return null
}

function buildPlayerMatchStats(matches = []) {
  const sorted = [...matches].sort((a, b) => {
    const ad = new Date(a.match_date || a.created_at || 0).getTime()
    const bd = new Date(b.match_date || b.created_at || 0).getTime()
    return bd - ad
  })

  const wins = sorted.filter(
    match => normalizeMatchResult(match.result) === 'win'
  ).length

  const totalMatches = sorted.length
  const winRate = totalMatches
    ? Math.round((wins / totalMatches) * 100)
    : 0

  let streakCount = 0
  let streakType = ''

  for (const match of sorted) {
    const result = normalizeMatchResult(match.result)
    if (result !== 'win' && result !== 'loss') continue

    const currentType = result === 'win' ? 'W' : 'L'

    if (!streakType) {
      streakType = currentType
      streakCount = 1
      continue
    }

    if (currentType === streakType) streakCount += 1
    else break
  }

  return {
    matches: totalMatches,
    winRate,
    streak: streakType ? `${streakType}${streakCount}` : 'W0',
  }
}


function formatPlayerMatchDate(value) {
  if (!value) return '—'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return date.toLocaleDateString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function getPlayerMatchOpponent(match = {}) {
  const matchType = String(match.match_type || '').toLowerCase()

  if (matchType === 'singles') {
    return String(match.opponent_name || '').trim() || 'Unknown opponent'
  }

  const opponents = [
    match.opponent_name,
    match.opponent_name2,
  ]
    .map(value => String(value || '').trim())
    .filter(Boolean)
    .join(' & ')

  return opponents || 'Unknown opponent'
}

function getPlayerMatchScore(match = {}) {
  return [
    match.score1,
    match.score2,
    match.score3,
  ]
    .map(value => String(value || '').trim())
    .filter(Boolean)
    .join(', ')
}

function getPlayerMatchResultStyle(result) {
  const normalized = normalizeMatchResult(result)

  if (normalized === 'win') {
    return {
      label: 'WIN',
      color: '#16A34A',
      background: '#F0FDF4',
      border: '#BBF7D0',
    }
  }

  if (normalized === 'loss') {
    return {
      label: 'LOSS',
      color: '#DC2626',
      background: '#FEF2F2',
      border: '#FECACA',
    }
  }

  return {
    label: String(result || '—').toUpperCase(),
    color: '#6B7280',
    background: '#F3F4F6',
    border: '#E5E7EB',
  }
}

function getRelationshipStatus(row) {
  const raw = String(
    row?.status ||
      row?.relationship_status ||
      row?.request_status ||
      ''
  )
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/-/g, '_')

  if (
    [
      'pending',
      'requested',
      'request_pending',
      'pending_request',
      'request_sent',
      'sent',
      'awaiting_response',
    ].includes(raw)
  ) return 'pending'

  if (['accepted', 'active', 'approved'].includes(raw)) return 'accepted'
  if (['declined', 'rejected'].includes(raw)) return 'declined'
  if (['removed', 'cancelled', 'canceled'].includes(raw)) return 'removed'
  return raw
}

function getRequestedBy(row) {
  return String(
    row?.requested_by ||
      row?.requester_role ||
      row?.created_by_role ||
      ''
  ).toLowerCase()
}

function normalizePlayer(
  profile,
  skillRow,
  relationship,
  source = 'registered',
  matchStats = null,
  latestMatches = [],
  verificationPlayerCount = 0,
  activeVerificationToken = '',
  verifiedByCurrentCoach = false,
  setupRow = null,
  linkedClub = null
) {
  const playerId = getPlayerId(profile)
  const status = getRelationshipStatus(relationship)
  const requestedBy = getRequestedBy(relationship)

  return {
    id: playerId,
    profileId: profile?.id || null,
    source,
    isRegistered: source === 'registered' && Boolean(profile?.user_id),
    name:
      profile?.display_name ||
      profile?.full_name ||
      profile?.name ||
      profile?.username ||
      'Unnamed player',
    club:
      linkedClub?.short_name ||
      linkedClub?.name ||
      profile?.club ||
      profile?.external_club ||
      'No club',
    state: profile?.state || profile?.location || '',
    location: profile?.location || profile?.state || '',
    category:
      setupRow?.preferred_event ||
      profile?.player_category ||
      profile?.category ||
      profile?.playing_category ||
      'Not specified',
    level:
      profile?.level ||
      profile?.playing_level ||
      profile?.skill_level ||
      setupRow?.playing_level ||
      'Not specified',
    style:
      setupRow?.play_style ||
      profile?.playing_style ||
      profile?.play_style ||
      profile?.style ||
      'All-round',
    setupStrength:
      setupRow?.biggest_strength ||
      profile?.biggest_strength ||
      profile?.strength ||
      'Not specified',
    setupWeakness:
      setupRow?.current_weakness ||
      setupRow?.biggest_weakness ||
      profile?.current_weakness ||
      profile?.weakness ||
      'Not specified',
    setupPlayerType:
      setupRow?.pressure_reaction ||
      setupRow?.player_type ||
      profile?.pressure_reaction ||
      profile?.player_type ||
      'Not specified',
    enduranceLevel:
      setupRow?.endurance_level ||
      profile?.endurance_level ||
      null,
    gender: profile?.gender || null,
    showGender: profile?.show_gender === true,
    dominantHand:
      profile?.dominant_hand ||
      profile?.hand ||
      profile?.playing_hand ||
      'Not specified',
    age: profile?.age ?? null,
    height: profile?.height_cm ?? profile?.height ?? null,
    weight: profile?.weight_kg ?? profile?.weight ?? null,
    bio: profile?.bio || profile?.about || '',
    phone: profile?.phone || '',
    avatarUrl:
      profile?.profile_photo_url ||
      profile?.avatar_url ||
      profile?.profile_picture ||
      profile?.photo_url ||
      null,
    matches: Number(
      matchStats?.matches ??
        profile?.matches ??
        profile?.total_matches ??
        profile?.match_count ??
        0
    ),
    winRate: Number(
      matchStats?.winRate ??
        profile?.win_rate ??
        profile?.winRate ??
        0
    ),
    streak:
      matchStats?.streak ||
      profile?.streak ||
      profile?.current_streak ||
      'W0',
    latestMatches: Array.isArray(latestMatches)
      ? latestMatches.slice(0, 3)
      : [],
    experienceYears: getProfileExperienceYears(profile),
    smash: Number(skillRow?.smash ?? DEFAULT_SKILL),
    defense: Number(skillRow?.defense ?? DEFAULT_SKILL),
    footwork: Number(skillRow?.footwork ?? DEFAULT_SKILL),
    dropShot: Number(
      skillRow?.drop_shot ??
        skillRow?.dropshot ??
        skillRow?.dropShot ??
        DEFAULT_SKILL
    ),
    netPlay: Number(
      skillRow?.net_play ??
        skillRow?.net ??
        skillRow?.netplay ??
        DEFAULT_SKILL
    ),
    serve: Number(skillRow?.serve ?? DEFAULT_SKILL),
    verificationPlayerCount: Number(verificationPlayerCount || 0),
    activeVerificationToken: String(activeVerificationToken || ''),
    verifiedByCurrentCoach: Boolean(verifiedByCurrentCoach),
    relationshipId: relationship?.id || null,
    relationshipStatus: status,
    relationshipMessage: relationship?.message || '',
    relationshipCreatedAt: relationship?.created_at || null,
    relationshipRespondedAt: relationship?.responded_at || null,
    requestedBy,
    assigned: status === 'accepted',
    pending: status === 'pending',
  }
}

function ProfileAvatar({ player, size = 56 }) {
  if (player?.avatarUrl) {
    return (
      <img
        src={player.avatarUrl}
        alt={`${player.name} profile`}
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          objectFit: 'cover',
          flexShrink: 0,
          border: '2px solid var(--line, #EEF1F8)',
        }}
      />
    )
  }

  return <Avatar name={player?.name} size={size} />
}

function ProfileSkillBar({ label, value, dim = false }) {
  const safeValue = Math.max(0, Math.min(100, Number(value) || 0))

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '76px minmax(0, 1fr) 28px',
        alignItems: 'center',
        gap: 10,
        marginBottom: 9,
      }}
    >
      <div style={{ fontSize: 11, color: '#8892A4', textAlign: 'right' }}>
        {label}
      </div>
      <div
        style={{
          height: 7,
          borderRadius: 999,
          background: 'var(--line, #E8EDF6)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${safeValue}%`,
            height: '100%',
            borderRadius: 999,
            background: dim ? '#9CB9F2' : '#2F6BFF',
          }}
        />
      </div>
      <div
        style={{
          fontSize: 11,
          fontWeight: 700,
          color: '#0D1B3E',
          textAlign: 'right',
        }}
      >
        {safeValue}
      </div>
    </div>
  )
}

function ProfileInfoItem({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 10, color: '#8892A4', marginBottom: 3 }}>
        {label}
      </div>
      <div style={{ fontSize: 13, fontWeight: 700, color: '#0D1B3E' }}>
        {value || 'Not specified'}
      </div>
    </div>
  )
}

function formatRelationshipDate(value) {
  if (!value) return 'No date'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'No date'

  return date.toLocaleString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function RequestHistoryBadge({ status }) {
  const settings = {
    accepted: {
      label: 'Accepted',
      background: '#ECFDF5',
      color: '#047857',
      border: '#A7F3D0',
    },
    declined: {
      label: 'Declined',
      background: '#FEF2F2',
      color: '#B91C1C',
      border: '#FECACA',
    },
    removed: {
      label: 'Cancelled / Removed',
      background: '#F3F4F6',
      color: '#4B5563',
      border: '#E5E7EB',
    },
  }

  const current = settings[status] || {
    label: status || 'Unknown',
    background: '#F3F4F6',
    color: '#4B5563',
    border: '#E5E7EB',
  }

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 9px',
        borderRadius: 999,
        background: current.background,
        color: current.color,
        border: `1px solid ${current.border}`,
        fontSize: 10,
        fontWeight: 700,
        whiteSpace: 'nowrap',
      }}
    >
      {current.label}
    </span>
  )
}

function PlayerRadarChart({ player, size = 330 }) {
  const skills = [
    ['Smash', Number(player?.smash ?? 0)],
    ['Defense', Number(player?.defense ?? 0)],
    ['Footwork', Number(player?.footwork ?? 0)],
    ['Drop shot', Number(player?.dropShot ?? 0)],
    ['Net play', Number(player?.netPlay ?? 0)],
    ['Serve', Number(player?.serve ?? 0)],
  ]

  const center = size / 2
  const radius = size * 0.31
  const pointAt = (index, percentage) => {
    const angle = (Math.PI * 2 * index) / skills.length - Math.PI / 2
    const distance = radius * (percentage / 100)
    return {
      x: center + Math.cos(angle) * distance,
      y: center + Math.sin(angle) * distance,
    }
  }

  const dataPoints = skills
    .map(([, value], index) => {
      const point = pointAt(index, Math.max(0, Math.min(100, value)))
      return `${point.x},${point.y}`
    })
    .join(' ')

  return (
    <div style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
      <svg width="100%" viewBox={`0 0 ${size} ${size}`} style={{ maxWidth: size }}>
        {[1, 2, 3, 4, 5].map(level => {
          const points = skills
            .map((_, index) => {
              const point = pointAt(index, level * 20)
              return `${point.x},${point.y}`
            })
            .join(' ')

          return (
            <polygon
              key={level}
              points={points}
              fill="none"
              stroke="#DDE4F0"
              strokeWidth="1"
            />
          )
        })}

        {skills.map(([label], index) => {
          const point = pointAt(index, 100)
          return (
            <line
              key={label}
              x1={center}
              y1={center}
              x2={point.x}
              y2={point.y}
              stroke="#DDE4F0"
            />
          )
        })}

        <polygon
          points={dataPoints}
          fill="rgba(26,95,255,.2)"
          stroke="#1A5FFF"
          strokeWidth="2.5"
        />

        {skills.map(([label, value], index) => {
          const point = pointAt(index, Math.max(0, Math.min(100, value)))
          const text = pointAt(index, 121)

          return (
            <g key={label}>
              <circle cx={point.x} cy={point.y} r="4" fill="#1A5FFF" />
              <text
                x={text.x}
                y={text.y - 3}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="#0D1B3E"
              >
                {label}
              </text>
              <text
                x={text.x}
                y={text.y + 12}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill="#1A5FFF"
              >
                {value}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function ReportPlayerModal({ player, submitting, onClose, onSubmit }) {
  const [reason, setReason] = useState(REPORT_REASON_OPTIONS[0])
  const [details, setDetails] = useState('')
  const [formError, setFormError] = useState('')

  useEffect(() => {
    setReason(REPORT_REASON_OPTIONS[0])
    setDetails('')
    setFormError('')
  }, [player?.id])

  if (!player) return null

  const handleSubmit = async event => {
    event.preventDefault()

    if (!reason) return setFormError('Please select a report reason.')
    if (reason === 'Other' && !details.trim()) {
      return setFormError('Please explain the reason for this report.')
    }

    setFormError('')
    await onSubmit({ reason, details: details.trim() })
  }

  return (
    <div
      onMouseDown={event => {
        if (event.target === event.currentTarget && !submitting) onClose()
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10050,
        background: 'rgba(13,27,62,.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <form
        onSubmit={handleSubmit}
        className={styles.card}
        style={{ width: 'min(520px,100%)', padding: 22 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>Report player</div>
            <div style={{ marginTop: 4, fontSize: 12, color: '#8892A4' }}>
              Report {player.name} to the ShuttleTrack administrator.
            </div>
          </div>

          <button
            type="button"
            className={styles.btnOutline}
            onClick={onClose}
            disabled={submitting}
          >
            ×
          </button>
        </div>

        <div className={styles.formRow}>
          <label className={styles.formLabel}>Reason</label>
          <select
            className={styles.formSelect}
            value={reason}
            onChange={event => setReason(event.target.value)}
            disabled={submitting}
            style={{ width: '100%' }}
          >
            {REPORT_REASON_OPTIONS.map(option => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </div>

        <div className={styles.formRow}>
          <label className={styles.formLabel}>Additional details</label>
          <textarea
            className={styles.formInput}
            rows={5}
            maxLength={1000}
            value={details}
            onChange={event => setDetails(event.target.value)}
            disabled={submitting}
            style={{ width: '100%', resize: 'vertical' }}
          />
        </div>

        {formError && (
          <div style={{ color: '#B91C1C', marginBottom: 12 }}>{formError}</div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 9 }}>
          <button
            type="button"
            className={styles.btnOutline}
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            style={{
              border: 0,
              borderRadius: 10,
              padding: '9px 15px',
              background: '#DC2626',
              color: '#fff',
              fontWeight: 700,
            }}
          >
            {submitting ? 'Submitting...' : 'Submit report'}
          </button>
        </div>
      </form>
    </div>
  )
}


// Read-only student fitness goals. Render only for accepted coach-player connections.
// Row Level Security must also restrict goal SELECT access in Supabase.
function CoachPlayerFitnessGoals({ player }) {
  const [goals, setGoals] = useState([])
  const [scores, setScores] = useState({})
  const [loadingGoals, setLoadingGoals] = useState(true)
  const [goalsError, setGoalsError] = useState('')
  const [showAllGoals, setShowAllGoals] = useState(false)

  useEffect(() => {
    let active = true
    setGoals([])
    setScores({})
    setGoalsError('')
    setShowAllGoals(false)
    if (!player?.assigned || !player?.isRegistered || !player?.id) {
      setLoadingGoals(false)
      return undefined
    }

    setLoadingGoals(true)
    const loadGoals = async () => {
      try {
        const [goalsResult, testsResult, recoveryResult, injuriesResult] = await Promise.all([
          supabase.from('fitness_goal_entries')
            .select('id, goal_note, target_focus, target_score, deadline, is_featured, created_at')
            .eq('user_id', player.id)
            .order('created_at', { ascending: false }),
          supabase.from('fitness_tests').select('indicator, score, added_by_coach, updated_at, created_at, test_date')
            .eq('user_id', player.id),
          supabase.from('fitness_recovery_logs').select('sleep_hours, fatigue_level, soreness_level, log_date, created_at')
            .eq('user_id', player.id).order('log_date', { ascending: false }).limit(1),
          supabase.from('fitness_injuries').select('status').eq('user_id', player.id),
        ])
        if (goalsResult.error) throw goalsResult.error
        if (!active) return
        setGoals(goalsResult.data || [])

        const nextScores = {}
        if (!testsResult.error) {
          const tests = (testsResult.data || [])
            .filter(test => test.added_by_coach !== true)
            .sort((a, b) => {
              const aTime = new Date(a.updated_at || a.created_at || a.test_date || 0).getTime() || 0
              const bTime = new Date(b.updated_at || b.created_at || b.test_date || 0).getTime() || 0
              return bTime - aTime
            })
          for (const test of tests) {
            const key = String(test.indicator || '').toLowerCase() === 'flexibility'
              ? 'agility' : String(test.indicator || '').toLowerCase()
            if (!Object.prototype.hasOwnProperty.call(nextScores, key)) {
              nextScores[key] = Math.max(0, Math.min(100, Math.round(Number(test.score) || 0)))
            }
          }
        } else {
          console.warn('Could not load student fitness test scores:', testsResult.error)
        }

        if (!recoveryResult.error && !injuriesResult.error && (recoveryResult.data || []).length > 0) {
          const recovery = recoveryResult.data[0]
          const activeInjuries = (injuriesResult.data || []).filter(row =>
            String(row.status || '').toLowerCase() === 'monitoring'
          ).length
          const score = 100 - (Number(recovery.fatigue_level) || 0) * 8
            - (Number(recovery.soreness_level) || 0) * 5
            + Math.min(8, Math.max(0, Number(recovery.sleep_hours) || 0))
            - activeInjuries * 5
          nextScores.recovery = Math.max(0, Math.min(100, Math.round(score)))
        }
        setScores(nextScores)
      } catch (loadError) {
        if (!active) return
        setGoalsError(loadError?.message || 'Unable to load the player fitness goals.')
      } finally {
        if (active) setLoadingGoals(false)
      }
    }
    loadGoals()
    return () => { active = false }
  }, [player?.id, player?.assigned, player?.isRegistered])

  if (!player?.assigned || !player?.isRegistered) return null

  const localToday = getLocalISODate()
  const getGoalInfo = goal => {
    const indicator = String(goal.target_focus || 'Endurance')
    const currentScore = scores[indicator.toLowerCase()]
    const hasScore = Number.isFinite(currentScore)
    const target = Number(goal.target_score) || 0
    const progress = hasScore && target > 0
      ? Math.max(0, Math.min(100, Math.round((currentScore / target) * 100)))
      : null
    const completed = hasScore && target > 0 && currentScore >= target
    const overdue = !completed && Boolean(goal.deadline && goal.deadline < localToday)
    return { indicator, currentScore, hasScore, target, progress, completed, overdue }
  }
  const featured = goals.find(goal => goal.is_featured === true)
  const unfinished = goals.filter(goal => !getGoalInfo(goal).completed)
  const closestDeadline = [...unfinished].sort((a, b) =>
    String(a.deadline || '9999-12-31').localeCompare(String(b.deadline || '9999-12-31')) ||
    String(b.created_at || '').localeCompare(String(a.created_at || ''))
  )[0]
  const cardGoal = featured || closestDeadline || goals[0] || null

  const renderGoal = (goal, detailed = false) => {
    const info = getGoalInfo(goal)
    return (
      <div key={goal.id} style={{ padding: detailed ? 14 : 12, border: '1px solid var(--line, #EEF1F8)', background: 'var(--soft, #F7F9FF)', borderRadius: 12 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ minWidth: 0, flex: 1, fontSize: 13, fontWeight: 700, color: '#0D1B3E', overflowWrap: 'anywhere' }}>
            {goal.is_featured && <span title="Featured by player" style={{ color: '#D97706', marginRight: 6 }}>★</span>}
            {goal.goal_note || `Improve ${info.indicator}`}
          </div>
          <span style={{ fontSize: 10, fontWeight: 700, color: info.completed ? '#047857' : info.overdue ? '#B91C1C' : '#1D4ED8' }}>
            {info.completed ? 'Target reached' : info.overdue ? 'Overdue' : 'In progress'}
          </span>
        </div>
        <div style={{ height: 8, borderRadius: 999, marginTop: 11, background: '#E2E8F0', overflow: 'hidden' }}>
          <div style={{ width: `${info.progress ?? 0}%`, height: '100%', borderRadius: 999, background: info.completed ? '#10B981' : '#7C3AED' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginTop: 7, color: '#64748B', fontSize: 11 }}>
          <span>{info.indicator}: {info.hasScore ? info.currentScore : 'Score unavailable'} / {info.target}</span>
          <strong>{info.progress === null ? '—' : `${info.progress}%`}</strong>
        </div>
        <div style={{ marginTop: 6, color: '#8892A4', fontSize: 11 }}>
          Deadline: {goal.deadline ? formatPlayerMatchDate(`${goal.deadline}T00:00:00`) : 'Not set'}
        </div>
      </div>
    )
  }

  return (
    <div className={styles.card} style={{ padding: 18, marginTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        <div>
          <div className={styles.cardTitle} style={{ marginBottom: 2 }}>Player Fitness Goals</div>
          <div style={{ fontSize: 11, color: '#8892A4' }}>Read-only · Goals are managed by the player</div>
        </div>
        {!loadingGoals && !goalsError && goals.length > 0 && (
          <button type="button" className={styles.btnOutline} onClick={() => setShowAllGoals(true)} style={{ fontSize: 11 }}>
            View all goals ({goals.length})
          </button>
        )}
      </div>
      {loadingGoals ? (
        <div style={{ fontSize: 12, color: '#8892A4', padding: '12px 0' }}>Loading player goals...</div>
      ) : goalsError ? (
        <div style={{ fontSize: 12, color: '#B91C1C' }}>{goalsError}</div>
      ) : cardGoal ? renderGoal(cardGoal) : (
        <div style={{ fontSize: 12, color: '#8892A4', padding: 12, border: '1px dashed var(--line, #D8DEEA)', borderRadius: 10 }}>
          This player has not added any fitness goals yet.
        </div>
      )}
      {showAllGoals && (
        <div role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget) setShowAllGoals(false)
        }} style={{ position: 'fixed', inset: 0, zIndex: 11000, background: 'rgba(13,27,62,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
          <div role="dialog" aria-modal="true" aria-label={`${player.name}'s fitness goals`} style={{ width: 'min(620px,100%)', maxHeight: '86vh', overflowY: 'auto', background: 'var(--card, #fff)', padding: 20, borderRadius: 18, boxShadow: '0 24px 60px rgba(13,27,62,.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#0D1B3E' }}>{player.name}'s Fitness Goals</div>
                <div style={{ fontSize: 11, color: '#8892A4', marginTop: 4 }}>Read-only · ★ indicates the player's featured goal</div>
              </div>
              <button type="button" className={styles.btnOutline} onClick={() => setShowAllGoals(false)} aria-label="Close fitness goals">×</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[...goals].sort((a, b) => Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)) ||
                String(a.deadline || '9999-12-31').localeCompare(String(b.deadline || '9999-12-31'))).map(goal => renderGoal(goal, true))}
            </div>
            <div style={{ textAlign: 'right', marginTop: 16 }}>
              <button type="button" className={styles.btnOutline} onClick={() => setShowAllGoals(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function PlayerMetricIcon({ type, color = 'currentColor', size = 18 }) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    'aria-hidden': true,
  }

  if (type === 'players') {
    return (
      <svg {...props}>
        <circle cx="9" cy="8" r="3" stroke={color} strokeWidth="1.8" />
        <circle cx="17" cy="9" r="2.5" stroke={color} strokeWidth="1.8" />
        <path
          d="M3.5 19c.6-3.2 2.5-5 5.5-5s4.9 1.8 5.5 5"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    )
  }

  if (type === 'requests') {
    return (
      <svg {...props}>
        <circle cx="9" cy="8" r="3" stroke={color} strokeWidth="1.8" />
        <path d="M17 8v6M14 11h6" stroke={color} strokeWidth="1.8" />
      </svg>
    )
  }

  if (type === 'available') {
    return (
      <svg {...props}>
        <circle cx="11" cy="11" r="7" stroke={color} strokeWidth="1.8" />
        <path d="m16.5 16.5 4 4" stroke={color} strokeWidth="1.8" />
      </svg>
    )
  }

  return (
    <svg {...props}>
      <path
        d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5M12 8v4l2.8 1.7"
        stroke={color}
        strokeWidth="1.8"
      />
    </svg>
  )
}

function PlayerStats({
  myPlayers = [],
  pendingPlayers = [],
  availablePlayers = [],
  requestHistory = [],
}) {
  const items = [
    ['My players', myPlayers.length, '#1A5FFF', '#E8EFFE', 'players'],
    ['Pending requests', pendingPlayers.length, '#00976C', '#DDF8EF', 'requests'],
    ['Available players', availablePlayers.length, '#F59E0B', '#FEF3C7', 'available'],
    ['Request history', requestHistory.length, '#7C3AED', '#EDE9FE', 'history'],
  ]

  return (
    <div className={styles.g4} style={{ marginBottom: 16 }}>
      {items.map(([label, value, color, background, icon]) => (
        <div key={label} className={styles.metric}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 10,
            }}
          >
            <PlayerMetricIcon type={icon} color={color} size={18} />
          </div>
          <div
            className={styles.metricVal}
            style={{ color, WebkitTextFillColor: color }}
          >
            {value}
          </div>
          <div className={styles.metricLbl}>{label}</div>
        </div>
      ))}
    </div>
  )
}

function isCoachPlayersMobileView() {
  if (typeof window === 'undefined') return false

  return window.matchMedia('(max-width: 900px)').matches
}

export default function CoachPlayers() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [players, setPlayers] = useState([])
  const [selectedPlayerId, setSelectedPlayerId] = useState(null)
  const [profilePlayerId, setProfilePlayerId] = useState(null)

  const [playerSearch, setPlayerSearch] = useState('')
  const [showSearch, setShowSearch] = useState(true)
  const [showRequests, setShowRequests] = useState(true)
  const incomingRequestsRef = useRef(null)
  const [showRequestHistory, setShowRequestHistory] = useState(false)

  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [reportPlayer, setReportPlayer] = useState(null)
  const [submittingReport, setSubmittingReport] = useState(false)

  const [privatePlayerNote, setPrivatePlayerNote] = useState('')
  const [privatePlayerNoteId, setPrivatePlayerNoteId] = useState(null)
  const [loadingPrivatePlayerNote, setLoadingPrivatePlayerNote] = useState(false)
  const [savingPrivatePlayerNote, setSavingPrivatePlayerNote] = useState(false)
  const [privatePlayerNoteMessage, setPrivatePlayerNoteMessage] = useState('')

  const [showMyQr, setShowMyQr] = useState(false)
  const [showScanner, setShowScanner] = useState(false)
  const [scannerStarting, setScannerStarting] = useState(false)
  const [cameraActive, setCameraActive] = useState(false)
  const [scanSuccess, setScanSuccess] = useState(false)
  const [scanSuccessLabel, setScanSuccessLabel] = useState('')
  const [scanError, setScanError] = useState('')

  const qrScannerRef = useRef(null)
  const scanCloseTimerRef = useRef(null)

  const showLoader = useLoadingDelay(loading, 350)

  useEffect(() => {
    if (searchParams.get('find') === '1') {
      setShowSearch(true)
      const remaining = new URLSearchParams(searchParams)
      remaining.delete('find')
      setSearchParams(remaining, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const loadData = useCallback(async () => {
    if (!user?.id) {
      setPlayers([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')

    try {
      const [
        profilesResult,
        publicPlayersResult,
        skillsResult,
        relationshipsResult,
        matchesResult,
        publicMatchesResult,
        directoryAccountsResult,
        playerSetupResult,
        clubsResult,
        activeCoachAssignmentsResult,
        verificationRequestsResult,
      ] = await Promise.all([
        supabase.from('player_profiles').select('*').order('display_name', { ascending: true }),
        supabase.from('public_players').select('*').order('name', { ascending: true }),
        supabase.from('player_skill_ratings').select('*'),
        supabase
          .from('coach_player_relationships')
          .select('*')
          .eq('coach_user_id', user.id),
        supabase
          .from('player_matches')
          .select('*')
          .order('match_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('public_player_matches')
          .select(`
            *,
            public_players (
              id,
              name
            )
          `)
          .order('match_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase.rpc('get_directory_visible_accounts'),
        // Read setup data through a restricted RPC instead of querying
        // player_setup directly. Direct access can be hidden by RLS for coaches.
        supabase.rpc('get_coach_player_setup_profiles'),
        supabase
          .from('clubs')
          .select('id, short_name, name'),
        // Public-safe list of players who already have an active coach.
        // The coach can still view them, but cannot send another request.
        supabase.rpc('get_players_with_active_coach'),
        supabase
          .from('skill_verification_requests')
          .select('id, player_user_id, token, created_at')
          .eq('is_active', true)
          .order('created_at', { ascending: false }),
      ])

      const firstError = [
        profilesResult.error,
        publicPlayersResult.error,
        skillsResult.error,
        relationshipsResult.error,
        matchesResult.error,
        publicMatchesResult.error,
        directoryAccountsResult.error,
        playerSetupResult.error,
        clubsResult.error,
        activeCoachAssignmentsResult.error,
      ].find(Boolean)

      if (firstError) throw firstError

      if (verificationRequestsResult.error) {
        console.warn(
          'Coach verification request load error:',
          verificationRequestsResult.error
        )
      }

      const activeVerificationRequests =
        verificationRequestsResult.error
          ? []
          : verificationRequestsResult.data || []

      const verificationPlayerCountByUserId = new Map()
      const activeVerificationTokenByUserId = new Map()
      const coachVerifiedOwnerUserIds = new Set()

      activeVerificationRequests.forEach(request => {
        const ownerUserId = String(request.player_user_id || '')
        if (
          ownerUserId &&
          request.token &&
          !activeVerificationTokenByUserId.has(ownerUserId)
        ) {
          activeVerificationTokenByUserId.set(
            ownerUserId,
            String(request.token)
          )
        }
      })

      if (activeVerificationRequests.length > 0) {
        const activeRequestIds = activeVerificationRequests.map(
          request => request.id
        )

        const requestOwnerById = new Map(
          activeVerificationRequests.map(request => [
            String(request.id),
            String(request.player_user_id),
          ])
        )

        const {
          data: verificationRows,
          error: verificationError,
        } = await supabase
          .from('skill_verifications')
          .select('request_id, verifier_user_id, verifier_role')
          .in('request_id', activeRequestIds)

        if (verificationError) {
          console.warn(
            'Coach skill verification count load error:',
            verificationError
          )
        } else {
          const playerVerifierKeysByOwner = new Map()

          ;(verificationRows || []).forEach(row => {
            const ownerUserId = requestOwnerById.get(
              String(row.request_id)
            )

            if (!ownerUserId || !row.verifier_user_id) return

            const verifierRole = String(
              row.verifier_role || ''
            ).toLowerCase()

            if (
              verifierRole === 'coach' &&
              String(row.verifier_user_id) === String(user.id)
            ) {
              coachVerifiedOwnerUserIds.add(ownerUserId)
            }

            if (verifierRole !== 'player') return

            const verifierKeys =
              playerVerifierKeysByOwner.get(ownerUserId) || new Set()

            verifierKeys.add(String(row.verifier_user_id))
            playerVerifierKeysByOwner.set(ownerUserId, verifierKeys)
          })

          playerVerifierKeysByOwner.forEach(
            (verifierKeys, ownerUserId) => {
              verificationPlayerCountByUserId.set(
                ownerUserId,
                verifierKeys.size
              )
            }
          )
        }
      }

      const playersWithActiveCoach = new Set(
        (activeCoachAssignmentsResult.data || [])
          .map(row => row?.player_user_id && String(row.player_user_id))
          .filter(Boolean)
      )

      const visibleDirectoryUserIds = new Set(
        (directoryAccountsResult.data || [])
          .map(row => row?.user_id && String(row.user_id))
          .filter(Boolean)
      )

      const setupByUserId = new Map(
        (playerSetupResult.data || [])
          .filter(row => row?.user_id)
          .map(row => [String(row.user_id), row])
      )

      const clubById = new Map(
        (clubsResult.data || [])
          .filter(row => row?.id)
          .map(row => [String(row.id), row])
      )

      const relationshipMap = new Map(
        (relationshipsResult.data || []).map(row => [
          row.player_user_id,
          row,
        ])
      )

      const skillMap = new Map()
      ;(skillsResult.data || []).forEach(row => {
        ;[
          row.player_id,
          row.user_id,
          row.player_user_id,
          row.profile_id,
        ]
          .filter(Boolean)
          .forEach(key => skillMap.set(key, row))
      })

      const matchesByProfileId = new Map()
      ;(matchesResult.data || []).forEach(match => {
        const profileId = match.player_id || match.profile_id || null
        if (!profileId) return
        const current = matchesByProfileId.get(profileId) || []
        current.push(match)
        matchesByProfileId.set(profileId, current)
      })

      const matchStatsByProfileId = new Map()
      matchesByProfileId.forEach((list, profileId) => {
        matchStatsByProfileId.set(profileId, buildPlayerMatchStats(list))
      })

      const publicMatchesByPlayerId = new Map()
      const publicMatchesByPlayerName = new Map()

      ;(publicMatchesResult.data || []).forEach(match => {
        const joinedPlayer = Array.isArray(match.public_players)
          ? match.public_players[0]
          : match.public_players

        const linkedPlayerId =
          joinedPlayer?.id ||
          match.player_id ||
          match.public_player_id ||
          null

        const linkedPlayerName = String(
          joinedPlayer?.name ||
          match.player_name ||
          ''
        )
          .trim()
          .toLowerCase()

        const normalizedMatch = {
          ...match,
          player_id: linkedPlayerId,
          player_name:
            joinedPlayer?.name ||
            match.player_name ||
            '',
          match_type:
            match.match_type ||
            'Singles',
        }

        if (linkedPlayerId) {
          const idKey = String(linkedPlayerId)
          const currentById =
            publicMatchesByPlayerId.get(idKey) || []

          currentById.push(normalizedMatch)
          publicMatchesByPlayerId.set(idKey, currentById)
        }

        if (linkedPlayerName) {
          const currentByName =
            publicMatchesByPlayerName.get(linkedPlayerName) || []

          currentByName.push(normalizedMatch)
          publicMatchesByPlayerName.set(linkedPlayerName, currentByName)
        }
      })

      const sortMatchesNewestFirst = matches =>
        [...matches].sort((a, b) => {
          const aDate = new Date(
            a.match_date || a.created_at || 0
          ).getTime()

          const bDate = new Date(
            b.match_date || b.created_at || 0
          ).getTime()

          return bDate - aDate
        })

      publicMatchesByPlayerId.forEach((list, playerId) => {
        publicMatchesByPlayerId.set(
          playerId,
          sortMatchesNewestFirst(list)
        )
      })

      publicMatchesByPlayerName.forEach((list, playerName) => {
        publicMatchesByPlayerName.set(
          playerName,
          sortMatchesNewestFirst(list)
        )
      })

      const publicPlayerByUserId = new Map()
      const publicPlayerByName = new Map()

      ;(publicPlayersResult.data || []).forEach(row => {
        const linkedUserId = row?.user_id || row?.player_user_id || null
        if (linkedUserId) {
          publicPlayerByUserId.set(String(linkedUserId), row)
        }

        const nameKey = String(row?.name || '')
          .trim()
          .toLowerCase()

        if (nameKey && !publicPlayerByName.has(nameKey)) {
          publicPlayerByName.set(nameKey, row)
        }
      })

      const allRegisteredProfiles = profilesResult.data || []

      const allRegisteredNames = new Set(
        allRegisteredProfiles
          .map(profile =>
            String(profile.display_name || '').trim().toLowerCase()
          )
          .filter(Boolean)
      )

      const allRegisteredUserIds = new Set(
        allRegisteredProfiles
          .map(profile => (profile.user_id ? String(profile.user_id) : ''))
          .filter(Boolean)
      )

      const registeredPlayers = allRegisteredProfiles
        .filter(profile => {
          const playerId = getPlayerId(profile)
          if (!playerId || playerId === user.id) return false

          if (
            profile.user_id &&
            !visibleDirectoryUserIds.has(String(profile.user_id))
          ) {
            return false
          }

          const relationship = relationshipMap.get(playerId)
          const status = getRelationshipStatus(relationship)
          const connected = status === 'accepted' || status === 'pending'

          return profile.profile_public !== false || connected
        })
        .map(profile => {
          const playerId = getPlayerId(profile)
          const skillRow =
            skillMap.get(playerId) ||
            skillMap.get(profile.id) ||
            null

          const playerMatches =
            matchesByProfileId.get(profile.id) || []

          const profileNameKey = String(profile?.display_name || '')
            .trim()
            .toLowerCase()

          const matchingPublicPlayer =
            (profile?.user_id
              ? publicPlayerByUserId.get(String(profile.user_id))
              : null) ||
            publicPlayerByName.get(profileNameKey) ||
            null

          const profileWithAvatar = {
            ...profile,
            avatar_url:
              profile?.profile_photo_url ||
              profile?.avatar_url ||
              profile?.profile_picture ||
              profile?.photo_url ||
              matchingPublicPlayer?.profile_photo_url ||
              matchingPublicPlayer?.avatar_url ||
              matchingPublicPlayer?.profile_picture ||
              matchingPublicPlayer?.photo_url ||
              null,
          }

          const normalizedPlayer = normalizePlayer(
            profileWithAvatar,
            skillRow,
            relationshipMap.get(playerId),
            'registered',
            matchStatsByProfileId.get(profile.id) || null,
            playerMatches.slice(0, 3),
            verificationPlayerCountByUserId.get(String(playerId)) || 0,
            activeVerificationTokenByUserId.get(String(playerId)) || '',
            coachVerifiedOwnerUserIds.has(String(playerId)),
            setupByUserId.get(String(playerId)) || null,
            profile?.club_id
              ? clubById.get(String(profile.club_id)) || null
              : null
          )

          return {
            ...normalizedPlayer,
            hasActiveCoach: playersWithActiveCoach.has(String(playerId)),
          }
        })

      const publicPlayers = (publicPlayersResult.data || [])
        .filter(row => {
          const linkedUserId = row.user_id || row.player_user_id || null
          const name = String(row?.name || '').trim().toLowerCase()
          if (!name) return false

          if (
            linkedUserId &&
            !visibleDirectoryUserIds.has(String(linkedUserId))
          ) {
            return false
          }

          if (
            linkedUserId &&
            allRegisteredUserIds.has(String(linkedUserId))
          ) {
            return false
          }

          if (allRegisteredNames.has(name)) return false
          return true
        })
        .map(row => {
          const linkedUserId = row.user_id || row.player_user_id || null
          const relationship = linkedUserId
            ? relationshipMap.get(linkedUserId)
            : null

          const publicSkillRow =
            skillMap.get(linkedUserId) ||
            skillMap.get(row.id) || {
              smash: row.smash,
              defense: row.defense,
              footwork: row.footwork,
              drop_shot: row.drop_shot,
              net_play: row.net_play,
              serve: row.serve,
            }

          const rowIdKey = String(row.id)
          const rowNameKey = String(row.name || '')
            .trim()
            .toLowerCase()

          const publicPlayerMatches =
            publicMatchesByPlayerId.get(rowIdKey) ||
            publicMatchesByPlayerName.get(rowNameKey) ||
            []

          const publicMatchStats =
            publicPlayerMatches.length > 0
              ? buildPlayerMatchStats(publicPlayerMatches)
              : null

          const normalizedPlayer = normalizePlayer(
            {
              ...row,
              user_id: linkedUserId,
              display_name: row.name,
              player_category:
                row.player_category ||
                row.category ||
                row.level,
              playing_style:
                row.playing_style ||
                row.style ||
                'All-round',
            },
            publicSkillRow,
            relationship,
            linkedUserId ? 'registered' : 'public',
            publicMatchStats,
            publicPlayerMatches.slice(0, 3),
            linkedUserId
              ? verificationPlayerCountByUserId.get(
                  String(linkedUserId)
                ) || 0
              : 0,
            linkedUserId
              ? activeVerificationTokenByUserId.get(
                  String(linkedUserId)
                ) || ''
              : '',
            linkedUserId
              ? coachVerifiedOwnerUserIds.has(String(linkedUserId))
              : false,
            linkedUserId
              ? setupByUserId.get(String(linkedUserId)) || null
              : {
                  preferred_event:
                    row.preferred_event ||
                    row.player_category ||
                    row.category ||
                    null,
                  play_style:
                    row.play_style ||
                    row.playing_style ||
                    row.style ||
                    null,
                  biggest_strength:
                    row.biggest_strength ||
                    row.strength ||
                    null,
                  current_weakness:
                    row.current_weakness ||
                    row.weakness ||
                    null,
                  endurance_level:
                    row.endurance_level || null,
                  pressure_reaction:
                    row.pressure_reaction ||
                    row.player_type ||
                    null,
                },
            row?.club_id
              ? clubById.get(String(row.club_id)) || null
              : null
          )

          return {
            ...normalizedPlayer,
            hasActiveCoach:
              linkedUserId
                ? playersWithActiveCoach.has(String(linkedUserId))
                : false,
          }
        })
        .filter(player => player.id)

      setPlayers(
        [...registeredPlayers, ...publicPlayers].sort((a, b) =>
          a.name.localeCompare(b.name)
        )
      )
    } catch (loadError) {
      console.error('CoachPlayers load error:', loadError)
      setError(
        loadError.message ||
          'Unable to load players from the database.'
      )
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    if (!user?.id) return undefined

    const channel = supabase
      .channel(`coach-players-updates-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'player_profiles' },
        () => loadData()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'coach_player_relationships',
          filter: `coach_user_id=eq.${user.id}`,
        },
        () => loadData()
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'app_users' },
        () => loadData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'player_setup' },
        () => loadData()
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'clubs' },
        () => loadData()
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [loadData, user?.id])

  const myPlayers = useMemo(
    () => players.filter(player => player.assigned),
    [players]
  )

  useEffect(() => {
    if (searchParams.get('requests') !== 'incoming' || loading) return
    setShowRequests(true)
    setShowRequestHistory(false)
    setShowSearch(false)
    window.requestAnimationFrame(() => {
      incomingRequestsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }, [searchParams, loading])

  const pendingPlayers = useMemo(
    () =>
      players.filter(
        player => player.pending && player.requestedBy !== 'coach'
      ),
    [players]
  )

  const outgoingRequests = useMemo(
    () =>
      players.filter(
        player => player.pending && player.requestedBy === 'coach'
      ),
    [players]
  )

  const requestHistory = useMemo(
    () =>
      players
        .filter(player =>
          ['accepted', 'declined', 'removed'].includes(
            player.relationshipStatus
          )
        )
        .sort((a, b) => {
          const ad = new Date(
            a.relationshipRespondedAt ||
              a.relationshipCreatedAt ||
              0
          ).getTime()

          const bd = new Date(
            b.relationshipRespondedAt ||
              b.relationshipCreatedAt ||
              0
          ).getTime()

          return bd - ad
        }),
    [players]
  )

  const selectedPlayer = useMemo(
    () =>
      myPlayers.find(player => player.id === selectedPlayerId) || null,
    [myPlayers, selectedPlayerId]
  )

  const profilePlayer = useMemo(
    () =>
      players.find(player => player.id === profilePlayerId) || null,
    [players, profilePlayerId]
  )

  // Dashboard QR scans and profile links pass the target through ?player=.
  // Wait for the permission-filtered directory before resolving the target.
  useEffect(() => {
    const targetId = String(searchParams.get('player') || '').trim()
    if (!targetId || !user?.id || loading || searchParams.get('find') === '1') return
    if (error) return

    const player = players.find(item =>
      String(item.id || '') === targetId ||
      String(item.profileId || '') === targetId
    )

    if (player) {
      setProfilePlayerId(player.id)
    } else {
      setError('Player profile not found. The profile may be private, hidden, or unavailable.')
    }

    // Consume only this parameter so closing the modal does not reopen it.
    const remaining = new URLSearchParams(searchParams)
    remaining.delete('player')
    setSearchParams(remaining, { replace: true })
  }, [searchParams, setSearchParams, user?.id, loading, players, error])


  useEffect(() => {
    let active = true

    async function loadPrivatePlayerNote() {
      setPrivatePlayerNoteMessage('')

      const notePlayer =
        profilePlayer?.assigned
          ? profilePlayer
          : selectedPlayer?.assigned
            ? selectedPlayer
            : null

      if (!user?.id || !notePlayer?.id) {
        setPrivatePlayerNote('')
        setPrivatePlayerNoteId(null)
        setLoadingPrivatePlayerNote(false)
        return
      }

      setLoadingPrivatePlayerNote(true)

      try {
        const { data, error: noteError } = await supabase
          .from('coach_player_notes')
          .select('id, note, updated_at')
          .eq('coach_id', user.id)
          .eq('player_user_id', notePlayer.id)
          .maybeSingle()

        if (noteError) throw noteError
        if (!active) return

        setPrivatePlayerNoteId(data?.id || null)
        setPrivatePlayerNote(data?.note || '')
      } catch (noteError) {
        if (!active) return

        console.error(
          'Load private coach note error:',
          noteError
        )

        setPrivatePlayerNote('')
        setPrivatePlayerNoteId(null)
        setPrivatePlayerNoteMessage(
          noteError?.message ||
            'Unable to load the private coach note.'
        )
      } finally {
        if (active) {
          setLoadingPrivatePlayerNote(false)
        }
      }
    }

    loadPrivatePlayerNote()

    return () => {
      active = false
    }
  }, [
    profilePlayer,
    selectedPlayer,
    user?.id,
  ])

  const availablePlayers = useMemo(
    () =>
      players.filter(
        player =>
          !player.assigned &&
          !player.pending &&
          !player.hasActiveCoach
      ),
    [players]
  )

  // Keep public players searchable even when another coach is already assigned.
  // They remain viewable, but the request action is disabled.
  const searchablePlayers = useMemo(
    () =>
      players.filter(player => !player.assigned && !player.pending),
    [players]
  )

  const searchResults = useMemo(() => {
    const keyword = playerSearch.trim().toLowerCase()
    if (!keyword) return searchablePlayers

    return searchablePlayers.filter(player =>
      [
        player.name,
        player.club,
        player.state,
        player.category,
        player.level,
      ].some(value =>
        String(value || '')
          .toLowerCase()
          .includes(keyword)
      )
    )
  }, [searchablePlayers, playerSearch])

  const handlePlayerCardClick = player => {
    if (!player?.id) return

    // On mobile the two desktop columns stack vertically. Opening the
    // existing profile modal avoids forcing the user to scroll past a
    // long player list to reach the selected-player panel.
    if (isCoachPlayersMobileView()) {
      setProfilePlayerId(player.id)
      return
    }

    setSelectedPlayerId(current =>
      current === player.id ? null : player.id
    )
  }

  const updatePlayerRelationship = (playerId, changes) => {
    setPlayers(current =>
      current.map(player =>
        player.id === playerId
          ? { ...player, ...changes }
          : player
      )
    )
  }

  const clearMessages = () => {
    setError('')
    setSuccess('')
  }

  const handleAddPlayer = async player => {
    if (!user?.id || !player?.id) return

    if (player.hasActiveCoach) {
      setError(
        `${player.name} already has an active coach. You can still view the player profile, but another coaching request cannot be sent.`
      )
      return
    }

    if (!player.isRegistered) {
      setError(
        'This is a public/demo player profile and is not linked to a registered account.'
      )
      return
    }

    clearMessages()
    setSavingId(player.id)

    try {
      const { data: relationshipId, error: requestError } = await supabase.rpc(
        'coach_request_player_with_notification',
        {
          target_player_user_id: player.id,
        }
      )

      if (requestError) throw requestError

      if (!relationshipId) {
        throw new Error(
          `${player.name} already has an active coach, so another coaching request cannot be sent.`
        )
      }

      updatePlayerRelationship(player.id, {
        relationshipId,
        relationshipStatus: 'pending',
        requestedBy: 'coach',
        assigned: false,
        pending: true,
      })

      setPlayerSearch('')
      setSuccess(
        `A coaching request and notification were sent to ${player.name}. They must accept it before appearing in My Players.`
      )
    } catch (addError) {
      console.error('Add player error:', addError)
      setError(addError.message || 'Unable to add player.')
    } finally {
      setSavingId(null)
    }
  }

  const handleAcceptRequest = async player => {
    clearMessages()
    setSavingId(player.id)

    try {
      const { data, error: acceptError } = await supabase
        .from('coach_player_relationships')
        .update({
          status: 'accepted',
          responded_at: new Date().toISOString(),
        })
        .eq('coach_user_id', user.id)
        .eq('player_user_id', player.id)
        .select()
        .single()

      if (acceptError) throw acceptError

      updatePlayerRelationship(player.id, {
        relationshipId: data.id,
        relationshipStatus: 'accepted',
        assigned: true,
        pending: false,
      })

      setSuccess(`${player.name}'s request was accepted.`)
    } catch (acceptError) {
      console.error('Accept request error:', acceptError)
      setError(acceptError.message || 'Unable to accept the request.')
    } finally {
      setSavingId(null)
    }
  }

  const handleDeclineRequest = async player => {
    clearMessages()
    setSavingId(player.id)

    try {
      const { error: declineError } = await supabase
        .from('coach_player_relationships')
        .update({
          status: 'rejected',
          responded_at: new Date().toISOString(),
        })
        .eq('coach_user_id', user.id)
        .eq('player_user_id', player.id)

      if (declineError) throw declineError

      updatePlayerRelationship(player.id, {
        relationshipStatus: 'declined',
        assigned: false,
        pending: false,
      })

      setSuccess(`${player.name}'s request was declined.`)
    } catch (declineError) {
      console.error('Decline request error:', declineError)
      setError(declineError.message || 'Unable to decline the request.')
    } finally {
      setSavingId(null)
    }
  }

  const handleCancelOutgoingRequest = async player => {
    if (!user?.id || !player?.id) return

    if (
      !window.confirm(
        `Cancel the coaching request sent to ${player.name}?`
      )
    ) {
      return
    }

    clearMessages()
    setSavingId(player.id)

    try {
      const { error: cancelError } = await supabase
        .from('coach_player_relationships')
        .update({
          status: 'cancelled',
          responded_at: new Date().toISOString(),
        })
        .eq('coach_user_id', user.id)
        .eq('player_user_id', player.id)
        .eq('status', 'pending')
        .eq('requested_by', 'coach')

      if (cancelError) throw cancelError

      updatePlayerRelationship(player.id, {
        relationshipStatus: 'removed',
        requestedBy: 'coach',
        assigned: false,
        pending: false,
      })

      if (profilePlayerId === player.id) {
        setProfilePlayerId(null)
      }

      setSuccess(
        `The coaching request to ${player.name} was cancelled.`
      )
    } catch (cancelError) {
      console.error('Cancel outgoing request error:', cancelError)
      setError(
        cancelError.message ||
          'Unable to cancel the coaching request.'
      )
    } finally {
      setSavingId(null)
    }
  }

  const handleRemove = async player => {
    if (
      !window.confirm(
        `Remove ${player.name} from My Players? Their future coach-created sessions will also be removed. Completed training history will be kept.`
      )
    ) {
      return
    }

    clearMessages()
    setSavingId(player.id)

    try {
      const today = getLocalISODate()

      const { data: futureSessions, error: futureSessionsError } =
        await supabase
          .from('coach_training_sessions')
          .select('id, session_date')
          .eq('coach_user_id', user.id)
          .gte('session_date', today)

      if (futureSessionsError) throw futureSessionsError

      const ids = (futureSessions || []).map(row => row.id).filter(Boolean)

      if (ids.length) {
        const { error: scheduleDeleteError } = await supabase
          .from('player_schedule')
          .delete()
          .eq('user_id', player.id)
          .in('coach_session_id', ids)

        if (scheduleDeleteError) throw scheduleDeleteError

        const { error: assignmentDeleteError } = await supabase
          .from('coach_training_session_players')
          .delete()
          .eq('player_user_id', player.id)
          .in('session_id', ids)

        if (assignmentDeleteError) throw assignmentDeleteError
      }

      const { error: removeError } = await supabase
        .from('coach_player_relationships')
        .update({
          status: 'removed',
          responded_at: new Date().toISOString(),
        })
        .eq('coach_user_id', user.id)
        .eq('player_user_id', player.id)

      if (removeError) throw removeError

      updatePlayerRelationship(player.id, {
        relationshipStatus: 'removed',
        assigned: false,
        pending: false,
      })

      if (selectedPlayerId === player.id) setSelectedPlayerId(null)
      if (profilePlayerId === player.id) setProfilePlayerId(null)

      setSuccess(`${player.name} was removed from My Players.`)
    } catch (removeError) {
      console.error('Remove player error:', removeError)
      setError(
        removeError.message ||
          'Unable to remove the player and clean up future sessions.'
      )
    } finally {
      setSavingId(null)
    }
  }

  const savePrivatePlayerNote = async () => {
    if (
      !user?.id ||
      !profilePlayer?.id ||
      !profilePlayer.assigned ||
      savingPrivatePlayerNote
    ) {
      return
    }

    setSavingPrivatePlayerNote(true)
    setPrivatePlayerNoteMessage('')

    try {
      const noteText =
        privatePlayerNote.trim()

      if (!noteText) {
        if (privatePlayerNoteId) {
          const { error: deleteNoteError } =
            await supabase
              .from('coach_player_notes')
              .delete()
              .eq('id', privatePlayerNoteId)
              .eq('coach_id', user.id)
              .eq(
                'player_user_id',
                profilePlayer.id
              )

          if (deleteNoteError) {
            throw deleteNoteError
          }
        }

        setPrivatePlayerNote('')
        setPrivatePlayerNoteId(null)
        setPrivatePlayerNoteMessage(
          'Private note cleared.'
        )
        return
      }

      let savedNote = null

      if (privatePlayerNoteId) {
        const {
          data,
          error: updateNoteError,
        } = await supabase
          .from('coach_player_notes')
          .update({
            note: noteText,
            updated_at:
              new Date().toISOString(),
          })
          .eq('id', privatePlayerNoteId)
          .eq('coach_id', user.id)
          .eq(
            'player_user_id',
            profilePlayer.id
          )
          .select(
            'id, note, updated_at'
          )
          .single()

        if (updateNoteError) {
          throw updateNoteError
        }

        savedNote = data
      } else {
        const {
          data,
          error: insertNoteError,
        } = await supabase
          .from('coach_player_notes')
          .insert({
            coach_id: user.id,
            player_user_id:
              profilePlayer.id,
            note: noteText,
            updated_at:
              new Date().toISOString(),
          })
          .select(
            'id, note, updated_at'
          )
          .single()

        if (insertNoteError) {
          throw insertNoteError
        }

        savedNote = data
      }

      const data = savedNote

      setPrivatePlayerNoteId(
        data?.id || null
      )
      setPrivatePlayerNote(
        data?.note || noteText
      )
      setPrivatePlayerNoteMessage(
        'Private note saved.'
      )
    } catch (saveNoteError) {
      console.error(
        'Save private coach note error:',
        saveNoteError
      )

      setPrivatePlayerNoteMessage(
        saveNoteError?.message ||
          'Unable to save the private coach note.'
      )
    } finally {
      setSavingPrivatePlayerNote(false)
    }
  }

  const openReportPlayer = player => {
    if (!player?.isRegistered || !player?.id) {
      setError(
        'Only registered player accounts can be reported from this page.'
      )
      return
    }

    clearMessages()
    setReportPlayer(player)
  }

  const submitPlayerReport = async ({ reason, details }) => {
    if (!user?.id || !reportPlayer?.id) return

    setSubmittingReport(true)
    setError('')

    try {
      const { error: reportError } = await supabase
        .from('user_reports')
        .insert({
          reporter_user_id: user.id,
          reported_user_id: reportPlayer.id,
          category: 'player',
          subject: reportPlayer.name,
          description: [
            `Reason: ${reason}`,
            `Details: ${details || 'No additional details provided.'}`,
          ].join('\n'),
          status: 'pending',
        })

      if (reportError) throw reportError

      const name = reportPlayer.name
      setReportPlayer(null)
      setSuccess(
        `Your report about ${name} was submitted for admin review.`
      )
    } catch (reportError) {
      console.error('Coach report player error:', reportError)
      setError(
        reportError.message ||
          'Unable to submit the player report.'
      )
    } finally {
      setSubmittingReport(false)
    }
  }

  const stopQrScanner = useCallback(async () => {
    if (scanCloseTimerRef.current) {
      window.clearTimeout(scanCloseTimerRef.current)
      scanCloseTimerRef.current = null
    }

    const scanner = qrScannerRef.current
    qrScannerRef.current = null

    if (scanner) {
      try {
        if (scanner.isScanning) await scanner.stop()
      } catch (scannerStopError) {
        console.warn('Unable to stop coach QR scanner:', scannerStopError)
      }

      try {
        await scanner.clear()
      } catch (scannerClearError) {
        console.warn('Unable to clear coach QR scanner:', scannerClearError)
      }
    }

    setCameraActive(false)
    setScannerStarting(false)
  }, [])

  const closeScanner = useCallback(async () => {
    await stopQrScanner()
    setShowScanner(false)
    setScanSuccess(false)
    setScanSuccessLabel('')
    setScanError('')
  }, [stopQrScanner])

  const processScannedValue = useCallback(
    async decodedText => {
      if (scanSuccess) return

      const rawValue = String(decodedText || '').trim()
      let verificationToken = ''

      if (rawValue.startsWith('SHUTTLETRACK_VERIFY_SKILL:')) {
        verificationToken = rawValue
          .slice('SHUTTLETRACK_VERIFY_SKILL:'.length)
          .trim()
      } else if (rawValue.includes('/verify-skill/')) {
        try {
          const parsedUrl = rawValue.startsWith('/')
            ? new URL(rawValue, window.location.origin)
            : new URL(rawValue)

          const parts = parsedUrl.pathname.split('/').filter(Boolean)
          const index = parts.findIndex(part => part === 'verify-skill')

          if (index >= 0) {
            verificationToken = parts[index + 1] || ''
          }
        } catch {
          const marker = '/verify-skill/'
          const index = rawValue.indexOf(marker)

          if (index >= 0) {
            verificationToken = rawValue
              .slice(index + marker.length)
              .split(/[?#/]/)[0]
              .trim()
          }
        }
      }

      if (verificationToken) {
        setScanError('')
        setScanSuccess(true)
        setScanSuccessLabel('Verification QR found')

        if (qrScannerRef.current?.isScanning) {
          try {
            await qrScannerRef.current.pause(true)
          } catch {}
        }

        scanCloseTimerRef.current = window.setTimeout(async () => {
          await stopQrScanner()
          setShowScanner(false)
          setScanSuccess(false)
          setScanSuccessLabel('')
          setScanError('')
          navigate(
            `/verify-skill/${encodeURIComponent(verificationToken)}`
          )
        }, 700)

        return
      }

      let scannedUserId = ''

      if (rawValue.startsWith('SHUTTLETRACK_PLAYER:')) {
        scannedUserId = rawValue
          .slice('SHUTTLETRACK_PLAYER:'.length)
          .trim()
      } else {
        try {
          const scannedUrl = rawValue.startsWith('/')
            ? new URL(rawValue, window.location.origin)
            : new URL(rawValue)

          const parts = scannedUrl.pathname.split('/').filter(Boolean)
          const index = parts.findIndex(
            part =>
              part === 'player' ||
              part === 'p' ||
              part === 'scan'
          )

          // Player QR codes use /players?player=<user-id>.
          // Also retain support for legacy /player/<id>, /p/<id>, and /scan/<id> URLs.
          scannedUserId =
            scannedUrl.searchParams.get('player') ||
            (index >= 0
              ? parts[index + 1] || ''
              : '')
        } catch {
          scannedUserId = ''
        }
      }

      if (!scannedUserId) {
        setScanError(
          'This is not a valid ShuttleTrack QR code. Scan a player QR or skill verification QR.'
        )
        return
      }

      const scannedPlayer = players.find(
        player =>
          String(player.id || '') === String(scannedUserId) ||
          String(player.profileId || '') === String(scannedUserId)
      )

      if (!scannedPlayer) {
        setScanError(
          'Player profile not found. The profile may be private, hidden, or unavailable.'
        )
        return
      }

      setScanError('')
      setScanSuccess(true)
      setScanSuccessLabel('Player found')
      setProfilePlayerId(scannedPlayer.id)

      if (qrScannerRef.current?.isScanning) {
        try {
          await qrScannerRef.current.pause(true)
        } catch {}
      }

      scanCloseTimerRef.current = window.setTimeout(
        async () => closeScanner(),
        900
      )
    },
    [
      closeScanner,
      navigate,
      players,
      scanSuccess,
      stopQrScanner,
    ]
  )

  const startQrScanner = useCallback(async () => {
    if (scannerStarting || cameraActive || scanSuccess) return

    setScanError('')

    try {
      await stopQrScanner()
      setScannerStarting(true)

      const reader = document.getElementById(
        'coach-shuttletrack-qr-reader'
      )

      if (!reader) {
        throw new Error(
          'Scanner area is not ready. Please reopen the scanner.'
        )
      }

      const scanner = new Html5Qrcode(
        'coach-shuttletrack-qr-reader',
        { verbose: false }
      )

      qrScannerRef.current = scanner

      let cameraConfig = { facingMode: 'environment' }

      try {
        const cameras = await Html5Qrcode.getCameras()

        if (cameras.length > 0) {
          const backCamera = cameras.find(camera =>
            /back|rear|environment/i.test(camera.label || '')
          )
          cameraConfig = backCamera?.id || cameras[0].id
        }
      } catch {}

      await scanner.start(
        cameraConfig,
        {
          fps: 10,
          qrbox: (width, height) => {
            const shortestSide = Math.min(
              Number(width) || 0,
              Number(height) || 0
            )

            const calculatedSize = Math.floor(shortestSide * 0.72)

            // html5-qrcode requires the QR box to be at least 50px.
            // Some mobile browsers briefly report a very small viewfinder
            // while the camera is starting, so always enforce a valid size.
            const size = Math.max(
              50,
              Math.min(
                calculatedSize > 0 ? calculatedSize : 220,
                shortestSide >= 50 ? shortestSide : 220
              )
            )

            return { width: size, height: size }
          },
          aspectRatio: 1,
        },
        processScannedValue,
        () => {}
      )

      setCameraActive(true)
    } catch (scannerError) {
      console.error('Failed to start coach QR scanner:', scannerError)
      setScanError(
        scannerError?.message ||
          'Camera could not start. Allow camera permission and try again.'
      )
      await stopQrScanner()
    } finally {
      setScannerStarting(false)
    }
  }, [
    cameraActive,
    processScannedValue,
    scanSuccess,
    scannerStarting,
    stopQrScanner,
  ])

  useEffect(() => {
    if (!showScanner) return undefined

    const timer = window.setTimeout(() => startQrScanner(), 150)
    return () => window.clearTimeout(timer)
  }, [showScanner, startQrScanner])

  useEffect(() => {
    return () => {
      if (scanCloseTimerRef.current) {
        window.clearTimeout(scanCloseTimerRef.current)
      }

      const scanner = qrScannerRef.current
      qrScannerRef.current = null

      if (scanner?.isScanning) {
        scanner.stop().catch(() => {})
      }
    }
  }, [])

  return (
    <div className={styles.coachReadablePage}>
      <style>{`
        /*
         * Desktop keeps the current two-column player + detail layout.
         * Mobile uses the existing profile modal instead, so users never
         * need to scroll through a long player list to see the selection.
         */
        @media (max-width: 768px) {
          .shuttleCoachPlayersQrGroup {
            flex: 0 0 auto !important;
            display: flex !important;
            align-items: center !important;
            justify-content: flex-start !important;
            flex-wrap: nowrap !important;
            max-width: 100%;
          }

          .shuttleCoachPlayersQrGroup > * {
            flex-shrink: 0 !important;
          }

          .shuttleCoachPlayersRequestActions {
            justify-content: flex-start !important;
            align-items: center !important;
            width: 100%;
          }
        }

        @media (max-width: 900px) {
          .coachSelectedPlayerDesktopPanel {
            display: none !important;
          }

          .coachAvailablePlayerRow {
            display: grid !important;
            grid-template-columns: 38px minmax(0, 1fr) !important;
            gap: 10px !important;
            padding: 12px !important;
            align-items: start !important;
          }

          .coachAvailablePlayerAvatar {
            grid-column: 1;
            grid-row: 1 / span 2;
          }

          .coachAvailablePlayerInfo {
            grid-column: 2;
            min-width: 0;
          }

          .coachAvailablePlayerActions {
            grid-column: 2;
            display: flex !important;
            align-items: center !important;
            justify-content: flex-start !important;
            gap: 7px !important;
            flex-wrap: wrap !important;
            margin-top: 4px;
          }

          .coachAvailablePlayerActions button,
          .coachAvailablePlayerActions span {
            flex: 0 0 auto;
          }

          .coachMyPlayerRow {
            display: grid !important;
            grid-template-columns: 42px minmax(0, 1fr) !important;
            gap: 10px !important;
            padding: 14px !important;
            align-items: start !important;
          }

          .coachMyPlayerAvatar {
            grid-column: 1;
            grid-row: 1 / span 2;
          }

          .coachMyPlayerInfo {
            grid-column: 2;
            min-width: 0;
          }

          .coachMyPlayerActions {
            grid-column: 2;
            display: flex !important;
            gap: 8px !important;
            flex-wrap: wrap !important;
            margin-top: 4px;
          }

          .coachMyPlayerActions button {
            min-height: 34px;
          }
        }

        @media (max-width: 520px) {
          .coachAvailablePlayerRow,
          .coachMyPlayerRow {
            border-radius: 12px !important;
          }

          .coachAvailablePlayerActions {
            justify-content: space-between !important;
          }

          .coachAvailablePlayerActions button {
            min-height: 32px;
            padding-left: 11px !important;
            padding-right: 11px !important;
          }

          .coachMyPlayerActions {
            width: 100%;
          }

          .coachMyPlayerActions button {
            flex: 1 1 120px;
          }
        }
      `}</style>

      <CoachPageHeader
        title="My Players"
        subtitle="Manage your players and write progress notes"
        showFindPlayer={false}
        rightAction={
          <div
            className="shuttleCoachPlayersQrGroup"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={() => setShowMyQr(true)}
              style={{ whiteSpace: 'nowrap' }}
            >
              My QR
            </button>

            <button
              type="button"
              className={styles.btnOutline}
              onClick={() => {
                setScanError('')
                setScanSuccess(false)
                setScanSuccessLabel('')
                setShowScanner(true)
              }}
              style={{ whiteSpace: 'nowrap' }}
            >
              Scan QR
            </button>

            <CoachNotificationBell
              supabase={supabase}
              mode="players"
              title="Player notifications"
            />
          </div>
        }
      />

      <div
        className="shuttleCoachPlayersRequestActions"
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 12,
        }}
      >
        <button
          type="button"
          className={
            pendingPlayers.length > 0
              ? styles.btnPrimary
              : styles.btnOutline
          }
          onClick={() => {
            setShowRequests(current => !current)
            setShowRequestHistory(false)
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            fontSize: 12,
          }}
        >
          Requests
          <span
            style={{
              minWidth: 20,
              height: 20,
              padding: '0 6px',
              borderRadius: 999,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background:
                pendingPlayers.length > 0
                  ? 'rgba(255,255,255,0.22)'
                  : '#EEF1F8',
              color:
                pendingPlayers.length > 0
                  ? '#FFFFFF'
                  : '#0D1B3E',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            {pendingPlayers.length}
          </span>
        </button>

        <button
          type="button"
          className={
            showRequestHistory
              ? styles.btnPrimary
              : styles.btnOutline
          }
          onClick={() => {
            setShowRequestHistory(current => !current)
            setShowRequests(false)
          }}
          style={{ fontSize: 12 }}
        >
          Request history
        </button>
      </div>

      <PlayerStats
        myPlayers={myPlayers}
        pendingPlayers={pendingPlayers}
        availablePlayers={availablePlayers}
        requestHistory={requestHistory}
      />

      {error && (
        <div
          className={styles.card}
          style={{
            marginBottom: 12,
            padding: '12px 14px',
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#B91C1C',
          }}
        >
          {error}
        </div>
      )}

      {success && (
        <div
          className={styles.card}
          style={{
            marginBottom: 12,
            padding: '12px 14px',
            background: '#ECFDF5',
            border: '1px solid #A7F3D0',
            color: '#047857',
          }}
        >
          {success}
        </div>
      )}

      {loading ? (
        showLoader ? (
          <div className={styles.card}>
            <Loader text="Loading players..." />
          </div>
        ) : null
      ) : (
        <>
          {showRequests && pendingPlayers.length > 0 && (
            <div ref={incomingRequestsRef} className={styles.card} style={{ marginBottom: 14, scrollMarginTop: 24 }}>
              <div className={styles.cardTitle} style={{ marginBottom: 12 }}>
                Player requests ({pendingPlayers.length})
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                {pendingPlayers.map(player => (
                  <div
                    key={player.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: 12,
                      background: '#F7F9FF',
                      border: String(searchParams.get('requestPlayer') || '') === String(player.id) ? '2px solid #1A5FFF' : '2px solid transparent',
                      borderRadius: 10,
                    }}
                  >
                    <ProfileAvatar player={player} size={38} />

                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: '#0D1B3E',
                        }}
                      >
                        {player.name}
                      </div>

                      <div
                        style={{
                          fontSize: 11,
                          color: '#8892A4',
                          marginTop: 2,
                        }}
                      >
                        {player.category} • {player.state || 'No state'}
                      </div>
                      {player.relationshipMessage && (
                        <div style={{ marginTop: 8, padding: 10, background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 8, color: '#0D1B3E', fontSize: 12, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                          <strong>Message:</strong> {player.relationshipMessage}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      onClick={() => setProfilePlayerId(player.id)}
                      style={{ fontSize: 11 }}
                    >
                      View profile
                    </button>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      disabled={savingId === player.id}
                      onClick={() => handleDeclineRequest(player)}
                      style={{ fontSize: 11 }}
                    >
                      Decline
                    </button>

                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={savingId === player.id}
                      onClick={() => handleAcceptRequest(player)}
                      style={{ fontSize: 11 }}
                    >
                      {savingId === player.id ? 'Saving...' : 'Accept'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showRequests && pendingPlayers.length === 0 && (
            <div
              ref={incomingRequestsRef}
              className={styles.card}
              style={{
                marginBottom: 14,
                padding: 18,
                textAlign: 'center',
                color: '#8892A4',
              }}
            >
              No incoming player requests.
            </div>
          )}

          {showRequests && outgoingRequests.length > 0 && (
            <div className={styles.card} style={{ marginBottom: 14 }}>
              <div className={styles.cardTitle} style={{ marginBottom: 12 }}>
                Requests sent ({outgoingRequests.length})
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                {outgoingRequests.map(player => (
                  <div
                    key={player.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: 12,
                      background: '#F7F9FF',
                      borderRadius: 10,
                    }}
                  >
                    <ProfileAvatar player={player} size={38} />

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: '#0D1B3E',
                        }}
                      >
                        {player.name}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: '#8892A4',
                          marginTop: 2,
                        }}
                      >
                        Awaiting player response
                      </div>
                    </div>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      onClick={() => setProfilePlayerId(player.id)}
                      style={{ fontSize: 11 }}
                    >
                      View profile
                    </button>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      disabled={savingId === player.id}
                      onClick={() => handleCancelOutgoingRequest(player)}
                      style={{
                        fontSize: 11,
                        color: '#DC2626',
                        borderColor: '#FECACA',
                        background: '#FEF2F2',
                      }}
                    >
                      {savingId === player.id
                        ? 'Cancelling...'
                        : 'Cancel request'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showRequestHistory && (
            <div className={styles.card} style={{ marginBottom: 14 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                <div className={styles.cardTitle}>Request history</div>

                <button
                  type="button"
                  className={styles.btnOutline}
                  style={{ fontSize: 11 }}
                  onClick={() => setShowRequestHistory(false)}
                >
                  Close
                </button>
              </div>

              {requestHistory.length === 0 ? (
                <div
                  style={{
                    padding: '18px 0',
                    textAlign: 'center',
                    color: '#8892A4',
                    fontSize: 13,
                  }}
                >
                  No previous requests yet.
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {requestHistory.map(player => (
                    <div
                      key={`${player.relationshipId}-${player.id}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: 12,
                        background: '#F7F9FF',
                        borderRadius: 10,
                      }}
                    >
                      <ProfileAvatar player={player} size={38} />

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 7,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 700,
                              color: '#0D1B3E',
                            }}
                          >
                            {player.name}
                          </div>

                          <RequestHistoryBadge
                            status={player.relationshipStatus}
                          />
                        </div>

                        <div
                          style={{
                            fontSize: 11,
                            color: '#8892A4',
                            marginTop: 3,
                          }}
                        >
                          {player.category} • {player.state || 'No state'}
                        </div>

                        {player.relationshipMessage && (
                          <div
                            style={{
                              fontSize: 12,
                              color: '#0D1B3E',
                              marginTop: 6,
                              lineHeight: 1.5,
                              whiteSpace: 'pre-wrap',
                            }}
                          >
                            “{player.relationshipMessage}”
                          </div>
                        )}

                        <div
                          style={{
                            fontSize: 10,
                            color: '#8892A4',
                            marginTop: 5,
                          }}
                        >
                          Requested:{' '}
                          {formatRelationshipDate(
                            player.relationshipCreatedAt
                          )}
                          {player.relationshipRespondedAt && (
                            <>
                              {' '}• Responded:{' '}
                              {formatRelationshipDate(
                                player.relationshipRespondedAt
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        className={styles.btnOutline}
                        style={{ fontSize: 11 }}
                        onClick={() => setProfilePlayerId(player.id)}
                      >
                        View profile
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className={styles.g2}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div className={styles.card} style={{ padding: 16 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 10,
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: '#0D1B3E',
                    }}
                  >
                    Players ({searchablePlayers.length})
                  </div>

                  <button
                    type="button"
                    className={styles.btnOutline}
                    style={{ fontSize: 11 }}
                    onClick={() => setShowSearch(current => !current)}
                  >
                    {showSearch ? 'Hide list' : 'Show list'}
                  </button>
                </div>

                <input
                  className={styles.formInput}
                  placeholder="Search by name, club, state or category..."
                  value={playerSearch}
                  onChange={event =>
                    setPlayerSearch(event.target.value)
                  }
                />

                {showSearch && (
                  <div
                    style={{
                      marginTop: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      maxHeight: 430,
                      overflowY: 'auto',
                      paddingRight: 4,
                    }}
                  >
                    {searchResults.length === 0 && (
                      <div
                        style={{
                          fontSize: 12,
                          color: '#8892A4',
                          padding: '8px 0',
                        }}
                      >
                        No available players found.
                      </div>
                    )}

                    {searchResults.map(player => (
                      <div
                        key={player.id}
                        role="button"
                        tabIndex={0}
                        className="coachAvailablePlayerRow"
                        onClick={() => setProfilePlayerId(player.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '10px 12px',
                          background: 'var(--soft, #F7F9FF)',
                          borderRadius: 10,
                          cursor: 'pointer',
                        }}
                      >
                        <div className="coachAvailablePlayerAvatar">
                          <ProfileAvatar player={player} size={32} />
                        </div>

                        <div
                          className="coachAvailablePlayerInfo"
                          style={{ flex: 1, minWidth: 0 }}
                        >
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: '#0D1B3E',
                            }}
                          >
                            {player.name}
                          </div>

                          <div
                            style={{
                              fontSize: 11,
                              color: '#8892A4',
                            }}
                          >
                            {player.club} • {player.state || 'No state'}
                          </div>

                          <div
                            style={{
                              marginTop: 5,
                              display: 'flex',
                              gap: 4,
                              flexWrap: 'wrap',
                            }}
                          >
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: '#E8EFFE',
                                color: '#1A5FFF',
                                fontSize: 10,
                                fontWeight: 700,
                                lineHeight: 1.4,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {player.level}
                            </span>
                            <span
                              style={{
                                fontSize: 10,
                                background: 'rgba(136,146,164,.14)',
                                padding: '2px 8px',
                                borderRadius: 20,
                                fontWeight: 600,
                              }}
                            >
                              {player.style}
                            </span>
                          </div>
                        </div>

                        <div className="coachAvailablePlayerActions">
                          {player.hasActiveCoach ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '5px 10px',
                                minHeight: 30,
                                borderRadius: 999,
                                background: '#F3F4F6',
                                color: '#6B7280',
                                fontSize: 10,
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              Already has a coach
                            </span>
                          ) : (
                            player.isRegistered && (
                              <button
                                type="button"
                                className={styles.btnPrimary}
                                disabled={savingId === player.id}
                                onClick={event => {
                                  event.stopPropagation()
                                  handleAddPlayer(player)
                                }}
                                style={{
                                  fontSize: 11,
                                  padding: '5px 11px',
                                  minHeight: 30,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {savingId === player.id
                                  ? 'Sending...'
                                  : '+ Request'}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {showSearch && playerSearch && (
                  <button
                    type="button"
                    className={styles.btnOutline}
                    style={{
                      marginTop: 10,
                      fontSize: 12,
                      width: '100%',
                    }}
                    onClick={() => setPlayerSearch('')}
                  >
                    Clear search
                  </button>
                )}
              </div>

              {myPlayers.length === 0 && (
                <div
                  className={styles.card}
                  style={{
                    textAlign: 'center',
                    padding: 40,
                    color: '#8892A4',
                  }}
                >
                  No players assigned yet. Accept a request or add one
                  from Available Players.
                </div>
              )}

              {myPlayers.map(player => (
                <div
                  key={player.id}
                  className={`${styles.card} coachMyPlayerRow`}
                  onClick={() => handlePlayerCardClick(player)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 16px',
                    borderRadius: 14,
                    cursor: 'pointer',
                    background:
                      selectedPlayerId === player.id
                        ? 'rgba(26,95,255,.14)'
                        : undefined,
                    border:
                      selectedPlayerId === player.id
                        ? '2px solid #1A5FFF'
                        : undefined,
                  }}
                >
                  <div className="coachMyPlayerAvatar">
                    <ProfileAvatar player={player} size={40} />
                  </div>

                  <div
                    className="coachMyPlayerInfo"
                    style={{ flex: 1, minWidth: 0 }}
                  >
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                      }}
                    >
                      {player.name}
                    </div>

                    <div
                      style={{
                        fontSize: 11,
                        color: '#8892A4',
                        marginTop: 2,
                      }}
                    >
                      {player.club}
                    </div>

                    <div
                      style={{
                        marginTop: 5,
                        display: 'flex',
                        gap: 4,
                      }}
                    >
                      <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: '#E8EFFE',
                                color: '#1A5FFF',
                                fontSize: 10,
                                fontWeight: 700,
                                lineHeight: 1.4,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {player.level}
                            </span>
                      <span
                        style={{
                          fontSize: 10,
                          background: 'rgba(136,146,164,.14)',
                          padding: '2px 8px',
                          borderRadius: 20,
                          fontWeight: 600,
                        }}
                      >
                        {player.style}
                      </span>
                    </div>
                  </div>

                  <div className="coachMyPlayerActions">
                    <button
                      type="button"
                      disabled={savingId === player.id}
                      onClick={event => {
                        event.stopPropagation()
                        handleRemove(player)
                      }}
                      style={{
                        background: '#FEF2F2',
                        border: '1px solid #FEE2E2',
                        color: '#DC2626',
                        borderRadius: 8,
                        padding: '4px 10px',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="coachSelectedPlayerDesktopPanel">
              {!selectedPlayer ? (
                <div
                  className={styles.card}
                  style={{
                    height: 200,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#8892A4',
                  }}
                >
                  Select a player
                </div>
              ) : (
                <>
                  <div className={styles.card}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      marginBottom: 16,
                    }}
                  >
                    <ProfileAvatar player={selectedPlayer} size={44} />

                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          fontSize: 15,
                          fontWeight: 700,
                          color: '#0D1B3E',
                        }}
                      >
                        {selectedPlayer.name}
                      </div>

                      <div style={{ fontSize: 12, color: '#8892A4' }}>
                        {selectedPlayer.club}
                      </div>
                    </div>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      onClick={() =>
                        setProfilePlayerId(selectedPlayer.id)
                      }
                    >
                      View profile
                    </button>
                  </div>

                  <div className={styles.cardTitle}>Skill profile</div>
                  <PlayerRadarChart player={selectedPlayer} />
                </div>

                <div
                  className={styles.card}
                  style={{ marginTop: 12 }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      marginBottom: 10,
                    }}
                  >
                    <div>
                      <div className={styles.cardTitle}>
                        Private coach note
                      </div>
                      <div
                        style={{
                          marginTop: 3,
                          fontSize: 10,
                          color: '#8892A4',
                        }}
                      >
                        Only visible to this coach.
                      </div>
                    </div>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      onClick={() =>
                        setProfilePlayerId(selectedPlayer.id)
                      }
                      style={{ fontSize: 10 }}
                    >
                      {privatePlayerNote.trim()
                        ? 'Edit note'
                        : '+ Add note'}
                    </button>
                  </div>

                  {loadingPrivatePlayerNote ? (
                    <div
                      style={{
                        padding: '12px 0',
                        fontSize: 12,
                        color: '#8892A4',
                      }}
                    >
                      Loading private note...
                    </div>
                  ) : privatePlayerNote.trim() ? (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: 'var(--soft, #F7F9FF)',
                        border: '1px solid var(--line, #EEF1F8)',
                        color: 'var(--text, #0D1B3E)',
                        fontSize: 12,
                        lineHeight: 1.6,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {privatePlayerNote}
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: 'var(--soft, #F7F9FF)',
                        border: '1px dashed var(--line, #D8DEEA)',
                        color: '#8892A4',
                        fontSize: 12,
                      }}
                    >
                      No private note added yet.
                    </div>
                  )}
                </div>
                <CoachPlayerFitnessGoals player={selectedPlayer} />
                </>
              )}
            </div>
          </div>
        </>
      )}

      {profilePlayer && (
        <div
          onClick={() => setProfilePlayerId(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(13,27,62,.52)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            className={styles.card}
            onClick={event => event.stopPropagation()}
            style={{
              width: 'min(820px,100%)',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: 0,
            }}
          >
            <div
              style={{
                position: 'sticky',
                top: 0,
                zIndex: 2,
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '20px 22px 16px',
                borderBottom: '1px solid #EEF1F8',
                background: '#fff',
              }}
            >
              <ProfileAvatar player={profilePlayer} size={58} />

              <div style={{ flex: 1 }}>
                <div
                  style={{
                    fontSize: 19,
                    fontWeight: 700,
                    color: '#0D1B3E',
                  }}
                >
                  {profilePlayer.name}
                </div>

                <div
                  style={{
                    fontSize: 12,
                    color: '#8892A4',
                    marginTop: 3,
                  }}
                >
                  {profilePlayer.club} • {profilePlayer.state || 'No state'}
                </div>

                <div
                  style={{
                    display: 'flex',
                    gap: 5,
                    flexWrap: 'wrap',
                    marginTop: 7,
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '2px 8px',
                      borderRadius: 999,
                      background: '#E8EFFE',
                      color: '#1A5FFF',
                      fontSize: 10,
                      fontWeight: 700,
                      lineHeight: 1.4,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {profilePlayer.level}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      padding: '2px 8px',
                      borderRadius: 999,
                      fontWeight: 700,
                      background: '#F3F4F6',
                      color: '#6B7280',
                    }}
                  >
                    {profilePlayer.style}
                  </span>
                </div>
              </div>

              <button
                type="button"
                className={styles.btnOutline}
                onClick={() => setProfilePlayerId(null)}
              >
                Close
              </button>
            </div>

            <div
              style={{
                padding: 22,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div className={styles.card} style={{ padding: 18 }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3,minmax(0,1fr))',
                    gap: 10,
                    marginBottom: 18,
                  }}
                >
                  {[
                    ['Matches', profilePlayer.matches, '#0D1B3E'],
                    ['Win rate', `${profilePlayer.winRate}%`, '#1A5FFF'],
                    [
                      'Streak',
                      profilePlayer.streak,
                      String(profilePlayer.streak).startsWith('W')
                        ? '#00A878'
                        : '#DC2626',
                    ],
                  ].map(([label, value, color]) => (
                    <div
                      key={label}
                      style={{
                        padding: '11px 10px',
                        borderRadius: 11,
                        textAlign: 'center',
                        background: '#F6F8FF',
                      }}
                    >
                      <div style={{ fontSize: 10, color: '#8892A4' }}>
                        {label}
                      </div>
                      <div
                        style={{
                          marginTop: 2,
                          fontSize: 17,
                          fontWeight: 700,
                          color,
                        }}
                      >
                        {value}
                      </div>
                    </div>
                  ))}
                </div>

                <div
                  style={{
                    borderTop: '1px solid #EEF1F8',
                    paddingTop: 16,
                    marginBottom: 18,
                  }}
                >
                  <div className={styles.cardTitle}>Latest matches</div>

                  {profilePlayer.latestMatches?.length > 0 ? (
                    <div
                      style={{
                        marginTop: 10,
                        borderRadius: 12,
                        background: '#F6F8FF',
                        border: '1px solid #EEF1F8',
                        overflow: 'hidden',
                      }}
                    >
                      {profilePlayer.latestMatches.map((match, index) => {
                        const resultStyle =
                          getPlayerMatchResultStyle(match.result)
                        const opponent =
                          getPlayerMatchOpponent(match)
                        const score =
                          getPlayerMatchScore(match)

                        return (
                          <div
                            key={match.id || index}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 12,
                              padding: '11px 13px',
                              borderBottom:
                                index !==
                                profilePlayer.latestMatches.length - 1
                                  ? '1px solid #EEF1F8'
                                  : 'none',
                            }}
                          >
                            <div
                              style={{
                                flex: 1,
                                minWidth: 0,
                              }}
                            >
                              <div
                                style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: '#0D1B3E',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                vs {opponent}
                              </div>

                              <div
                                style={{
                                  marginTop: 3,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  flexWrap: 'wrap',
                                  fontSize: 10,
                                  color: '#8892A4',
                                }}
                              >
                                {match.match_type && (
                                  <>
                                    <span>{match.match_type}</span>
                                    <span>•</span>
                                  </>
                                )}
                                <span>
                                  {formatPlayerMatchDate(
                                    match.match_date
                                  )}
                                </span>
                              </div>
                            </div>

                            <div
                              style={{
                                flexShrink: 0,
                                fontSize: 12,
                                fontWeight: 700,
                                color: '#0D1B3E',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {score || '—'}
                            </div>

                            <span
                              style={{
                                flexShrink: 0,
                                minWidth: 50,
                                textAlign: 'center',
                                padding: '4px 8px',
                                borderRadius: 999,
                                background: resultStyle.background,
                                border: `1px solid ${resultStyle.border}`,
                                color: resultStyle.color,
                                fontSize: 9,
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {resultStyle.label}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div
                      style={{
                        marginTop: 10,
                        padding: 16,
                        borderRadius: 12,
                        background: '#F6F8FF',
                        border: '1px solid #EEF1F8',
                        color: '#8892A4',
                        fontSize: 12,
                        textAlign: 'center',
                      }}
                    >
                      No match records yet.
                    </div>
                  )}
                </div>

                <div
                  style={{
                    borderTop: '1px solid #EEF1F8',
                    paddingTop: 16,
                  }}
                >
                  <div className={styles.cardTitle}>Skill profile</div>

                  {Number(profilePlayer.verificationPlayerCount || 0) > 0 && (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        marginTop: 7,
                        padding: '3px 7px',
                        borderRadius: 999,
                        background: '#ECFDF5',
                        border: '1px solid #A7F3D0',
                        color: '#047857',
                        fontSize: 10,
                        fontWeight: 700,
                        lineHeight: 1.2,
                      }}
                    >
                      ✓ Verified by {profilePlayer.verificationPlayerCount}{' '}
                      player
                      {profilePlayer.verificationPlayerCount === 1 ? '' : 's'}
                    </div>
                  )}

                  {profilePlayer.assigned &&
                    profilePlayer.activeVerificationToken &&
                    !profilePlayer.verifiedByCurrentCoach && (
                      <button
                        type="button"
                        className={styles.btnOutline}
                        onClick={() =>
                          navigate(
                            `/verify-skill/${profilePlayer.activeVerificationToken}`
                          )
                        }
                        style={{
                          marginTop: 7,
                          marginLeft: 7,
                          padding: '3px 8px',
                          borderColor: '#AFC7FF',
                          color: '#1A5FFF',
                          fontSize: 10,
                          fontWeight: 700,
                          lineHeight: 1.2,
                        }}
                      >
                        Verify skills
                      </button>
                    )}

                  {profilePlayer.assigned &&
                    profilePlayer.activeVerificationToken &&
                    profilePlayer.verifiedByCurrentCoach && (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          marginTop: 7,
                          marginLeft: 7,
                          padding: '3px 7px',
                          borderRadius: 999,
                          background: '#F5F3FF',
                          border: '1px solid #DDD6FE',
                          color: '#6D28D9',
                          fontSize: 10,
                          fontWeight: 700,
                          lineHeight: 1.2,
                        }}
                      >
                        ✓ Verified by you
                      </div>
                    )}

                  <div style={{ marginTop: 12 }}>
                    <ProfileSkillBar
                      label="Smash"
                      value={profilePlayer.smash}
                    />
                    <ProfileSkillBar
                      label="Footwork"
                      value={profilePlayer.footwork}
                    />
                    <ProfileSkillBar
                      label="Defense"
                      value={profilePlayer.defense}
                    />
                    <ProfileSkillBar
                      label="Net play"
                      value={profilePlayer.netPlay}
                    />
                    <ProfileSkillBar
                      label="Drop shot"
                      value={profilePlayer.dropShot}
                      dim
                    />
                    <ProfileSkillBar
                      label="Serve"
                      value={profilePlayer.serve}
                      dim
                    />
                  </div>
                </div>
              </div>

              <div className={styles.card} style={{ padding: 18 }}>
                <div className={styles.cardTitle}>Player profile</div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2,minmax(0,1fr))',
                    gap: '14px 28px',
                    marginTop: 12,
                  }}
                >
                  <ProfileInfoItem
                    label="Style"
                    value={profilePlayer.style}
                  />
                  <ProfileInfoItem
                    label="Strength"
                    value={profilePlayer.setupStrength}
                  />
                  {profilePlayer.assigned && (
                    <ProfileInfoItem
                      label="Weakness"
                      value={profilePlayer.setupWeakness}
                    />
                  )}

                  <ProfileInfoItem
                    label="What player are you?"
                    value={
                      profilePlayer.setupPlayerType &&
                      profilePlayer.setupPlayerType !== 'Not specified'
                        ? String(profilePlayer.setupPlayerType)
                            .toLowerCase()
                            .includes('player')
                          ? profilePlayer.setupPlayerType
                          : `${profilePlayer.setupPlayerType} Player`
                        : 'Not specified'
                    }
                  />

                  {profilePlayer.assigned && (
                    <ProfileInfoItem
                      label="Endurance level"
                      value={
                        profilePlayer.enduranceLevel ||
                        'Not specified'
                      }
                    />
                  )}
                </div>

                {profilePlayer.assigned && (
                  <div
                    style={{
                      marginTop: 12,
                      padding: '9px 11px',
                      borderRadius: 10,
                      background: '#EFF6FF',
                      border: '1px solid #BFDBFE',
                      color: '#1D4ED8',
                      fontSize: 11,
                      lineHeight: 1.5,
                    }}
                  >
                    Weakness and endurance level are only shown here for players
                    connected to this coach.
                  </div>
                )}
              </div>

              <div className={styles.card} style={{ padding: 18 }}>
                <div className={styles.cardTitle}>About player</div>

                {profilePlayer.bio && (
                  <div
                    style={{
                      marginTop: 10,
                      marginBottom: 18,
                      fontSize: 13,
                      lineHeight: 1.7,
                      color: '#0D1B3E',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {profilePlayer.bio}
                  </div>
                )}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2,minmax(0,1fr))',
                    gap: '14px 28px',
                    marginTop: profilePlayer.bio ? 0 : 12,
                  }}
                >
                  <ProfileInfoItem
                    label="Category"
                    value={profilePlayer.category}
                  />
                  <ProfileInfoItem
                    label="Level"
                    value={profilePlayer.level}
                  />
                  <ProfileInfoItem
                    label="Playing style"
                    value={profilePlayer.style}
                  />
                  <ProfileInfoItem
                    label="Dominant hand"
                    value={profilePlayer.dominantHand}
                  />
                  <ProfileInfoItem
                    label="Club"
                    value={profilePlayer.club}
                  />
                  <ProfileInfoItem
                    label="State"
                    value={profilePlayer.state}
                  />

                  {profilePlayer.showGender &&
                    profilePlayer.gender && (
                      <ProfileInfoItem
                        label="Gender"
                        value={profilePlayer.gender}
                      />
                    )}

                  <ProfileInfoItem
                    label="Experience"
                    value={
                      profilePlayer.experienceYears !== null &&
                      profilePlayer.experienceYears !== undefined
                        ? `${profilePlayer.experienceYears} ${
                            profilePlayer.experienceYears === 1
                              ? 'year'
                              : 'years'
                          }`
                        : 'Not specified'
                    }
                  />
                  <ProfileInfoItem
                    label="Age"
                    value={profilePlayer.age}
                  />
                  <ProfileInfoItem
                    label="Height"
                    value={
                      profilePlayer.height
                        ? `${profilePlayer.height} cm`
                        : 'Not specified'
                    }
                  />
                  <ProfileInfoItem
                    label="Weight"
                    value={
                      profilePlayer.weight
                        ? `${profilePlayer.weight} kg`
                        : 'Not specified'
                    }
                  />
                </div>
              </div>

              {profilePlayer.assigned && (
                <div
                  className={styles.card}
                  style={{ padding: 18 }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent:
                        'space-between',
                      gap: 12,
                      marginBottom: 10,
                    }}
                  >
                    <div>
                      <div
                        className={styles.cardTitle}
                      >
                        Private coach note
                      </div>

                      <div
                        style={{
                          marginTop: 4,
                          fontSize: 11,
                          lineHeight: 1.5,
                          color: '#8892A4',
                        }}
                      >
                        Only visible to this coach.
                        The player cannot see this
                        note.
                      </div>
                    </div>

                    <span
                      style={{
                        flexShrink: 0,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: '#F5F3FF',
                        border:
                          '1px solid #DDD6FE',
                        color: '#6D28D9',
                        fontSize: 10,
                        fontWeight: 700,
                      }}
                    >
                      Private
                    </span>
                  </div>

                  {loadingPrivatePlayerNote ? (
                    <div
                      style={{
                        padding: '14px 0',
                        color: '#8892A4',
                        fontSize: 12,
                      }}
                    >
                      Loading private note...
                    </div>
                  ) : (
                    <>
                      <textarea
                        className={
                          styles.formInput
                        }
                        rows={5}
                        maxLength={1000}
                        value={privatePlayerNote}
                        onChange={event => {
                          setPrivatePlayerNote(
                            event.target.value
                          )
                          setPrivatePlayerNoteMessage(
                            ''
                          )
                        }}
                        placeholder="Write a private reminder about this player..."
                        disabled={
                          savingPrivatePlayerNote
                        }
                        style={{
                          width: '100%',
                          minHeight: 110,
                          resize: 'vertical',
                        }}
                      />

                      <div
                        style={{
                          marginTop: 9,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent:
                            'space-between',
                          gap: 10,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <span
                            style={{
                              fontSize: 11,
                              color: '#8892A4',
                            }}
                          >
                            {
                              privatePlayerNote
                                .length
                            }
                            /1000
                          </span>

                          {privatePlayerNoteMessage && (
                            <span
                              style={{
                                marginLeft: 10,
                                fontSize: 11,
                                color:
                                  privatePlayerNoteMessage.includes(
                                    'Unable'
                                  ) ||
                                  privatePlayerNoteMessage
                                    .toLowerCase()
                                    .includes('error')
                                    ? '#B91C1C'
                                    : '#047857',
                              }}
                            >
                              {
                                privatePlayerNoteMessage
                              }
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          className={
                            styles.btnPrimary
                          }
                          onClick={
                            savePrivatePlayerNote
                          }
                          disabled={
                            savingPrivatePlayerNote
                          }
                          style={{
                            fontSize: 11,
                          }}
                        >
                          {savingPrivatePlayerNote
                            ? 'Saving...'
                            : privatePlayerNote.trim()
                              ? 'Save Note'
                              : privatePlayerNoteId
                                ? 'Clear Note'
                                : 'Save Note'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
              {profilePlayer.assigned && <CoachPlayerFitnessGoals player={profilePlayer} />}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                {profilePlayer.isRegistered && (
                  <button
                    type="button"
                    className={styles.btnOutline}
                    disabled={submittingReport}
                    onClick={() => openReportPlayer(profilePlayer)}
                    style={{
                      color: '#DC2626',
                      borderColor: '#FECACA',
                      background: '#FFF7F7',
                    }}
                  >
                    Report player
                  </button>
                )}

                {profilePlayer.pending &&
                  profilePlayer.requestedBy === 'coach' && (
                    <button
                      type="button"
                      className={styles.btnOutline}
                      disabled={savingId === profilePlayer.id}
                      onClick={() =>
                        handleCancelOutgoingRequest(profilePlayer)
                      }
                      style={{
                        color: '#DC2626',
                        borderColor: '#FECACA',
                        background: '#FEF2F2',
                      }}
                    >
                      {savingId === profilePlayer.id
                        ? 'Cancelling...'
                        : 'Cancel request'}
                    </button>
                  )}

                {!profilePlayer.assigned &&
                  !profilePlayer.pending &&
                  profilePlayer.isRegistered &&
                  (profilePlayer.hasActiveCoach ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '8px 12px',
                        borderRadius: 999,
                        background: '#F3F4F6',
                        color: '#6B7280',
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      Already has a coach
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={savingId === profilePlayer.id}
                      onClick={() =>
                        handleAddPlayer(profilePlayer)
                      }
                    >
                      {savingId === profilePlayer.id
                        ? 'Sending...'
                        : '+ Send coaching request'}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}


      {showMyQr && (
        <div
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              setShowMyQr(false)
            }
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10055,
            background: 'rgba(13,27,62,.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <div
            className={styles.card}
            style={{
              width: 'min(420px,100%)',
              padding: 24,
              borderRadius: 20,
              textAlign: 'center',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 18,
                textAlign: 'left',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 20,
                    fontWeight: 700,
                    color: '#0D1B3E',
                  }}
                >
                  My Coach QR
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontSize: 12,
                    color: '#8892A4',
                    lineHeight: 1.5,
                  }}
                >
                  Let a ShuttleTrack player scan this code to view your coach
                  profile and send a coaching request.
                </div>
              </div>

              <button
                type="button"
                className={styles.btnOutline}
                aria-label="Close coach QR"
                onClick={() => setShowMyQr(false)}
              >
                ×
              </button>
            </div>

            {!user?.id ? (
              <div style={{ padding: 30, color: '#8892A4' }}>
                Loading your QR code...
              </div>
            ) : (
              <>
                <div
                  style={{
                    display: 'inline-block',
                    padding: 14,
                    background: '#FFFFFF',
                    border: '1px solid #EEF1F8',
                    borderRadius: 16,
                  }}
                >
                  <QRCodeCanvas
                    value={`${PUBLIC_APP_ORIGIN}/players?tab=coach&coach=${encodeURIComponent(
                      user.id
                    )}`}
                    size={240}
                    level="H"
                    includeMargin
                  />
                </div>

                <div
                  style={{
                    marginTop: 16,
                    fontSize: 12,
                    lineHeight: 1.6,
                    color: '#8892A4',
                  }}
                >
                  The QR contains only the ShuttleTrack coach identifier. It
                  does not contain the account password or private login
                  information.
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {showScanner && (
        <div
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              closeScanner()
            }
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10060,
            background: 'rgba(13,27,62,.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <div
            className={styles.card}
            style={{
              width: 'min(520px,100%)',
              padding: 20,
              borderRadius: 20,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 14,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 20,
                    fontWeight: 700,
                    color: '#0D1B3E',
                  }}
                >
                  Scan ShuttleTrack QR
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontSize: 12,
                    color: '#8892A4',
                  }}
                >
                  Scan a player QR or skill verification QR.
                </div>
              </div>

              <button
                type="button"
                className={styles.btnOutline}
                onClick={closeScanner}
              >
                ×
              </button>
            </div>

            <div
              style={{
                position: 'relative',
                overflow: 'hidden',
                borderRadius: 18,
                border: scanSuccess
                  ? '4px solid #16A34A'
                  : scanError
                    ? '3px solid #EF4444'
                    : '3px solid #D9E2F2',
                background: '#0F172A',
                minHeight: 300,
              }}
            >
              <div
                id="coach-shuttletrack-qr-reader"
                style={{
                  width: '100%',
                  minHeight: 300,
                  background: '#0F172A',
                }}
              />

              {!cameraActive &&
                !scannerStarting &&
                !scanSuccess && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 12,
                      color: '#fff',
                      background:
                        'linear-gradient(180deg,#172554,#0F172A)',
                    }}
                  >
                    <div style={{ fontSize: 38 }}>📷</div>
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={startQrScanner}
                    >
                      Start camera
                    </button>
                  </div>
                )}

              {scannerStarting && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fff',
                    background: 'rgba(15,23,42,.8)',
                    fontWeight: 700,
                  }}
                >
                  Starting camera...
                </div>
              )}

              {scanSuccess && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    background: 'rgba(240,253,244,.94)',
                    color: '#166534',
                    fontWeight: 700,
                  }}
                >
                  <div
                    style={{
                      width: 70,
                      height: 70,
                      borderRadius: 999,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: '#16A34A',
                      color: '#fff',
                      fontSize: 38,
                    }}
                  >
                    ✓
                  </div>
                  {scanSuccessLabel || 'QR found'}
                </div>
              )}
            </div>

            {scanError && (
              <div
                style={{
                  marginTop: 12,
                  padding: 12,
                  borderRadius: 11,
                  background: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#B91C1C',
                  fontSize: 12,
                }}
              >
                {scanError}
              </div>
            )}
          </div>
        </div>
      )}

      <ReportPlayerModal
        player={reportPlayer}
        submitting={submittingReport}
        onClose={() => {
          if (!submittingReport) setReportPlayer(null)
        }}
        onSubmit={submitPlayerReport}
      />
    </div>
  )
}