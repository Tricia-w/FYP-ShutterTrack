import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabaseClient'
import { calculateFitnessSummary } from '../../utils/fitnessScore'
import { calculateMatchStats } from '../../utils/matchStats'
import SkillRadarChart from '../Layout/SkillRadarChart'
import ExpensePieChart from '../Layout/ExpensesPie'
import styles from '../Layout/Pages.module.css'
import Loader from '../Loader/Loader'
import useLoadingDelay from '../Loader/LoadingDelay'

const SKILL_COLUMNS = [
  { name: 'Smash', column: 'smash' },
  { name: 'Defense', column: 'defense' },
  { name: 'Footwork', column: 'footwork' },
  { name: 'Drop shot', column: 'drop_shot' },
  { name: 'Net play', column: 'net_play' },
  { name: 'Serve', column: 'serve' },
]

const DEFAULT_SKILLS = SKILL_COLUMNS.map(skill => ({
  name: skill.name,
  val: 50,
  low: true,
}))

const EXPENSE_COLORS = ['#1A5FFF', '#00C48C', '#7C3AED', '#F59E0B', '#EF4444', '#8B5CF6']

const getGreeting = () => {
  const h = new Date().getHours()

  if (h < 12) return 'Good morning'

  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

const fmtDate = value => {
  if (!value) return '-'

  const date = new Date(value)
  
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

const fmtDateLong = value => {
  if (!value) return '-'

  const date = new Date(value)
  
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-MY', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

const formatRMNoDecimal = value => `RM ${Math.round(Number(value) || 0)}`

const getInitials = name =>
  (name || '-')
    .trim()
    .split(' ')
    .map(word => word[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

const getOpponentName = match => {
  const type = match.match_type || 'Singles'

  if (type === 'Singles') {
    return match.opponent_name || '-'
  }

  return [match.opponent_name, match.opponent_name2].filter(Boolean).join(' & ') || match.opponent_name || '-'
}

const getScore = match => [match.score1, match.score2, match.score3].filter(Boolean).join(', ')

const getCurrentMonthRange = () => {
  const now = new Date()

  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  }
}

const getLastMonthRange = () => {
  const now = new Date()

  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  
  const end = new Date(now.getFullYear(), now.getMonth(), 1)
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  }
}

const getMonthTitle = () => {
  const now = new Date()
  return now.toLocaleDateString('en-MY', {
    month: 'long',
    year: 'numeric',
  })
}

const getScheduleBadgeClass = type => {
  const lower = String(type || '').toLowerCase()

  if (lower.includes('competition')) return styles.badgeAmber

  if (lower.includes('friendly')) return styles.badgeGreen

  if (lower.includes('rest')) return styles.badgeGray

  if (lower.includes('recovery')) return styles.badgePurple
  
  if (lower.includes('training')) return styles.badgeBlue
  return styles.badgeBlue
}

const getNotificationIcon = type => {
  if (type === 'success') return '✅'

  if (type === 'warning') return '⚠️'

  if (type === 'danger') return '🔥'
  return '🔔'
}

const getNotificationBg = type => {
  if (type === 'success') return '#ECFDF5'

  if (type === 'warning') return '#FFFBEB'

  if (type === 'danger') return '#FEF2F2'
  return '#EFF6FF'
}

const getNotificationBorder = type => {
  if (type === 'success') return '#A7F3D0'

  if (type === 'warning') return '#FDE68A'

  if (type === 'danger') return '#FECACA'
  return '#BFDBFE'
}

const formatNotificationTime = value => {
  if (!value) return ''

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}


const getNotificationRoute = notification => {
  const rawUrl = String(notification?.action_url || '').trim()
  
  const type = String(notification?.source_type || notification?.type || '').trim().toLowerCase()
  // This app uses routes such as /players, /performance and /fitness.
  // Older notification triggers stored /player/... routes, so normalise them.

  if (rawUrl) {
    const withoutOrigin = rawUrl.replace(/^https?:\/\/[^/]+/i, '')

    const normalised = withoutOrigin.replace(/^\/player(?=\/|$)/i, '')

    if (normalised) {
      return normalised.startsWith('/') ? normalised : `/${normalised}`
    }
  }

  if (
    [
      'coach_request_received',
      'coach_request_accepted',
      'coach_request_declined',
      'coach_request_rejected',
      'coach_removed_player',
    ].includes(type)
  ) {
    return '/players?tab=coach'
  }

  if (
    [
      'partner_request_received',
      'partner_request_accepted',
      'partner_request_rejected',
      'partner_request_declined',
    ].includes(type)
  ) {
    return '/players?tab=partner'
  }

  return ''
}

export default function Dashboard() {
  const { user } = useAuth()

  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)

  const showLoader = useLoadingDelay(loading, 350)

  const [profile, setProfile] = useState(null)

  const [setup, setSetup] = useState(null)

  const [matches, setMatches] = useState([])

  const [skills, setSkills] = useState(DEFAULT_SKILLS)
  const [hasSkillData, setHasSkillData] = useState(false)

  const [coachSkills, setCoachSkills] = useState([])

  const [coachFeedback, setCoachFeedback] = useState('')

  const [expenses, setExpenses] = useState([])

  const [lastMonthExpenses, setLastMonthExpenses] = useState([])

  const [fitnessScore, setFitnessScore] = useState(0)

  const [hasFitnessData, setHasFitnessData] = useState(false)

  const [schedule, setSchedule] = useState([])

  const [notifications, setNotifications] = useState([])
  const [notificationLoadError, setNotificationLoadError] = useState('')
  const [incomingPartnerRequests, setIncomingPartnerRequests] = useState([])
  const [partnerRequestLoadError, setPartnerRequestLoadError] = useState('')
  const [respondingPartnerRequestId, setRespondingPartnerRequestId] = useState(null)
  const notificationFetchSequenceRef = useRef(0)

  const [showNotifications, setShowNotifications] = useState(false)

  // Dashboard QR scanner shares the existing Player and Skill Verification routes.
  const [showQrScanner, setShowQrScanner] = useState(false)
  const [qrError, setQrError] = useState('')
  const [qrStarting, setQrStarting] = useState(false)
  const qrScannerRef = useRef(null)
  const qrProcessingRef = useRef(false)

  const stopDashboardQrScanner = useCallback(async () => {
    const scanner = qrScannerRef.current
    qrScannerRef.current = null
    if (!scanner) return
    try {
      if (scanner.isScanning) await scanner.stop()
    } catch (error) {
      console.warn('Dashboard QR stop error:', error)
    }
    try {
      scanner.clear()
    } catch (error) {
      console.warn('Dashboard QR clear error:', error)
    }
  }, [])

  const closeDashboardQrScanner = useCallback(() => {
    setShowQrScanner(false)
    setQrError('')
    qrProcessingRef.current = false
    void stopDashboardQrScanner()
  }, [stopDashboardQrScanner])

  useEffect(() => {
    if (!showQrScanner) return undefined
    let cancelled = false
    const start = async () => {
      setQrStarting(true)
      setQrError('')
      try {
        const reader = document.getElementById('dashboard-shuttletrack-qr-reader')
        if (!reader) throw new Error('Scanner area is not ready.')
        const scanner = new Html5Qrcode('dashboard-shuttletrack-qr-reader', { verbose: false })
        qrScannerRef.current = scanner
        let camera = { facingMode: 'environment' }
        try {
          const cameras = await Html5Qrcode.getCameras()
          if (cameras.length) camera = cameras.find(item => /rear|back|environment/i.test(item.label || ''))?.id || cameras[0].id
        } catch (error) {
          console.warn('Camera list unavailable, using default camera:', error)
        }
        if (cancelled) return
        await scanner.start(camera, {
          fps: 10,
          qrbox: (width, height) => {
            const side = Math.max(50, Math.min(220, Math.floor(Math.min(width, height) * 0.72) || 220))
            return { width: side, height: side }
          },
        }, async scannedText => {
          if (qrProcessingRef.current || cancelled) return
          const raw = String(scannedText || '').trim()
          let target = ''
          if (raw.startsWith('SHUTTLETRACK_COACH:')) {
            const id = raw.slice('SHUTTLETRACK_COACH:'.length).trim()
            if (id) target = `/players?tab=coach&coach=${encodeURIComponent(id)}`
          } else if (raw.startsWith('SHUTTLETRACK_PLAYER:')) {
            const id = raw.slice('SHUTTLETRACK_PLAYER:'.length).trim()
            if (id) target = `/players?player=${encodeURIComponent(id)}`
          } else {
            try {
              const url = new URL(raw, window.location.origin)
              const parts = url.pathname.split('/').filter(Boolean)
              const skillIndex = parts.indexOf('verify-skill')
              if (skillIndex >= 0 && parts[skillIndex + 1]) {
                target = `/verify-skill/${encodeURIComponent(decodeURIComponent(parts[skillIndex + 1]))}`
              } else {
                const coachId = url.searchParams.get('coach') || ''
                const playerId = url.searchParams.get('player') || ''
                if (coachId) {
                  target = `/players?tab=coach&coach=${encodeURIComponent(coachId)}`
                } else {
                  const playerIndex = parts.findIndex(item => ['player', 'p', 'scan'].includes(item))
                  const candidate = playerId || (playerIndex >= 0 ? parts[parts.length - 1] : '')
                  if (candidate) target = `/players?player=${encodeURIComponent(candidate)}`
                }
              }
            } catch (error) {
              console.warn('Unrecognised QR content:', error)
            }
          }
          if (!target) {
            setQrError('This is not a valid ShuttleTrack Player, Coach, or Skill Verification QR code.')
            return
          }
          qrProcessingRef.current = true
          setQrError('')
          await stopDashboardQrScanner()
          if (!cancelled) {
            setShowQrScanner(false)
            navigate(target)
          }
        }, () => {})
      } catch (error) {
        if (!cancelled) setQrError(error?.message || 'Could not start the camera. Check camera permission.')
      } finally {
        if (!cancelled) setQrStarting(false)
      }
    }
    const timer = window.setTimeout(start, 100)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      void stopDashboardQrScanner()
    }
  }, [showQrScanner, navigate, stopDashboardQrScanner])

  const getCurrentAuthUser = useCallback(async () => {
    if (user?.id) return user

    const { data } = await supabase.auth.getUser()
    return data?.user || null
  }, [user])

  const fetchNotifications = useCallback(async () => {
    // The dashboard has its own bell. Read from the signed-in Supabase account,
    // regardless of whether the shared Players notification bell is mounted.
    const sequence = ++notificationFetchSequenceRef.current
    const { data: authData, error: authError } = await supabase.auth.getUser()
    const authUser = authData?.user

    if (sequence !== notificationFetchSequenceRef.current) return
    if (authError || !authUser?.id) {
      setIncomingPartnerRequests([])
      setNotifications([])
      setNotificationLoadError(authError?.message || 'Please log in to view notifications.')
      return
    }

    // Keep history visible, even if newer schedule and training notifications
    // pushed an older accepted/declined partner request below the first 8.
    const [notificationResult, partnerRequestResult] = await Promise.all([
      supabase.from('notifications')
        .select('*')
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: false })
        .limit(100),
      supabase.from('player_partner_requests')
        .select('id, requester_user_id, requester_name, recipient_user_id, message, created_at, status')
        .eq('recipient_user_id', authUser.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false }),
    ])
    const { data, error } = notificationResult

    if (sequence !== notificationFetchSequenceRef.current) return
    if (error) {
      console.error('Dashboard notification load error:', error)
      setNotificationLoadError(error.message || 'Could not load notifications.')
      return
    }

    setNotificationLoadError('')
    setNotifications(data || [])
    if (partnerRequestResult.error) {
      console.error('Dashboard incoming partner requests error:', partnerRequestResult.error)
      setPartnerRequestLoadError(partnerRequestResult.error.message || 'Unable to load partner requests.')
    } else {
      setPartnerRequestLoadError('')
      setIncomingPartnerRequests(partnerRequestResult.data || [])
    }
  }, [])

  // Respond using the same pending request row that the Players page reads.
  const respondToDashboardPartnerRequest = async (request, nextStatus) => {
    if (respondingPartnerRequestId) return
    const { data: authData } = await supabase.auth.getUser()
    const uid = authData?.user?.id
    if (!uid) {
      setPartnerRequestLoadError('Please log in again to respond.')
      return
    }
    setRespondingPartnerRequestId(request.id)
    setPartnerRequestLoadError('')
    try {
      const { data, error } = await supabase.from('player_partner_requests')
        .update({ status: nextStatus, responded_at: new Date().toISOString() })
        .eq('id', request.id)
        .eq('recipient_user_id', uid)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) throw new Error('The request has already been handled. Refresh to see its latest status.')
      setIncomingPartnerRequests(current => current.filter(item => item.id !== request.id))
      await fetchNotifications()
    } catch (error) {
      console.error('Dashboard partner request response failed:', error)
      setPartnerRequestLoadError(error?.message || 'Could not update the request.')
      await fetchNotifications()
    } finally {
      setRespondingPartnerRequestId(null)
    }
  }

  const markNotificationRead = async id => {
    const authUser = await getCurrentAuthUser()
    
    if (!authUser) return
    setNotifications(prev =>
      prev.map(item =>
        item.id === id ? { ...item, is_read: true } : item
      )
    )

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('user_id', authUser.id)

    if (error) {
      console.log('Mark notification read error:', error)
      fetchNotifications()
    }
  }

  const deleteNotification = async (e, id) => {
    e.stopPropagation()

    const authUser = await getCurrentAuthUser()
    
    if (!authUser) return
    setNotifications(prev => prev.filter(item => item.id !== id))

    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('id', id)
      .eq('user_id', authUser.id)

    if (error) {
      console.log('Delete notification error:', error)
      fetchNotifications()
    }
  }

  const clearAllNotifications = async e => {
    e.stopPropagation()

    const authUser = await getCurrentAuthUser()
    
    if (!authUser) return
    setNotifications([])

    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('user_id', authUser.id)

    if (error) {
      console.log('Clear notifications error:', error)
      fetchNotifications()
    }
  }

  const markAllNotificationsRead = async e => {
    e.stopPropagation()

    const authUser = await getCurrentAuthUser()
    
    if (!authUser) return
    setNotifications(prev =>
      prev.map(item => ({
        ...item,
        is_read: true,
      }))
    )

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', authUser.id)

    if (error) {
      console.log('Mark all notifications read error:', error)
      fetchNotifications()
    }
  }

  useEffect(() => {
    fetchNotifications()
  }, [fetchNotifications, user?.id])

  // Realtime can miss changes after sleep, network loss, or browser throttling.
  // Recheck when returning to the app, and periodically while the tab is active.
  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void fetchNotifications()
    }
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    const intervalId = window.setInterval(refreshWhenVisible, 30000)
    return () => {
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.clearInterval(intervalId)
    }
  }, [fetchNotifications])

  useEffect(() => {
    let cancelled = false
    let channel = null

    const subscribeToNotifications = async () => {
      const authUser = await getCurrentAuthUser()

      if (!authUser?.id || cancelled) return

      const channelName = `player-notifications-${authUser.id}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}`

      const nextChannel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${authUser.id}`,
          },
          () => {
            fetchNotifications()
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'player_partner_requests',
            filter: `recipient_user_id=eq.${authUser.id}`,
          },
          () => { void fetchNotifications() }
        )

      channel = nextChannel

      nextChannel.subscribe(status => {
        if (status === 'CHANNEL_ERROR') {
          console.error('Player notification realtime channel failed.')
        }
      })
    }

    subscribeToNotifications()

    return () => {
      cancelled = true

      if (channel) {
        supabase.removeChannel(channel)
        channel = null
      }
    }
  }, [getCurrentAuthUser, fetchNotifications])

  useEffect(() => {
    const closeNotifications = e => {
      if (!(e.target instanceof Element)) return

      if (!e.target.closest('.dashboard-notification-wrap')) {
        setShowNotifications(false)
      }
    }

    document.addEventListener('click', closeNotifications)

    return () => {
      document.removeEventListener('click', closeNotifications)
    }
  }, [])

  useEffect(() => {
    let mounted = true

    const loadDashboard = async () => {
      setLoading(true)

      try {
        const { data: authData, error: authError } = await supabase.auth.getUser()

        if (authError || !authData?.user) {
          setLoading(false)
          return
        }

        const authUser = authData.user

        const { start: monthStart, end: monthEnd } = getCurrentMonthRange()

        const { start: lastStart, end: lastEnd } = getLastMonthRange()

        const today = new Date().toISOString().slice(0, 10)

        const [
          appUserRes,
          profileRes,
          setupRes,
          expenseRes,
          lastExpenseRes,
          groupExpenseRes,
          fitnessTestsRes,
          fitnessRecoveryRes,
          fitnessInjuriesRes,
          scheduleRes,
          trainingLogsRes,
          coachAssignmentRes,
          coachSkillAssessmentRes,
        ] = await Promise.all([
          supabase
            .from('app_users')
            .select('*')
            .eq('user_id', authUser.id)
            .maybeSingle(),

          supabase
            .from('player_profiles')
            .select('*')
            .eq('user_id', authUser.id)
            .maybeSingle(),

          supabase
            .from('player_setup')
            .select('*')
            .eq('user_id', authUser.id)
            .maybeSingle(),

          supabase
            .from('expenses')
            .select('*')
            .eq('user_id', authUser.id)
            .gte('date', monthStart)
            .lt('date', monthEnd),

          supabase
            .from('expenses')
            .select('*')
            .eq('user_id', authUser.id)
            .gte('date', lastStart)
            .lt('date', lastEnd),

          // Use the same source of group shares as the Expense Tracker.
          // Include the previous and current months for the comparison card.
          supabase
            .from('group_expenses')
            .select('id,created_by,expense_date,category,title,creator_share,status,group_expense_participants(id,user_id,amount_owed,request_status)')
            .gte('expense_date', lastStart)
            .lt('expense_date', monthEnd),

          supabase
            .from('fitness_tests')
            .select('*')
            .eq('user_id', authUser.id)
            .order('test_date', { ascending: false })
            .order('created_at', { ascending: false }),

          supabase
            .from('fitness_recovery_logs')
            .select('*')
            .eq('user_id', authUser.id)
            .order('log_date', { ascending: false })
            .order('created_at', { ascending: false }),

          supabase
            .from('fitness_injuries')
            .select('*')
            .eq('user_id', authUser.id)
            .order('injury_date', { ascending: false })
            .order('created_at', { ascending: false }),

          supabase
            .from('player_schedule')
            .select('*')
            .eq('user_id', authUser.id)
            .order('event_date', { ascending: true })
            .order('event_time', { ascending: true }),

          supabase
            .from('fitness_training_logs')
            .select('*')
            .eq('user_id', authUser.id)
            .order('training_date', { ascending: true }),

          supabase
            .from('coach_training_session_players')
            .select('session_id, attendance_status')
            .eq('player_user_id', authUser.id),

          supabase
            .from('coach_player_assessments')
            .select('*')
            .eq('player_user_id', authUser.id)
            .order('updated_at', { ascending: false })
            .limit(1),
        ])

        const requestError = [
          appUserRes.error,
          profileRes.error,
          setupRes.error,
          expenseRes.error,
          lastExpenseRes.error,
          fitnessTestsRes.error,
          fitnessRecoveryRes.error,
          fitnessInjuriesRes.error,
          scheduleRes.error,
          trainingLogsRes.error,
          coachAssignmentRes.error,
        ].find(Boolean)

        if (requestError) throw requestError

        if (groupExpenseRes.error) {
          console.error('Dashboard group expenses load error:', groupExpenseRes.error)
        }

        if (coachSkillAssessmentRes.error) {
          console.error(
            'Coach skill assessment load error:',
            coachSkillAssessmentRes.error
          )
        }

        let currentProfile = profileRes.data

        if (!currentProfile) {
          const { data: createdProfile, error: createProfileError } = await supabase
            .from('player_profiles')
            .insert({
              user_id: authUser.id,
              display_name: appUserRes.data?.full_name || authUser.email?.split('@')[0] || 'Player',
              info_source: 'Self-reported',
            })
            .select('*')
            .single()

          if (createProfileError) throw createProfileError
          
          currentProfile = createdProfile
        }

        let matchRows = []
        let rating = null

        if (currentProfile?.id) {
          const [matchesRes, ratingRes] = await Promise.all([
            supabase
              .from('player_matches')
              .select('*')
              .eq('player_id', currentProfile.id)
              .order('match_date', { ascending: false })
              .order('created_at', { ascending: false }),
              
            supabase
              .from('player_skill_ratings')
              .select('*')
              .eq('player_id', currentProfile.id)
              .maybeSingle(),
          ])

          if (matchesRes.error) throw matchesRes.error
          
          if (ratingRes.error) throw ratingRes.error
          matchRows = matchesRes.data || []
          rating = ratingRes.data
        }

        if (!mounted) return

        setProfile(
          currentProfile || {
            display_name: appUserRes.data?.full_name || authUser.email?.split('@')[0] || 'Player',
            club: 'No club',
            state: '',
          }
        )

        setSetup(setupRes.data || null)
        setMatches(matchRows)
        // Merge personal expenses with group shares, without inserting
        // duplicate personal expense rows into public.expenses.
        const groupShares = (groupExpenseRes.data || []).flatMap(group => {
          if (group.status === 'cancelled') return []

          const ownsExpense = group.created_by === authUser.id
          const share = ownsExpense
            ? Number(group.creator_share || 0)
            : (group.group_expense_participants || [])
                .filter(participant =>
                  participant.user_id === authUser.id &&
                  participant.request_status === 'accepted'
                )
                .reduce((sum, participant) => sum + Number(participant.amount_owed || 0), 0)

          if (share <= 0) return []

          return [{
            id: `group-${group.id}`,
            date: group.expense_date,
            category: group.category || 'Other',
            description: `${group.title} · Group share`,
            amount: share,
          }]
        })

        const currentGroupShares = groupShares.filter(item =>
          item.date >= monthStart && item.date < monthEnd
        )
        const previousGroupShares = groupShares.filter(item =>
          item.date >= lastStart && item.date < lastEnd
        )

        setExpenses([...(expenseRes.data || []), ...currentGroupShares])
        setLastMonthExpenses([...(lastExpenseRes.data || []), ...previousGroupShares])

        const attendanceBySession = new Map(
          (coachAssignmentRes.data || []).map(item => [
            String(item.session_id),
            item.attendance_status || 'scheduled',
          ])
        )

        const fitnessScheduleRows = (scheduleRes.data || []).map(item => ({
          ...item,
          attendance_status: item.coach_session_id
            ? attendanceBySession.get(String(item.coach_session_id)) ||
              item.attendance_status ||
              'scheduled'
            : item.attendance_status || 'scheduled',
        }))

        // Keep Dashboard fitness score consistent with the Fitness page.
        // Coach-added fitness tests are shown separately on Fitness and
        // must not replace/influence the player's own fitness indicators.

        const playerFitnessTests =
          (fitnessTestsRes.data || []).filter(
            test => !Boolean(test.added_by_coach)
          )

        const fitnessSummary = calculateFitnessSummary({
          tests: playerFitnessTests,
          sessions: trainingLogsRes.data || [],
          recoveryLogs: fitnessRecoveryRes.data || [],
          injuries: fitnessInjuriesRes.data || [],
          scheduleList: fitnessScheduleRows,
        })

        setHasFitnessData(fitnessSummary.hasFitnessData)
        setFitnessScore(
          fitnessSummary.hasFitnessData
            ? fitnessSummary.fitnessScore
            : 0
        )

        const scheduleRows = (scheduleRes.data || [])
          .filter(item => item.event_date && item.event_date >= today)
          .map(item => ({
            id: `schedule-${item.id}`,
            date: item.event_date,
            time: item.event_time || '',
            title: item.title || item.schedule_type || 'Schedule',
            type: item.schedule_type || item.title || 'Schedule',
            location: item.location || '',
            source: 'schedule',
          }))

        const trainingRows = (trainingLogsRes.data || [])
          .filter(item => item.training_date && item.training_date >= today)
          .map(item => ({
            id: `training-${item.id}`,
            date: item.training_date,
            time: item.start_time || item.training_time || '',
            title:
              item.activity ||
              (item.intensity === 'Rest' ? 'Rest Day' : 'Training Log'),
            type:
              item.intensity === 'Rest' ? 'Rest Day' : 'Training Log',
            location: [item.duration, item.focus]
              .filter(Boolean)
              .join(' · '),
            source: 'training_log',
          }))

        const mergedSchedule = [...scheduleRows, ...trainingRows]
          .filter(item => item.date)
          .sort((a, b) => {
            const dateCompare = String(a.date).localeCompare(String(b.date))
          
            if (dateCompare !== 0) return dateCompare
            return String(a.time || '').localeCompare(String(b.time || ''))
          })
          .slice(0, 5)

        setSchedule(mergedSchedule)

        if (rating) {
          setHasSkillData(true)
          setSkills(
            SKILL_COLUMNS.map(skill => {
              const value = Number(rating[skill.column] ?? 50)

              return {
                name: skill.name,
                val: value,
                low: value < 75,
              }
            })
          )
        } else {
          setHasSkillData(false)
          setSkills(DEFAULT_SKILLS)
        }

        const latestCoachAssessment =
          coachSkillAssessmentRes.data?.[0] || null

        if (latestCoachAssessment) {
          setCoachSkills(
            SKILL_COLUMNS.map(skill => ({
              name: skill.name,
              val: Number(
                latestCoachAssessment[skill.column] ?? 0
              ),
            })).filter(skill => skill.val > 0)
          )

          setCoachFeedback(
            latestCoachAssessment.performance_comment ||
              latestCoachAssessment.skill_comment ||
              latestCoachAssessment.feedback ||
              ''
          )
        } else {
          setCoachSkills([])
          setCoachFeedback('')
        }
      } catch (error) {
        console.error('Dashboard load error:', error)
      } finally {
        if (mounted) {
          setLoading(false)
        }
      }
    }

    loadDashboard()

    return () => {
      mounted = false
    }
  }, [user?.id])

  const name = (profile?.display_name || user?.name || user?.email?.split('@')[0] || 'Player').split(' ')[0]

  const weakness = setup?.biggest_weakness || setup?.weakness || profile?.weakness || 'Not set'

  const clubText = profile?.club || profile?.state || 'No club set'

  // Pending requests are actionable even when their database notification is absent.
  const unreadCount = notifications.filter(n => !n.is_read).length + incomingPartnerRequests.length

  const stats = useMemo(
    () => calculateMatchStats(matches),
    [matches]
  )

  const currentMonthSpend = useMemo(
    () => expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [expenses]
  )

  const lastMonthSpend = useMemo(
    () => lastMonthExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [lastMonthExpenses]
  )

  const spendDifference = currentMonthSpend - lastMonthSpend

  const expenseBreakdown = useMemo(() => {
    const grouped = expenses.reduce((acc, item) => {
      const category = item.category || 'Other'
      acc[category] = (acc[category] || 0) + Number(item.amount || 0)

      return acc
    }, {})

    const total = Object.values(grouped).reduce((sum, val) => sum + val, 0)
    
    return Object.entries(grouped).map(([label, val], index) => ({
      label,
      val,
      pct: total ? Math.round((val / total) * 100) : 0,
      color: EXPENSE_COLORS[index % EXPENSE_COLORS.length],
    }))
  }, [expenses])

  const weakestSkill = useMemo(() => {
    if (!hasSkillData) return null

    const sorted = [...skills].sort((a, b) => a.val - b.val)
    return sorted[0] || null
  }, [skills, hasSkillData])

  if (loading && !showLoader) {
    return null
  }

  if (showLoader) {
    return (
      <div className={styles.card}>
        <Loader text="Loading dashboard..." />
      </div>
    )
  }

  return (
    <div className={styles.dashboardPage}>
      <div className={styles.pageHead}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 14,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div className={styles.pageTitle}>
              {getGreeting()}, {name}
            </div>

            <div className={styles.pageSub}>
              {fmtDateLong(new Date().toISOString())} · {clubText}
            </div>
          </div>

          <div
            className="dashboard-notification-wrap"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              position: 'relative',
            }}
          >
            <button
              type="button"
              className={styles.btnOutline}
              onClick={() => {
                qrProcessingRef.current = false
                setQrError('')
                setShowQrScanner(true)
              }}
              title="Scan Player, Coach, or Skill Verification QR"
              aria-label="Scan Player, Coach, or Skill Verification QR"
              style={{ width: 120, height: 36, minHeight: 36, padding: '0 12px', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              Scan QR
            </button>

            <button className={styles.btnPrimary} onClick={() => navigate('/performance')} style={{ width: 120, height: 36, minHeight: 36, padding: '0 12px', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, whiteSpace: 'nowrap', flexShrink: 0 }}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path
                  d="M7 1v12M1 7h12"
                  stroke="#00D99A"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              Log Match
            </button>

            <button
              onClick={e => {
                e.stopPropagation()
                setShowNotifications(prev => !prev)
                fetchNotifications()
              }}
              style={{
                width: 46,
                height: 46,
                boxSizing: 'border-box',
                flexShrink: 0,
                borderRadius: 14,
                border: '1px solid var(--line, #E2E8F0)',
                background: 'var(--card, #FFFFFF)',
                cursor: 'pointer',
                fontSize: 19,
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                boxShadow: '0 4px 14px rgba(0,0,0,0.04)',
                position: 'relative',
              }}
              title="Notifications"
            >
              🔔
              {unreadCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: -5,
                    right: -5,
                    background: '#EF4444',
                    color: '#FFFFFF',
                    borderRadius: 999,
                    minWidth: 19,
                    height: 19,
                    fontSize: 10,
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 5px',
                  }}
                >
                  {unreadCount}
                </span>
              )}
            </button>
            {showNotifications && (
              <div
                onClick={e => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 56,
                  width: 430,
                  maxWidth: 'calc(100vw - 28px)',
                  maxHeight: 560,
                  overflowY: 'auto',
                  background: 'var(--card, #FFFFFF)',
                  border: '1px solid var(--line, #EEF1F8)',
                  borderRadius: 22,
                  boxShadow: '0 22px 55px rgba(13, 27, 62, 0.16)',
                  padding: 16,
                  zIndex: 999,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 12,
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      fontSize: 20,
                      fontWeight: 800,
                      color: 'var(--text, #0D1B3E)',
                    }}
                  >
                    Notifications
                  </div>

                  {notifications.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <button
                        onClick={markAllNotificationsRead}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#1A5FFF',
                          cursor: 'pointer',
                          fontSize: 13,
                          fontWeight: 800,
                          padding: 0,
                        }}
                      >
                        Mark read
                      </button>

                      <button
                        onClick={clearAllNotifications}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#EF4444',
                          cursor: 'pointer',
                          fontSize: 13,
                          fontWeight: 800,
                          padding: 0,
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {notificationLoadError ? (
                  <div role="alert" style={{ fontSize: 13, color: '#B91C1C', background: '#FEF2F2', padding: 14, borderRadius: 12 }}>
                    {notificationLoadError}
                    <button type="button" onClick={() => void fetchNotifications()} style={{ display: 'block', marginTop: 9, border: 'none', background: 'transparent', color: '#1A5FFF', cursor: 'pointer', fontWeight: 800 }}>Retry</button>
                  </div>
                ) : notifications.length === 0 && incomingPartnerRequests.length === 0 && !partnerRequestLoadError ? (
                  <div
                    style={{
                      fontSize: 13,
                      color: '#8892A4',
                      padding: 24,
                      textAlign: 'center',
                    }}
                  >
                    No notifications yet.
                  </div>
                ) : (
                  <>
                    {partnerRequestLoadError && (
                      <div role="alert" style={{ padding: 10, marginBottom: 10, borderRadius: 9, color: '#B91C1C', background: '#FEF2F2', fontSize: 12 }}>
                        {partnerRequestLoadError}
                      </div>
                    )}
                    {incomingPartnerRequests.map(request => (
                      <div key={`incoming-partner-${request.id}`} style={{ padding: 14, marginBottom: 12, borderRadius: 16, border: '1px solid #93B4F5', background: '#EFF6FF' }}>
                        <div style={{ color: '#0D1B3E', fontWeight: 800, fontSize: 14 }}>New partner request</div>
                        <div style={{ marginTop: 8, fontSize: 13, fontWeight: 700, color: '#0D1B3E' }}>{request.requester_name || 'A player'}</div>
                        <div style={{ marginTop: 3, fontSize: 12, color: '#64748B' }}>Sent you a partner request.</div>
                        {request.message && (
                          <div style={{ marginTop: 9, padding: 10, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', borderRadius: 10, background: '#FFFFFF', fontSize: 12, color: '#334155' }}>
                            {request.message}
                          </div>
                        )}
                        <div style={{ fontSize: 11, color: '#8892A4', marginTop: 8 }}>{formatNotificationTime(request.created_at)}</div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                          <button type="button" className={styles.btnOutline} onClick={() => { setShowNotifications(false); navigate(`/players?player=${encodeURIComponent(request.requester_user_id)}`) }}>View Profile</button>
                          <button type="button" className={styles.btnOutline} onClick={() => { setShowNotifications(false); navigate('/players?requests=partner') }}>Open Request</button>
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                          <button type="button" className={styles.btnOutline} disabled={Boolean(respondingPartnerRequestId)} onClick={() => void respondToDashboardPartnerRequest(request, 'rejected')} style={{ flex: 1, color: '#DC2626', borderColor: '#FECACA' }}>Decline</button>
                          <button type="button" className={styles.btnPrimary} disabled={Boolean(respondingPartnerRequestId)} onClick={() => void respondToDashboardPartnerRequest(request, 'accepted')} style={{ flex: 1 }}>{respondingPartnerRequestId === request.id ? 'Saving...' : 'Accept'}</button>
                        </div>
                      </div>
                    ))}
                    {notifications.filter(n => {
                      // A pending request already has a full card above. Avoid
                      // duplicating the same incoming event in this bell.
                      const source = String(n.source_type || n.type || '').toLowerCase()
                      if (source !== 'partner_request_received') return true
                      return !incomingPartnerRequests.some(request =>
                        String(n.source_id || '') === String(request.id) ||
                        (String(n.message || '').includes(`${request.requester_name || 'A player'} sent you a partner request.`) &&
                         Math.abs(new Date(n.created_at).getTime() - new Date(request.created_at).getTime()) < 120000)
                      )
                    }).map(n => (
                    <div
                      key={n.id}
                      onClick={async () => {
                        const targetRoute = getNotificationRoute(n)

                        await markNotificationRead(n.id)
                        setShowNotifications(false)

                        if (targetRoute) {
                          navigate(targetRoute)
                        }
                      }}
                      style={{
                        position: 'relative',
                        padding: '14px 44px 14px 14px',
                        borderRadius: 16,
                        cursor: getNotificationRoute(n)
                          ? 'pointer'
                          : 'default',
                        marginBottom: 12,
                        background: getNotificationBg(n.type),
                        border: `1px solid ${getNotificationBorder(n.type)}`,
                        opacity: n.is_read ? 0.68 : 1,
                      }}
                    >
                      <button
                        onClick={e => deleteNotification(e, n.id)}
                        style={{
                          position: 'absolute',
                          top: 9,
                          right: 9,
                          width: 26,
                          height: 26,
                          borderRadius: 9,
                          border: '1px solid rgba(239, 68, 68, 0.18)',
                          background: 'rgba(255, 255, 255, 0.8)',
                          color: '#EF4444',
                          cursor: 'pointer',
                          fontSize: 15,
                          fontWeight: 900,
                          lineHeight: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        title="Delete notification"
                      >
                        ×
                      </button>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          marginBottom: 6,
                        }}
                      >
                        <span style={{ fontSize: 18, lineHeight: 1 }}>
                          {getNotificationIcon(n.type)}
                        </span>

                        <div
                          style={{
                            fontSize: 15,
                            fontWeight: 800,
                            color: '#0D1B3E',
                            paddingRight: 4,
                          }}
                        >
                          {n.title}
                        </div>

                        {!n.is_read && (
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 999,
                              background: '#1A5FFF',
                              flexShrink: 0,
                            }}
                          />
                        )}
                      </div>

                      <div
                        style={{
                          fontSize: 13,
                          color: '#64748B',
                          lineHeight: 1.6,
                        }}
                      >
                        {n.message}
                      </div>

                      <div
                        style={{
                          fontSize: 11,
                          color: '#94A3B8',
                          marginTop: 9,
                        }}
                      >
                        {formatNotificationTime(n.created_at)}
                      </div>
                    </div>
                  ))}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {showQrScanner && (
        <div
          className={styles.modalOverlay}
          onClick={event => {
            if (event.target === event.currentTarget) closeDashboardQrScanner()
          }}
          style={{ zIndex: 9999 }}
        >
          <div className={styles.modal} style={{ width: 'min(100%, 520px)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>Scan ShuttleTrack QR</div>
              <button type="button" className={styles.modalClose} aria-label="Close QR scanner" onClick={closeDashboardQrScanner}>✕</button>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted, #8892A4)', marginBottom: 12 }}>
              Scan a Player QR, Coach QR, or Skill Verification QR.
            </div>
            <div id="dashboard-shuttletrack-qr-reader" style={{ width: '100%', minHeight: 240, borderRadius: 12, overflow: 'hidden', background: '#111827' }} />
            {qrStarting && <div style={{ fontSize: 13, marginTop: 10, color: 'var(--text-muted, #8892A4)' }}>Starting camera...</div>}
            {qrError && <div role="alert" style={{ marginTop: 12, color: '#DC2626', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: 12, fontSize: 13 }}>{qrError}</div>}
          </div>
        </div>
      )}

      <div className={styles.tip}>
        <strong>Training focus:</strong>{' '}
        {weakness !== 'Not set' ? (
          <>
            <strong style={{ color: '#1A5FFF' }}>{weakness}</strong> is currently
            recorded as an area for improvement. Review suitable drills or discuss
            this area with your coach.
          </>
        ) : weakestSkill ? (
          <>
            <strong style={{ color: '#1A5FFF' }}>{weakestSkill.name}</strong> is
            currently your lowest self-rated skill. Review your skill assessment
            and include suitable drills in training.
          </>
        ) : (
          'Complete your skill assessment to identify areas for improvement.'
        )}
      </div>

      <div className={styles.g4} style={{ marginBottom: 16 }}>
        <div
          className={styles.metricHighlight}
          role="button"
          tabIndex={0}
          onClick={() => navigate('/performance')}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              navigate('/performance')
            }
          }}
          style={{ cursor: 'pointer' }}
          aria-label="Open performance page for total matches"
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#FEF3C7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              marginBottom: 10,
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="#FACC15"
              aria-hidden="true"
            >
              <path d="m12 3 2.7 5.47 6.03.88-4.36 4.25 1.03 6-5.4-2.84L6.6 19.6l1.03-6-4.36-4.25 6.03-.88L12 3Z" />
            </svg>
          </div>

          <div
            className={styles.metricVal}
            style={{
              color: '#2563FF',
              WebkitTextFillColor: '#2563FF',
            }}
          >
            {stats.totalMatches}
          </div>

          <div
            className={styles.metricLbl}
            style={{
              color: '#D8E2F2',
              WebkitTextFillColor: '#D8E2F2',
            }}
          >
            Total matches
          </div>
        </div>

        <div
          className={styles.metric}
          role="button"
          tabIndex={0}
          onClick={() => navigate('/performance')}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              navigate('/performance')
            }
          }}
          style={{ cursor: 'pointer' }}
          aria-label="Open performance page for win rate"
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#DDF8EF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              marginBottom: 10,
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="m7 12 3 3 7-7"
                stroke="#00C48C"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <div
            className={styles.metricVal}
            style={{
              color: '#00C48C',
              WebkitTextFillColor: '#00C48C',
            }}
          >
            {stats.winRate}%
          </div>

          <div className={styles.metricLbl}>Win rate</div>

          <div
            className={styles.deltaUp}
            style={{
              color: '#00C48C',
              WebkitTextFillColor: '#00C48C',
            }}
          >
            {stats.wins}W {stats.losses}L
          </div>
        </div>

        <div
          className={styles.metric}
          role="button"
          tabIndex={0}
          onClick={() => navigate('/fitness')}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              navigate('/fitness')
            }
          }}
          style={{ cursor: 'pointer' }}
          aria-label="Open fitness page for fitness score"
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#E8EFFE',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              marginBottom: 10,
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 16 9 11l3 3 7-7"
                stroke="#1A5FFF"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M15 7h4v4"
                stroke="#1A5FFF"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <div
            className={styles.metricVal}
            style={{
              color: '#1A5FFF',
              WebkitTextFillColor: '#1A5FFF',
            }}
          >
            {fitnessScore}
          </div>

          <div className={styles.metricLbl}>Fitness score</div>

          <div
            className={
              !hasFitnessData
                ? styles.metricLbl
                : fitnessScore >= 70
                  ? styles.deltaUp
                  : fitnessScore >= 50
                    ? styles.metricLbl
                    : styles.deltaDown
            }

            style={{
              color: !hasFitnessData
                ? 'var(--text-muted, #8892A4)'
                : fitnessScore >= 70
                  ? '#00C48C'
                  : fitnessScore >= 50
                    ? '#F59E0B'
                    : '#EF4444',
              WebkitTextFillColor: !hasFitnessData
                ? 'var(--text-muted, #8892A4)'
                : fitnessScore >= 70
                  ? '#00C48C'
                  : fitnessScore >= 50
                    ? '#F59E0B'
                    : '#EF4444',
            }}
          >
            {!hasFitnessData
              ? 'No fitness data yet'
              : fitnessScore >= 70
                ? 'Good condition'
                : fitnessScore >= 50
                  ? 'Moderate'
                  : 'Needs improvement'}
          </div>
        </div>

        <div
          className={styles.metric}
          role="button"
          tabIndex={0}
          onClick={() => navigate('/expenses')}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              navigate('/expenses')
            }
          }}
          style={{ cursor: 'pointer' }}
          aria-label="Open expenses page for monthly spend"
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#FEF3C7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              marginBottom: 10,
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="4"
                y="7"
                width="16"
                height="10"
                rx="2"
                stroke="#F59E0B"
                strokeWidth="1.8"
              />
              <path
                d="M8 12h5"
                stroke="#F59E0B"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <div
            className={styles.metricVal}
            style={{
              color: '#F59E0B',
              WebkitTextFillColor: '#F59E0B',
            }}
          >
            {formatRMNoDecimal(currentMonthSpend)}
          </div>

          <div className={styles.metricLbl}>Monthly spend</div>

          <div
            className={
              spendDifference <= 0 ? styles.deltaUp : styles.deltaDown
            }

            style={{
              color: spendDifference <= 0 ? '#00C48C' : '#EF4444',
              WebkitTextFillColor:
                spendDifference <= 0 ? '#00C48C' : '#EF4444',
            }}
          >
            {spendDifference === 0
              ? 'Same as last month'
              : `${spendDifference > 0 ? '↑' : '↓'} RM ${Math.abs(
                  Math.round(spendDifference)
                )} vs last month`}
          </div>
        </div>
      </div>

      <div className={styles.g2} style={{ marginBottom: 16 }}>
        <div
          className={styles.card}
          role="button"
          tabIndex={0}
          onClick={() => navigate('/performance')}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              navigate('/performance')
            }
          }}
          style={{ cursor: 'pointer' }}
        >

          <div className={styles.cardTitle}>Recent Matches</div>
          {matches.length === 0 ? (
            <div
              style={{
                padding: '26px 0',
                textAlign: 'center',
                color: '#8892A4',
                fontSize: 13,
              }}
            >
              No matches logged yet.
            </div>
          ) : (
            matches.slice(0, 3).map(match => {
              const opponent = getOpponentName(match)

              const win = String(match.result || '').trim().toLowerCase() === 'win'

              return (
                <div key={match.id} className={styles.listRow}>
                  <div className={styles.av}>
                    {getInitials(opponent)}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>
                      {opponent}
                    </div>

                    <div style={{ fontSize: 11, color: '#8892A4' }}>
                      {match.match_type || 'Singles'} · {fmtDate(match.match_date)}
                    </div>
                  </div>

                  <span className={win ? styles.badgeGreen : styles.badgeRed}>
                    {match.result} {getScore(match)}
                  </span>
                </div>
              )
            })
          )}

          <div style={{ marginTop: 14 }}>
            <button
              className={styles.btnOutline}
              onClick={event => {
                event.stopPropagation()
                navigate('/performance')
              }}
            >
              View all matches →
            </button>
          </div>
        </div>

        <div
          className={styles.card}
          role="button"
          tabIndex={0}
          onClick={() => navigate('/performance')}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              navigate('/performance')
            }
          }}
          style={{ cursor: 'pointer' }}
        >
          <div className={styles.cardTitle}>Skill Overview</div>

          <div
            style={{
              display: 'flex',
              gap: 12,
              marginBottom: 12,
              flexWrap: 'wrap',
            }}
          >
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                color: '#8892A4',
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: '#1A5FFF',
                  display: 'inline-block',
                }}
              />
              Self-rating ≥75
            </span>

            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                color: '#8892A4',
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: '#F59E0B',
                  display: 'inline-block',
                }}
              />
              Self-rating below 75
            </span>

            {coachSkills.length > 0 && (
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11,
                  color: '#8892A4',
                }}
              >
                <span
                  style={{
                    width: 12,
                    height: 3,
                    borderRadius: 999,
                    background: '#7C3AED',
                    display: 'inline-block',
                  }}
                />
                Coach assessment
              </span>
            )}
          </div>

          <div className={styles.chartWrap}>
            {hasSkillData ? (
              <SkillRadarChart
                skills={skills}
                coachSkills={coachSkills}
              />
            ) : (
              <div
                style={{
                  minHeight: 230,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  color: '#8892A4',
                  fontSize: 13,
                  padding: 24,
                  boxSizing: 'border-box',
                }}
              >
                No skill assessment yet. Update your skills to view the radar chart.
              </div>
            )}
          </div>
          {coachFeedback && (
            <div
              style={{
                marginTop: 12,
                padding: '11px 13px',
                borderRadius: 12,
                background:
                  'color-mix(in srgb, #7C3AED 8%, var(--card, #FFFFFF))',
                border:
                  '1px solid color-mix(in srgb, #7C3AED 20%, var(--line, #EEF1F8))',
              }}
            >
              <div
                style={{
                  marginBottom: 5,
                  color: '#7C3AED',
                  fontSize: 10,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: 0.6,
                }}
              >
                Latest coach feedback
              </div>

              <div
                style={{
                  color: 'var(--text, #0D1B3E)',
                  fontSize: 12,
                  lineHeight: 1.55,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {coachFeedback}
              </div>
            </div>
          )}

          <div style={{ marginTop: 14 }}>
            <button
              className={styles.btnOutline}
              onClick={event => {
                event.stopPropagation()
                navigate('/performance')
              }}
            >
              Update skills →
            </button>
          </div>
        </div>
      </div>

      <div className={styles.g2}>
        <div
          className={styles.card}
          role="button"
          tabIndex={0}
          onClick={() => navigate('/expenses')}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              navigate('/expenses')
            }
          }}
          style={{ cursor: 'pointer' }}
        >
          <div className={styles.cardTitle}>
            Expense Breakdown — {getMonthTitle()}
          </div>

          {expenseBreakdown.length === 0 ? (
            <div
              style={{
                padding: '34px 0',
                textAlign: 'center',
                color: '#8892A4',
                fontSize: 13,
              }}
            >
              No expenses added this month.
            </div>
          ) : (
            <>
              <div className={styles.chartWrap}>
                <ExpensePieChart expenses={expenseBreakdown} />
              </div>

              <div
                style={{
                  marginTop: 16,
                  border: '1px solid var(--line, #EEF1F8)',
                  borderRadius: 12,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) 110px 80px',
                    gap: 10,
                    padding: '10px 14px',
                    background: 'var(--soft, #F6F8FF)',
                    borderBottom: '1px solid var(--line, #EEF1F8)',
                    fontSize: 10,
                    fontWeight: 800,
                    color: 'var(--text-muted, #8892A4)',
                    textTransform: 'uppercase',
                    letterSpacing: 0.5,
                  }}
                >
                  <div>Category</div>
                  <div style={{ textAlign: 'right' }}>Amount</div>
                  <div style={{ textAlign: 'right' }}>Share</div>
                </div>

                {expenseBreakdown.map((expense, index) => (
                  <div
                    key={expense.label}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(0, 1fr) 110px 80px',
                      gap: 10,
                      alignItems: 'center',
                      padding: '11px 14px',
                      borderBottom:
                        index < expenseBreakdown.length - 1
                          ? '1px solid var(--line, #EEF1F8)'
                          : 'none',
                      fontSize: 13,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: '50%',
                          background: expense.color,
                          flexShrink: 0,
                        }}
                      />

                      <span
                        style={{
                          color: 'var(--text, #0D1B3E)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {expense.label}
                      </span>
                    </div>

                    <div
                      style={{
                        textAlign: 'right',
                        fontWeight: 700,
                        color: 'var(--text, #0D1B3E)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      RM {Number(expense.val).toFixed(2)}
                    </div>

                    <div
                      style={{
                        textAlign: 'right',
                        fontWeight: 700,
                        color: '#1A5FFF',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {expense.pct}%
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <div style={{ marginTop: 14 }}>
            <button
              className={styles.btnOutline}
              onClick={event => {
                event.stopPropagation()
                navigate('/expenses')
              }}
            >
              View expenses →
            </button>
          </div>
        </div>

        <div
          className={styles.card}
          role="button"
          tabIndex={0}
          onClick={() => navigate('/fitness')}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              navigate('/fitness')
            }
          }}
          style={{ cursor: 'pointer' }}
        >
          <div className={styles.cardTitle}>Upcoming Schedule</div>
          {schedule.length === 0 ? (
            <div
              style={{
                padding: '34px 0',
                textAlign: 'center',
                color: '#8892A4',
                fontSize: 13,
              }}
            >
              No upcoming schedule yet.
            </div>
          ) : (
            schedule.map(item => {
              const date = new Date(`${item.date}T00:00:00`)

              const day = Number.isNaN(date.getTime()) ? '-' : date.getDate()

              const month = Number.isNaN(date.getTime())
                ? '-'
                : date.toLocaleDateString('en-MY', { month: 'short' }).toUpperCase()

              const type = item.type || item.title || 'Schedule'

              const time = item.time
                ? item.time.slice(0, 5)
                : item.source === 'training_log'
                  ? 'Training log'
                  : 'No time'

              const place =
                item.location ||
                (item.source === 'training_log' ? 'Completed training record' : 'No venue')

              return (
                <div key={item.id} className={styles.listRow}>
                  <div
                    style={{
                      width: 42,
                      textAlign: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 800,
                        color: '#1A5FFF',
                        fontSize: 22,
                        lineHeight: 1,
                      }}
                    >
                      {day}

                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        color: '#8892A4',
                        fontWeight: 700,
                      }}
                    >
                      {month}
                    </div>
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>
                      {type}
                    </div>

                    <div style={{ fontSize: 11, color: '#8892A4' }}>
                      {time} · {place}
                    </div>
                  </div>

                  <span className={getScheduleBadgeClass(type)}>
                    {type}
                  </span>
                </div>
              )
            })
          )}

          <div style={{ marginTop: 14 }}>
            <button
              className={styles.btnOutline}
              onClick={event => {
                event.stopPropagation()
                navigate('/fitness')
              }}
            >
              View schedule →
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}