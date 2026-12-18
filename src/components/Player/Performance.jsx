import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
//import { useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { QRCodeCanvas } from 'qrcode.react'
import NotificationBell from '../Notifications/NotificationBell'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabaseClient'
import { calculateMatchStats } from '../../utils/matchStats'
import styles from '../Layout/Pages.module.css'
import Loader from '../Loader/Loader'
import useLoadingDelay from '../Loader/LoadingDelay'

const C = {
  text: 'var(--text, #0D1B3E)',
  muted: 'var(--text-muted, #8892A4)',
  card: 'var(--card, #FFFFFF)',
  soft: 'var(--soft, #F6F8FF)',
  line: 'var(--line, #EEF1F8)',
}

const SKILL_COLUMNS = [
  { name: 'Smash', column: 'smash' },
  { name: 'Defense', column: 'defense' },
  { name: 'Footwork', column: 'footwork' },
  { name: 'Drop shot', column: 'drop_shot' },
  { name: 'Net play', column: 'net_play' },
  { name: 'Serve', column: 'serve' },
]

const defaultSkills = SKILL_COLUMNS.map(skill => ({ ...skill, val: 0 }))

// Guidance for self-assessment only. Does not alter scores or verification.
const SKILL_RATING_LEVELS = [
  { max: 30, label: 'Beginner', description: 'Still learning the basic technique and finding it difficult to perform consistently.' },
  { max: 49, label: 'Developing', description: 'Can perform the basics, but timing, accuracy or control often need improvement.' },
  { max: 69, label: 'Intermediate', description: 'Can perform the skill in practice or matches, but consistency can improve.' },
  { max: 89, label: 'Proficient', description: 'Usually performs the skill confidently with good control.' },
  { max: 100, label: 'Advanced', description: 'Performs the skill consistently and effectively, including under match pressure.' },
]

const getSkillRatingLevel = value =>
  SKILL_RATING_LEVELS.find(level => Number(value) <= level.max) || SKILL_RATING_LEVELS[4]


// Lightweight, illustrative technique animations; no external media required.
const SKILL_DEMOS = {
  Smash: { description: 'A powerful overhead shot that travels steeply down into the opposite court.', cue: 'Reach high, strike in front of your body and follow through.', path: 'M110 35 Q190 65 302 170', arm: 'M75 86 L91 65 L110 35', angle: '-35;-35;58;58;-35' },
  Defense: { description: 'Returning an attacking shot, such as a smash, with a controlled block or lift.', cue: 'Keep your knees bent and racket in front of your body.', path: 'M300 35 L115 112 Q205 25 302 145', arm: 'M75 86 L94 103 L115 112', angle: '-15;-15;-40;-40;-15' },
  Footwork: { description: 'Moving efficiently around the court and recovering to a ready position.', cue: 'Split step, move to the shuttle, then recover toward your base.', path: '' },
  'Drop shot': { description: 'A soft overhead shot from the rear court that lands just beyond the net.', cue: 'Use overhead preparation and reduce the pace at contact.', path: 'M110 35 Q160 25 183 170', arm: 'M75 86 L91 65 L110 35', angle: '-30;-30;25;25;-30' },
  'Net play': { description: 'A delicate shot played close to the net that tumbles or falls just across it.', cue: 'Take the shuttle early with a relaxed grip and gentle racket touch.', path: 'M148 91 Q174 48 198 170', arm: 'M75 86 L94 91 L113 91', angle: '-12;-12;12;12;-12' },
  Serve: { description: 'The opening shot of a rally, played underhand into the diagonally opposite service court.', cue: 'Use a smooth controlled swing and aim into the correct service box.', path: 'M110 122 Q191 24 273 170', arm: 'M75 86 L91 104 L110 122', angle: '25;25;-35;-35;25' },
}

// Each pose contains head, shoulder, hip, free elbow/hand, racket elbow/hand,
// both knees/feet and racket head. Interpolation keeps every limb connected.
const techniquePose = (head, shoulder, hip, freeElbow, freeHand, elbow, hand, kneeA, footA, kneeB, footB, racket) =>
  [head, shoulder, hip, freeElbow, freeHand, elbow, hand, kneeA, footA, kneeB, footB, racket]

const readyPose = techniquePose([77,65],[80,84],[83,119],[64,99],[52,105],[98,100],[115,94],[63,142],[56,169],[105,141],[119,169],[132,76])
const loadPose = techniquePose([69,72],[72,91],[78,125],[91,76],[107,56],[51,78],[47,57],[53,146],[46,169],[104,145],[113,169],[39,37])
const jumpPose = techniquePose([79,48],[80,67],[85,102],[100,53],[116,36],[60,53],[62,36],[63,123],[56,145],[105,119],[103,142],[76,14])
const smashContact = techniquePose([91,47],[91,66],[82,101],[73,83],[58,97],[103,46],[119,28],[66,122],[54,143],[104,119],[112,143],[138,15])
const followPose = techniquePose([100,71],[97,90],[88,123],[74,103],[62,113],[112,106],[123,127],[70,145],[58,169],[110,144],[127,169],[134,147])
const crouchPose = techniquePose([80,84],[82,103],[77,132],[64,112],[52,123],[102,114],[120,110],[53,148],[42,169],[104,144],[122,169],[140,99])
const blockPose = techniquePose([91,80],[93,98],[81,129],[70,110],[57,123],[113,104],[130,103],[56,147],[43,169],[111,145],[132,169],[152,91])
const dropContact = techniquePose([82,57],[82,76],[80,115],[65,83],[55,103],[94,53],[109,34],[60,143],[50,169],[100,143],[111,169],[128,20])
const netReady = techniquePose([113,66],[116,85],[111,119],[98,100],[84,108],[130,96],[143,91],[92,144],[83,169],[130,143],[144,169],[158,76])
const netLunge = techniquePose([132,81],[130,99],[109,128],[104,111],[86,119],[146,100],[161,93],[83,148],[66,169],[146,143],[152,169],[182,82])
const netTouch = techniquePose([133,80],[131,98],[110,128],[104,111],[86,119],[147,99],[160,89],[83,148],[66,169],[146,143],[152,169],[182,75])
const serveReady = techniquePose([87,65],[88,84],[85,120],[107,102],[122,119],[71,105],[65,123],[66,144],[60,169],[104,145],[113,169],[53,142])
const serveContact = techniquePose([89,65],[90,84],[87,120],[108,99],[116,112],[96,108],[112,124],[68,144],[60,169],[106,144],[115,169],[135,122])
const serveFollow = techniquePose([93,64],[94,83],[90,119],[78,100],[66,115],[111,91],[127,82],[70,145],[60,169],[109,144],[118,169],[145,65])
const shiftPose = (pose, x, y = 0) => pose.map(([px, py]) => [px + x, py + y])
const mirrorTechniquePose = (pose, axis) => pose.map(([x, y]) => [2 * axis - x, y])
const stepPose = techniquePose([86,64],[86,83],[83,119],[68,97],[55,103],[101,94],[113,88],[65,139],[48,157],[108,138],[128,169],[131,72])
const oppositeStep = techniquePose([86,61],[86,80],[84,115],[76,95],[63,108],[101,93],[115,90],[105,140],[123,157],[61,137],[47,169],[131,73])

const TECHNIQUE_MOTION = {
  Smash: { duration: 3400, poses: [[0,readyPose],[.18,loadPose],[.32,jumpPose],[.43,smashContact],[.62,followPose],[.82,crouchPose],[1,readyPose]], shuttle: [[0, [260,22]],[.43,[138,15]],[.64,[306,168]],[.88,[306,168]]], flight:'M138 15 Q205 65 306 168', contact:.43, phases:[[0,'Ready'],[.18,'Load and jump'],[.43,'Overhead contact'],[.62,'Land and recover']] },
  Defense: { duration: 3200, poses:[[0,readyPose],[.2,crouchPose],[.4,blockPose],[.55,shiftPose(blockPose,0,-8)],[.76,crouchPose],[1,readyPose]], shuttle:[[0,[310,26]],[.4,[152,91]],[.68,[248,61]],[.88,[308,168]]], flight:'M310 26 L152 91 Q234 7 308 168', contact:.4, phases:[[0,'Ready'],[.2,'Lower your stance'],[.4,'Block the smash'],[.76,'Recover']] },
  'Drop shot': { duration: 3600, poses:[[0,readyPose],[.2,loadPose],[.4,dropContact],[.58,followPose],[.8,crouchPose],[1,readyPose]], shuttle:[[0,[244,20]],[.4,[128,20]],[.62,[204,65]],[.85,[218,168]]], flight:'M128 20 Q195 0 204 65 Q216 115 218 168', contact:.4, phases:[[0,'Ready'],[.2,'Overhead preparation'],[.4,'Soft contact'],[.58,'Follow through']] },
  'Net play': { duration: 3400, poses:[[0,readyPose],[.2,netReady],[.4,netLunge],[.49,netTouch],[.68,netLunge],[.85,netReady],[1,readyPose]], shuttle:[[0,[264,65]],[.49,[182,75]],[.65,[211,69]],[.85,[226,168]]], flight:'M182 75 Q215 56 226 168', contact:.49, phases:[[0,'Ready'],[.2,'Move toward net'],[.4,'Lunge and reach'],[.49,'Gentle touch'],[.68,'Push back and recover']] },
  Serve: { duration: 3400, poses:[[0,serveReady],[.22,serveReady],[.4,serveContact],[.62,serveFollow],[.82,readyPose],[1,serveReady]], shuttle:[[0,[122,119]],[.22,[122,119]],[.4,[135,122]],[.6,[202,71]],[.88,[260,168]]], flight:'M135 122 Q204 18 260 168', contact:.4, phases:[[0,'Prepare shuttle'],[.22,'Release and swing'],[.4,'Underhand contact'],[.62,'Follow through']] },
  Footwork: { duration: 5000, poses:[[0,shiftPose(readyPose,85)],[.1,shiftPose(crouchPose,85)],[.2,shiftPose(oppositeStep,25)],[.3,shiftPose(mirrorTechniquePose(netLunge,110),-35)],[.4,shiftPose(stepPose,35)],[.5,shiftPose(readyPose,85)],[.6,shiftPose(crouchPose,85)],[.7,shiftPose(stepPose,135)],[.8,shiftPose(netLunge,120)],[.9,shiftPose(oppositeStep,130)],[1,shiftPose(readyPose,85)]], phases:[[0,'Base position'],[.1,'Split step'],[.2,'Move left'],[.3,'Reach'],[.4,'Recover to base'],[.6,'Split step'],[.7,'Move right'],[.8,'Reach'],[.9,'Recover to base']] },
}

function blendTechniqueFrames(frames, time, blend) {
  const next = frames.findIndex(([t]) => t >= time)
  if (next <= 0) return frames[next === 0 ? 0 : frames.length - 1][1]
  const [a, start] = frames[next - 1]
  const [b, end] = frames[next]
  return blend(start, end, (time - a) / (b - a))
}
const blendTechniquePoint = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

function SkillTechniqueDemo({ name }) {
  const demo = SKILL_DEMOS[name]
  const motion = TECHNIQUE_MOTION[name]
  const [playing, setPlaying] = useState(() => typeof window === 'undefined' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [time, setTime] = useState(0)
  const elapsed = useRef(0)
  useEffect(() => {
    if (!playing) return undefined
    let frame, last
    const tick = now => {
      if (last !== undefined) elapsed.current = (elapsed.current + Math.min(now - last, 100)) % motion.duration
      last = now
      setTime(elapsed.current / motion.duration)
      frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [playing, motion.duration])
  const [head, shoulder, hip, freeElbow, freeHand, elbow, hand, kneeA, footA, kneeB, footB, racket] = blendTechniqueFrames(motion.poses, time, (a,b,t) => a.map((p,i) => blendTechniquePoint(p,b[i],t)))
  const shuttle = motion.shuttle && blendTechniqueFrames(motion.shuttle, time, blendTechniquePoint)
  const phase = motion.phases.reduce((label, [t, text]) => time >= t ? text : label, motion.phases[0][1])
  const color = 'var(--blue, #1A5FFF)'
  const line = (points, strokeWidth = 6, opacity = 1) => <polyline points={points.map(p => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" opacity={opacity}/>
  const angle = Math.atan2(racket[1]-hand[1], racket[0]-hand[0]) * 180 / Math.PI
  return (
    <div style={{ margin: '8px 0 12px', padding: 12, borderRadius: 12, border: `1px solid ${C.line}`, background: C.soft }}>
      <svg viewBox="0 0 340 200" role="img" aria-label={`${name}: full-body illustrative technique demonstration`} style={{display:'block',width:'100%',maxWidth:460,margin:'0 auto',height:'auto'}}>
        <rect x="4" y="4" width="332" height="192" rx="12" fill={C.card}/>
        <path d="M20 170H320" stroke={C.muted} strokeWidth="2"/>
        {name !== 'Footwork' ? <g stroke={C.muted} fill="none"><path d="M195 84V170 M200 84V170" strokeWidth="2"/><path d="M192 84H203" strokeWidth="3"/></g> : <g fill="none" stroke={C.muted} strokeDasharray="4 4"><path d="M48 170V178 M170 170V178 M295 170V178"/><path d="M55 180H285"/></g>}
        {motion.flight && time >= motion.contact && <path d={motion.flight} fill="none" stroke={color} strokeDasharray="4 5" strokeWidth="1.7" opacity=".45"/>}
        <ellipse cx={hip[0]} cy="171" rx="25" ry="3" fill={C.muted} opacity=".16"/>
        {line([hip,kneeA,footA],6,.65)}
        {line([footA,[footA[0]+8,footA[1]]],5,.65)}
        {line([shoulder,freeElbow,freeHand],5,.65)}
        {line([head,shoulder,hip],7)}
        {line([hip,kneeB,footB])}
        {line([footB,[footB[0]+8,footB[1]]],5)}
        <circle cx={head[0]} cy={head[1]} r="10" fill={color}/>
        {line([shoulder,elbow,hand],6)}
        {line([hand,racket],2.5)}
        <ellipse cx={racket[0]} cy={racket[1]} rx="11" ry="7" transform={`rotate(${angle} ${racket.join(' ')})`} stroke={color} strokeWidth="2" fill={C.card}/>
        <circle cx={hand[0]} cy={hand[1]} r="3.5" fill={color}/>
        {shuttle && time < .94 && <g transform={`translate(${shuttle.join(' ')})`}><path d="M-2 0L-10 -5L-10 5Z" stroke={C.muted} fill={C.card}/><circle r="2.8" fill="#F59E0B"/></g>}
        <text x="170" y="190" textAnchor="middle" fontSize="10" fontWeight="700" fill={C.text}>{phase}</text>
      </svg>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:8}}>
        <strong style={{fontSize:13,color:C.text}}>What is {name.toLowerCase()}?</strong>
        <div style={{display:'flex',gap:6}}><button type="button" className={styles.btnOutline} onClick={() => {elapsed.current=0;setTime(0)}} style={{fontSize:11,padding:'5px 9px'}}>Restart</button><button type="button" className={styles.btnOutline} onClick={() => setPlaying(v => !v)} style={{fontSize:11,padding:'5px 9px'}}>{playing ? 'Pause' : 'Play'}</button></div>
      </div>
      <div style={{fontSize:13,color:C.text,lineHeight:1.5,marginTop:5}}>{demo.description}</div>
      <div style={{fontSize:12,color:C.muted,lineHeight:1.5,marginTop:5}}>Technique tip: {demo.cue}</div>
      <div style={{fontSize:10,color:C.muted,marginTop:5}}>Simplified movement illustration, not a full coaching demonstration.</div>
    </div>
  )
}

const SKILL_COLORS = {
  Smash: '#2563EB',
  Defense: '#14B8A6',
  Footwork: '#8B5CF6',
  'Drop shot': '#F59E0B',
  'Net play': '#EC4899',
  Serve: '#06B6D4',
}

const getMetricColor = label => {
  const base = SKILL_COLORS[label] || '#2563EB'

  return {
    bar: `linear-gradient(
      90deg,
      color-mix(in srgb, ${base} 38%, var(--card, #FFFFFF)) 0%,
      color-mix(in srgb, ${base} 68%, var(--card, #FFFFFF)) 55%,
      ${base} 100%
    )`,
    text: base,
    icon: `color-mix(in srgb, ${base} 18%, var(--card, #FFFFFF))`,
  }
}

const MATCH_TYPES = ['Singles', 'Mixed Doubles', 'Womens Doubles', 'Mens Double']
const MATCH_CATEGORIES = ['Competition', 'Friendly Match', 'Sparring']
const getMatchCategory = match => match?.match_category || (match?.is_upcoming ? match?.schedule_type : null) || '-'
const isSingles = type => type === 'Singles'

// The number before '-' is the player's score; the number after it is
// the opponent's score. One, two, or three recorded sets are supported.
const calculateMatchResult = ({ score1, score2, score3 }) => {
  const entries = [score1, score2, score3].map(value => String(value ?? '').trim())
  const recorded = entries.filter(Boolean)

  if (recorded.length === 0) return ''

  let won = 0
  let lost = 0

  for (const score of recorded) {
    const match = /^(\d+)\s*-\s*(\d+)$/.exec(score)
    if (!match) return ''

    const own = Number(match[1])
    const opponent = Number(match[2])
    if (!Number.isSafeInteger(own) || !Number.isSafeInteger(opponent)) return ''

    if (own > opponent) won += 1
    if (own < opponent) lost += 1
  }

  return won > lost ? 'Win' : lost > won ? 'Loss' : 'Tied'
}

const ACTION_PLAN_META_PREFIX = '__SHUTTLETRACK_ACTION_PLAN__:'

function decodeActionPlans(value) {
  const raw = String(value || '')

  const empty = {
    performance: '',
    performanceDeadline: '',
    performanceCompletion: 0,
    fitness: '',
    fitnessDeadline: '',
    fitnessCompletion: 0,
  }

  if (!raw.startsWith(ACTION_PLAN_META_PREFIX)) {
    return {
      ...empty,
      performance: raw,
    }
  }

  try {
    const parsed = JSON.parse(
      raw.slice(ACTION_PLAN_META_PREFIX.length)
    )

    const performanceValue =
      parsed?.performance

    const fitnessValue =
      parsed?.fitness

    const performanceIsObject =
      performanceValue &&
      typeof performanceValue === 'object' &&
      !Array.isArray(performanceValue)

    const fitnessIsObject =
      fitnessValue &&
      typeof fitnessValue === 'object' &&
      !Array.isArray(fitnessValue)

    return {
      performance:
        performanceIsObject
          ? performanceValue.text || ''
          : performanceValue || '',

      performanceDeadline:
        performanceIsObject
          ? performanceValue.deadline || ''
          : '',

      performanceCompletion:
        performanceIsObject
          ? Math.max(
              0,
              Math.min(
                100,
                Number(
                  performanceValue.completionRate
                ) || 0
              )
            )
          : 0,

      fitness:
        fitnessIsObject
          ? fitnessValue.text || ''
          : fitnessValue || '',

      fitnessDeadline:
        fitnessIsObject
          ? fitnessValue.deadline || ''
          : '',

      fitnessCompletion:
        fitnessIsObject
          ? Math.max(
              0,
              Math.min(
                100,
                Number(
                  fitnessValue.completionRate
                ) || 0
              )
            )
          : 0,
    }
  } catch {
    return {
      ...empty,
      performance: raw,
    }
  }
}

function getSectionReviewDate(progress, section) {
  const raw = String(progress?.coach_comment || '')
  if (!raw.startsWith(ACTION_PLAN_META_PREFIX)) return progress?.next_review_date || ''
  try {
    const parsed = JSON.parse(raw.slice(ACTION_PLAN_META_PREFIX.length))
    const plan = parsed?.[section]
    if (plan && typeof plan === 'object' && Object.prototype.hasOwnProperty.call(plan, 'reviewDate')) {
      return plan.reviewDate || ''
    }
  } catch { /* Legacy fallback */ }
  return progress?.next_review_date || ''
}

function encodeActionPlans({
  performance = '',
  performanceDeadline = '',
  performanceCompletion = 0,
  performanceReviewDate = '',
  fitness = '',
  fitnessDeadline = '',
  fitnessCompletion = 0,
  fitnessReviewDate = '',
}) {
  const cleanPerformance =
    String(performance || '').trim()

  const cleanFitness =
    String(fitness || '').trim()

  const cleanPerformanceDeadline =
    String(
      performanceDeadline || ''
    ).trim()

  const cleanFitnessDeadline =
    String(
      fitnessDeadline || ''
    ).trim()

  const cleanPerformanceCompletion =
    Math.max(
      0,
      Math.min(
        100,
        Number(
          performanceCompletion
        ) || 0
      )
    )

  const cleanFitnessCompletion =
    Math.max(
      0,
      Math.min(
        100,
        Number(
          fitnessCompletion
        ) || 0
      )
    )

  return `${ACTION_PLAN_META_PREFIX}${JSON.stringify({
    performance: {
      text: cleanPerformance,
      deadline:
        cleanPerformanceDeadline,
      completionRate:
        cleanPerformanceCompletion,
      reviewDate: String(performanceReviewDate || '').trim(),
    },
    fitness: {
      text: cleanFitness,
      deadline:
        cleanFitnessDeadline,
      completionRate:
        cleanFitnessCompletion,
      reviewDate: String(fitnessReviewDate || '').trim(),
    },
  })}`
}

const SCHEDULE_META_PREFIX = '__SHUTTLETRACK_TRAINING__:'

function decodeScheduleNotes(value) {
  const raw = String(value || '')

  if (!raw.startsWith(SCHEDULE_META_PREFIX)) {
    return {
      notes: raw,
      endTime: '',
      focus: '',
      activity: '',
      matchType: '',
      status: 'scheduled',
    }
  }

  try {
    const parsed = JSON.parse(raw.slice(SCHEDULE_META_PREFIX.length))

    return {
      notes: parsed?.notes || '',
      endTime: parsed?.endTime || '',
      focus: parsed?.focus || '',
      activity: parsed?.activity || '',
      matchType: parsed?.matchType || '',
      status: parsed?.status || 'scheduled',
    }
  } catch {
    return {
      notes: raw,
      endTime: '',
      focus: '',
      activity: '',
      matchType: '',
      status: 'scheduled',
    }
  }
}

function encodeScheduleNotes({
  notes = '',
  endTime = '',
  activity = '',
  matchType = '',
  status = 'scheduled',
}) {
  return `${SCHEDULE_META_PREFIX}${JSON.stringify({
    notes,
    endTime,
    focus: '',
    activity,
    matchType,
    status,
  })}`
}

const mapUpcomingSchedule = row => {
  const meta = decodeScheduleNotes(row.notes)

  return {
    id: `schedule-${row.id}`,
    schedule_id: row.id,
    is_upcoming: true,
    match_date: row.event_date,
    schedule_type: row.schedule_type || 'Competition',
    match_category: row.schedule_type || '-',
    match_type: meta.matchType || 'Singles',
    title: row.title || meta.activity || row.schedule_type || 'Upcoming match',
    venue: row.location || '',
    start_time: row.event_time || '',
    end_time: meta.endTime || '',
    notes: meta.notes || '',
    raw_notes: row.notes || '',
    schedule_status: meta.status || 'scheduled',
    created_at: row.created_at || '',
  }
}

const normaliseEquipmentOptions = equipmentData => {
  const savedRackets = Array.isArray(equipmentData?.rackets)
    ? equipmentData.rackets
    : []

  if (savedRackets.length > 0) {
    return savedRackets
      .slice(0, 3)
      .map((racket, index) => ({
        name: String(racket?.name || '').trim(),
        isMain:
          savedRackets.some(item => item?.isMain)
            ? Boolean(racket?.isMain)
            : index === 0,
      }))
      .filter(racket => racket.name)
  }

  // Backward compatibility with the previous single-racket equipment row.
  if (equipmentData?.racket) {
    return [
      {
        name: String(equipmentData.racket).trim(),
        isMain: true,
      },
    ].filter(racket => racket.name)
  }

  return []
}

const getDefaultEquipment = options =>
  options.find(item => item.isMain) ||
  options[0] ||
  null

const getEquipmentLabel = equipment => {
  if (!equipment?.name) return 'Saved racket'
  return equipment.name
}

const emptyForm = {
  type: 'Singles',
  category: '',
  date: new Date().toISOString().split('T')[0],
  partnerName: '',
  partnerUserId: null,
  opponentName: '',
  opponentUserId: null,
  opponentName2: '',
  opponentUserId2: null,
  score1: '',
  score2: '',
  score3: '',
  result: 'Win',
  roundName: '',
  notes: '',
  equipmentUsed: null,
  videoFile: null,
  videoUrl: '',
  videoFileName: '',
}

const emptyUpcomingForm = {
  date: new Date().toISOString().split('T')[0],
  type: 'Competition',
  title: '',
  matchType: 'Singles',
  startTime: '',
  endTime: '',
  venue: '',
  notes: '',
}

const getInitials = name => {
  const value = String(name || '-').trim()

  if (value.includes('&')) {
    return value
      .split('&')
      .map(part => part.trim().split(/\s+/)[0]?.[0] || '')
      .join('')
      .toUpperCase()
      .slice(0, 2)
  }

  const words = value.split(/\s+/).filter(Boolean)

  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase()
  }

  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
}

const fmtDate = value => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

const getActionPlanDeadlineStatus = (deadline, completion = 0) => {
  const completionRate = Math.max(
    0,
    Math.min(100, Number(completion) || 0)
  )

  if (completionRate >= 100) {
    return {
      label: 'COMPLETED',
      color: '#059669',
      background: '#ECFDF5',
      border: '#A7F3D0',
      rotate: '-2deg',
    }
  }

  if (!deadline) return null

  const deadlineDate = new Date(`${deadline}T00:00:00`)
  if (Number.isNaN(deadlineDate.getTime())) return null

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  deadlineDate.setHours(0, 0, 0, 0)

  if (deadlineDate.getTime() < today.getTime()) {
    return {
      label: 'OVERDUE',
      color: '#7F1D1D',
      background: '#FECACA',
      border: '#991B1B',
      rotate: '-3deg',
    }
  }

  if (deadlineDate.getTime() === today.getTime()) {
    return {
      label: 'DUE TODAY',
      color: '#7F1D1D',
      background: '#FECDD3',
      border: '#9F1239',
      rotate: '-3deg',
    }
  }

  return null
}

const fmtAddedTime = value => {
  if (!value) return ''

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return date.toLocaleString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
}

const scoreText = match =>
  [match.score1, match.score2, match.score3].filter(Boolean).join(', ')

const getDisplayName = match => {
  if (isSingles(match.match_type)) return match.opponent_name || '-'
  const opponents = [match.opponent_name, match.opponent_name2]
    .filter(Boolean)
    .join(' & ')
  return opponents || '-'
}

const mapDbMatch = (row, coachNotes = []) => ({
  id: row.id,
  match_type: row.match_type || 'Singles',
  match_category: row.match_category || null,
  match_date: row.match_date,
  partner_name: row.partner_name || '',
  partner_user_id: row.partner_user_id || null,
  opponent_name: row.opponent_name || '',
  opponent_user_id: row.opponent_user_id || null,
  opponent_name2: row.opponent_name2 || '',
  opponent_user_id2: row.opponent_user_id2 || null,
  score1: row.score1 || '',
  score2: row.score2 || '',
  score3: row.score3 || '',
  result: row.result || 'Win',
  source_schedule_id: row.source_schedule_id || null,
  round_name: row.round_name || '',
  notes: row.notes || '',
  equipment_used:
    row.equipment_used &&
    typeof row.equipment_used === 'object'
      ? row.equipment_used
      : null,
  video_url: row.video_url || '',
  video_file_name: row.video_file_name || '',
  created_at: row.created_at || '',
  added_by_role: row.added_by_role || '',
  coach_mirror_group_id: row.coach_mirror_group_id || null,
  player_partner_group_id: row.player_partner_group_id || null,
  player_partner_mirror_source_id: row.player_partner_mirror_source_id || null,
  coach_notes: coachNotes,
})

function MiniIcon({ type, color = 'currentColor', size = 18 }) {
  const svgProps = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    'aria-hidden': true,
  }

  if (type === 'plus') {
    return (
      <svg {...svgProps}>
        <path d="M12 5v14M5 12h14" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    )
  }

  if (type === 'matches') {
    return (
      <svg {...svgProps}>
        <rect x="6" y="4" width="12" height="16" rx="3" stroke={color} strokeWidth="2" />
        <path d="M9 8h6M9 12h6M9 16h4" stroke={color} strokeWidth="2" strokeLinecap="round" />
      </svg>
    )
  }

  if (type === 'win') {
    return (
      <svg {...svgProps}>
        <path d="M6 12.5l4 4L18 8" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }

  if (type === 'score') {
    return (
      <svg {...svgProps}>
        <path d="M5 16l4.2-4.2 3.2 3.2L19 8.5" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M14.5 8.5H19V13" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }

  if (type === 'streak') {
    return (
      <svg {...svgProps}>
        <path d="m12 4 2.3 4.7 5.2.8-3.8 3.7.9 5.2-4.6-2.3-4.6 2.3.9-5.2-3.8-3.7 5.2-.8L12 4Z" fill={color} />
      </svg>
    )
  }

  if (type === 'warning') {
    return (
      <svg {...svgProps}>
        <path d="M12 4 20 18H4L12 4Z" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M12 9v4" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="12" cy="16" r="1" fill={color} />
      </svg>
    )
  }

  if (type === 'success') {
    return (
      <svg {...svgProps}>
        <circle cx="12" cy="12" r="9" stroke={color} strokeWidth="1.8" />
        <path d="m8 12.5 2.5 2.5L16 9.5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }

  return null
}

// Formula help is display-only; calculateMatchStats remains the source of scores.
function MetricFormulaInfo({ label, formula, example }) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef(null)
  const closeRef = useRef(null)

  const close = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
  }, [open])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`How ${label} is calculated`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={formula}
        onClick={() => setOpen(true)}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 22, height: 22, padding: 0, border: 0, background: 'transparent',
          color: C.muted, cursor: 'pointer', flexShrink: 0 }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12 11v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="8" r="1" fill="currentColor" />
        </svg>
      </button>
      {open && createPortal(
        <div className={styles.modalOverlay}
          onClick={event => { if (event.target === event.currentTarget) close() }}
          onKeyDown={event => {
            if (event.key === 'Escape') { event.stopPropagation(); close() }
            if (event.key === 'Tab') { event.preventDefault(); closeRef.current?.focus() }
          }}>
          <div className={styles.modal} role="dialog" aria-modal="true"
            aria-label={`${label} calculation`}
            style={{ width: 'min(380px, 90vw)', maxWidth: 380, textAlign: 'left', color: C.text }}>
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>{label} calculation</div>
              <button ref={closeRef} type="button" className={styles.modalClose}
                aria-label="Close formula" onClick={close}>✕</button>
            </div>
            <div style={{ fontSize: 12, color: C.muted, marginBottom: 8 }}>Formula</div>
            <div style={{ padding: 12, borderRadius: 10, background: C.soft,
              color: C.text, fontWeight: 700, fontSize: 14, lineHeight: 1.6 }}>{formula}</div>
            <div style={{ marginTop: 12, fontSize: 13, color: C.text, lineHeight: 1.6 }}>
              <strong>Example: </strong>{example}
            </div>
            <div style={{ marginTop: 10, fontSize: 12, color: C.muted, lineHeight: 1.5 }}>
              Based on recorded match results, not upcoming matches.
            </div>
          </div>
        </div>, document.body
      )}
    </>
  )
}

function PerformanceComparisonRow({
  label,
  playerValue,
  coachValue,
  verifierLabel = 'Coach',
  verifierColor = '#7C3AED',
}) {
  const playerScore = Number(playerValue ?? 0)
  const hasCoachValue =
    coachValue !== null &&
    coachValue !== undefined &&
    Number.isFinite(Number(coachValue))
  const coachScore = hasCoachValue ? Number(coachValue) : playerScore
  const hasChange = hasCoachValue && coachScore !== playerScore
  const playerColor = getMetricColor(label)

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '78px minmax(0, 1fr) 48px',
        gap: 10,
        alignItems: 'center',
        marginBottom: 14,
      }}
    >
      <div className={styles.skillLbl} style={{ width: 'auto', minWidth: 0, fontSize: 14 }}>
        {label}
      </div>

      <div
        style={{
          position: 'relative',
          height: 8,
          borderRadius: 999,
          background: 'color-mix(in srgb, var(--line, #EEF1F8) 88%, var(--card, #FFFFFF))',
          overflow: 'visible',
        }}
      >
        <div
          style={{
            width: `${playerScore}%`,
            height: '100%',
            borderRadius: 999,
            background: playerColor.bar,
          }}
        />

        {hasChange && (
          <>
            <div
              title={`${verifierLabel} assessment: ${coachScore}`}
              style={{
                position: 'absolute',
                left: `calc(${coachScore}% - 1px)`,
                top: -5,
                width: 2,
                height: 18,
                borderRadius: 999,
                background: verifierColor,
                boxShadow: `0 0 0 2px color-mix(in srgb, ${verifierColor} 16%, var(--card, #FFFFFF))`,
              }}
            />

            <div
              style={{
                position: 'absolute',
                left: `clamp(0px, calc(${coachScore}% - 26px), calc(100% - 52px))`,
                top: -24,
                minWidth: 52,
                textAlign: 'center',
                fontSize: 10,
                fontWeight: 700,
                color: verifierColor,
                background: `color-mix(in srgb, ${verifierColor} 12%, var(--card, #FFFFFF))`,
                borderRadius: 999,
                padding: '2px 6px',
                whiteSpace: 'nowrap',
              }}
            >
              {verifierLabel} {coachScore}
            </div>
          </>
        )}
      </div>

      <div
        style={{
          width: 48,
          textAlign: 'center',
          fontSize: 14,
          fontWeight: 700,
          color: playerColor.text,
          whiteSpace: 'nowrap',
        }}
      >
        {playerScore}
      </div>
    </div>
  )
}

const PERFORMANCE_NOTIFICATION_TYPES = [
  'doubles_partner_match_request',
  'doubles_partner_match_response',
  'skill_verification_received',
  'coach_performance_assessment',
  'coach_performance_feedback',
  'coach_progress',
  'coach_performance_action_plan_due_tomorrow',
  'coach_performance_action_plan_due_today',
  'coach_performance_action_plan_overdue',
]

const getSkillAdvice = skillName => {
  const adviceMap = {
    Smash: 'Work on timing, racket preparation, and transferring power from your legs and core.',
    Defense: 'Practise a low defensive stance, quick racket recovery, and returning smashes to different areas.',
    Footwork: 'Use shadow footwork drills and focus on returning to the centre after every shot.',
    'Drop shot': 'Practise a softer grip, maintain a consistent contact point, and disguise the shot until the final moment.',
    'Net play': 'Keep your racket up, use a relaxed grip, and try to take the shuttle earlier at the net.',
    Serve: 'Practise consistent placement, controlled movement, and reducing unnecessary wrist action.',
  }

  return (
    adviceMap[skillName] ||
    'Include focused practice for this skill during your next training session.'
  )
}

function PerformanceTimeline({ records }) {
  // Mobile-only sizing: a taller plotting area without stretching SVG text.
  const [isMobileTimeline, setIsMobileTimeline] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches
  )
  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px)')
    const updateMobile = () => setIsMobileTimeline(media.matches)
    updateMobile()
    if (media.addEventListener) {
      media.addEventListener('change', updateMobile)
      return () => media.removeEventListener('change', updateMobile)
    }
    media.addListener(updateMobile)
    return () => media.removeListener(updateMobile)
  }, [])
  const [selectedSkill, setSelectedSkill] = useState('all')
  const [period, setPeriod] = useState('All')
  const [hovered, setHovered] = useState(null)
  const allSkills = selectedSkill === 'all'
  const visibleSkills = allSkills
    ? SKILL_COLUMNS
    : SKILL_COLUMNS.filter(skill => skill.column === selectedSkill)
  const selected = visibleSkills[0] || SKILL_COLUMNS[0]
  const days = { '1M': 30, '3M': 90, '6M': 180, '1Y': 365 }
  const filtered = records
    .filter(item => !days[period] || new Date(item.recorded_at).getTime() >= Date.now() - days[period] * 86400000)
    .slice()
    .sort((a, b) => new Date(a.recorded_at) - new Date(b.recorded_at))
  const width = 560
  const height = isMobileTimeline ? 350 : 225
  const padX = 38
  const padY = 24
  const chartW = width - padX * 2
  const chartH = height - padY * 2
  const minT = filtered.length ? new Date(filtered[0].recorded_at).getTime() : 0
  const maxT = filtered.length ? new Date(filtered[filtered.length - 1].recorded_at).getTime() : 0
  const x = (item, index) => maxT === minT
    ? padX + (filtered.length === 1 ? 0 : chartW * index / (filtered.length - 1))
    : padX + chartW * (new Date(item.recorded_at).getTime() - minT) / (maxT - minT)
  const y = (item, column) => padY + chartH * (1 - Math.min(100, Math.max(0, Number(item[column]) || 0)) / 100)
  const fmtScore = (skill, item) => `${skill.name}: ${item[skill.column] ?? '–'}/100`
  const showLineDetails = (event, skill) => {
    const rect = event.currentTarget.ownerSVGElement?.getBoundingClientRect()
    if (!rect || !filtered.length) return
    const svgX = (event.clientX - rect.left) * width / rect.width
    const nearestIndex = filtered.reduce((closest, item, index) =>
      Math.abs(x(item, index) - svgX) < Math.abs(x(filtered[closest], closest) - svgX)
        ? index : closest, 0)
    setHovered({ column: skill.column, index: nearestIndex })
  }
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
        <select className={styles.formSelect} aria-label="Skill to chart" value={selectedSkill}
          onChange={e => setSelectedSkill(e.target.value)} style={{ flex: '1 1 150px', minWidth: 0 }}>
          <option value="all">All Skills</option>
          {SKILL_COLUMNS.map(item => <option key={item.column} value={item.column}>{item.name}</option>)}
        </select>
        <select className={styles.formSelect} aria-label="Time range" value={period}
          onChange={e => { setPeriod(e.target.value); setHovered(null) }} style={{ flex: '0 1 125px' }}>
          {[['All', 'All time'], ['1M', '1 month'], ['3M', '3 months'], ['6M', '6 months'], ['1Y', '1 year']]
            .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {filtered.length === 0 ? (
        <div style={{ padding: '44px 10px', color: C.muted, textAlign: 'center', fontSize: 14 }}>
          No assessments yet. Update your skills to begin tracking progress.
        </div>
      ) : (
        <>
          <div style={{ position: 'relative' }} onMouseLeave={() => setHovered(null)}>
          {hovered && filtered[hovered.index] && (() => {
            const skill = SKILL_COLUMNS.find(item => item.column === hovered.column)
            const item = filtered[hovered.index]
            return <div style={{ position: 'absolute', top: 3, right: 6, zIndex: 2,
              padding: '7px 10px', borderRadius: 9, background: C.card,
              border: `1px solid ${C.line}`, boxShadow: '0 4px 16px rgba(0,0,0,.10)',
              color: C.text, fontSize: 12, pointerEvents: 'none' }}>
              <strong style={{ color: SKILL_COLORS[skill.name] }}>{skill.name}: {item[skill.column]}/100</strong>
              <div style={{ color: C.muted, marginTop: 2 }}>{fmtDate(item.recorded_at)}</div>
            </div>
          })()}
          <svg viewBox={`0 0 ${width} ${height}`} role="img"
            aria-label={allSkills ? 'Development of all six skills' : `${selected.name} score development`}
            style={{ width: '100%', height: 'auto', minHeight: 160, display: 'block' }}>
            {[0, 25, 50, 75, 100].map(score => {
              const lineY = padY + chartH * (1 - score / 100)
              return <g key={score}>
                <line x1={padX} x2={width - padX} y1={lineY} y2={lineY} stroke="var(--line, #E5E7EB)" strokeDasharray="4 5" />
                <text x={padX - 9} y={lineY + 4} textAnchor="end" fontSize="12" fill="var(--text-muted, #8892A4)">{score}</text>
              </g>
            })}
            {visibleSkills.map(skill => {
              const color = SKILL_COLORS[skill.name] || '#2563EB'
              const points = filtered.map((item, index) => `${x(item, index)},${y(item, skill.column)}`).join(' ')
              return <g key={skill.column}>
                {filtered.length > 1 && <polyline points={points} fill="none" stroke={color}
                  strokeWidth={allSkills ? '2.5' : '3'} strokeLinecap="round" strokeLinejoin="round" />}
                {filtered.length > 1 && <polyline points={points} fill="none" stroke="transparent"
                  strokeWidth="16" strokeLinecap="round" strokeLinejoin="round"
                  style={{ cursor: 'crosshair', pointerEvents: 'stroke' }}
                  onMouseMove={event => showLineDetails(event, skill)}
                  onMouseEnter={event => showLineDetails(event, skill)} />}
                {filtered.map((item, index) =>
                  <circle key={`${skill.column}-${item.recorded_at}-${index}`}
                    cx={x(item, index)} cy={y(item, skill.column)} r={allSkills ? 3.5 : 5}
                    fill={color} stroke="var(--card, white)" strokeWidth="1.5"
                    style={{ cursor: 'crosshair' }}
                    onMouseEnter={() => setHovered({ column: skill.column, index })}
                    onMouseMove={() => setHovered({ column: skill.column, index })}>
                    <title>{`${new Date(item.recorded_at).toLocaleDateString('en-MY')}: ${fmtScore(skill, item)}`}</title>
                  </circle>
                )}
              </g>
            })}
            <text x={padX} y={height - 4} fontSize="12" fill="var(--text-muted, #8892A4)">
              {new Date(filtered[0].recorded_at).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: '2-digit' })}
            </text>
            {filtered.length > 1 && (
              <text x={width - padX} y={height - 4} textAnchor="end" fontSize="12" fill="var(--text-muted, #8892A4)">
                {new Date(filtered[filtered.length - 1].recorded_at).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: '2-digit' })}
              </text>
            )}
          </svg>
          </div>
          {allSkills && (
            <div style={{ display: 'flex', gap: isMobileTimeline ? '7px 9px' : '8px 15px', flexWrap: 'wrap', margin: '24px 0 12px' }}>
              {SKILL_COLUMNS.map(skill => (
                <span key={skill.column} title={`${skill.name}: ${filtered[filtered.length - 1][skill.column] ?? '–'}/100`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: isMobileTimeline ? 4 : 6, fontSize: isMobileTimeline ? 10 : 12, color: C.text }}>
                  <span style={{ width: isMobileTimeline ? 10 : 15, height: 3, borderRadius: 3, background: SKILL_COLORS[skill.name] }} />
                  {skill.name}
                </span>
              ))}
            </div>
          )}
          {filtered.length === 1 && <div style={{ color: C.muted, fontSize: 12, marginTop: 8 }}>One assessment recorded. Save another changed score to see a trend.</div>}
        </>
      )}
    </div>
  )
}

// Compact, data-grounded AI overview: statistics and ratings come from ShuttleTrack,
// while the training advice comes from Gemini. No HTML injection or saved output.
const stripAIFormatting = value => String(value || '')
  .replace(/^#{1,6}\s*/gm, '')
  .replace(/\*\*/g, '')
  .replace(/\s+/g, ' ')
  .trim()

function getAISection(content, section) {
  const headings = ['Performance Summary', 'Areas for Improvement', 'Badminton Training Suggestions']
  const lines = String(content || '').split(/\r?\n/)
  let active = ''
  const selected = []
  for (const raw of lines) {
    const clean = stripAIFormatting(raw)
    const heading = clean.match(/^(?:[1-3]\s*[.)]\s*)?(Performance Summary|Areas for Improvement|Badminton Training Suggestions)\s*:?$/i)
    if (heading) {
      active = headings.find(title => title.toLowerCase() === heading[1].toLowerCase()) || ''
      continue
    }
    if (active === section && clean) selected.push(raw.trim())
  }
  return selected
}

// Use the actual Gemini recommendation to choose a short, descriptive label.
// The label is presentation-only: it never substitutes or invents AI advice.
function getAITrainingTitle(detail) {
  const text = String(detail || '').toLowerCase()
  if (/drop[ -]?shot|\bdrop[s]?\b/.test(text) && /\bnet\b|net.kill/.test(text)) return 'Drop Shot & Net Play'
  if (/footwork|shadow.badminton|court coverage|court movement/.test(text)) return 'Footwork & Court Coverage'
  if (/endurance|stamina|conditioning|cardio/.test(text)) return 'Endurance & Conditioning'
  if (/\bnet\b|net.kill|net shot/.test(text)) return 'Net Play Control'
  if (/drop[ -]?shot|\bdrop[s]?\b/.test(text)) return 'Drop Shot Control'
  if (/defen[sc]e|returning smash|defensive/.test(text)) return 'Defensive Skills'
  if (/smash|attack|power/.test(text)) return 'Attacking Skills'
  if (/serv(e|ing|ice)/.test(text)) return 'Serving Practice'
  if (/recover|injur|rest|stretch|fatigue/.test(text)) return 'Recovery & Rest'
  if (/racket|technique|shot accuracy|precision/.test(text)) return 'Racket Technique'
  return 'Badminton Skill Practice'
}

function getAITrainingItems(content) {
  const lines = getAISection(content, 'Badminton Training Suggestions')
  // Gemini sometimes uses bullets, numbered lists, or plain lines.
  // Keep the full recommendation; never truncate it or invent extra items.
  const bullets = lines.filter(line => /^\s*(?:[-*•]|\d+[.)])\s+/.test(line))
  const candidates = bullets.length ? bullets : lines
  return candidates.map(line => {
    const cleaned = stripAIFormatting(line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''))
    if (!cleaned) return null
    const colon = cleaned.indexOf(':')
    const hasTitle = colon > 2 && colon < 55 && !/[.!?]/.test(cleaned.slice(0, colon))
    const suggestedTitle = hasTitle ? cleaned.slice(0, colon).trim() : ''
    const detail = hasTitle ? cleaned.slice(colon + 1).trim() : cleaned
    if (!detail) return null
    const genericTitle = /^(recommended practice|training focus(?: \d+)?|suggestion(?: \d+)?|practice)$/i.test(suggestedTitle)
    const title = suggestedTitle && !genericTitle ? suggestedTitle : getAITrainingTitle(detail)
    return { title, detail }
  }).filter(Boolean).slice(0, 3)
}

// Match the daily counter's Asia/Kuala_Lumpur reset, not the browser's timezone.
function getMalaysiaUsageDate() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const part = type => parts.find(item => item.type === type)?.value || ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function AIInsightContent({ content, skills, matches }) {
  const recent = [...matches]
    .sort((a, b) => String(b.match_date || '').localeCompare(String(a.match_date || '')))
    .slice(0, 5)
  const wins = recent.filter(match => match.result === 'Win').length
  const losses = recent.filter(match => match.result === 'Loss').length
  const rankedSkills = [...skills]
    .filter(skill => Number.isFinite(Number(skill.val)))
    .sort((a, b) => Number(b.val) - Number(a.val))
  const strengths = rankedSkills.slice(0, 2)
  const improvements = [...rankedSkills].reverse().slice(0, 3)
  const trainingItems = getAITrainingItems(content)
  const improvementLines = getAISection(content, 'Areas for Improvement')
  const improvementMessage = stripAIFormatting(improvementLines.join(' '))
  const recoveryNote = /injur|recover|fatigue|soreness|rest|light|conservative/i.test(improvementMessage)
    ? 'Consider your current recovery and any monitored injuries before training.'
    : ''
  const statStyle = { flex: '1 1 100px', minWidth: 0, padding: '12px 9px', borderRadius: 12, background: 'var(--soft, #F6F8FF)', textAlign: 'center' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 17, color: C.text, fontSize: 14 }}>
      <div style={{ display: 'flex', gap: 9 }}>
        {[
          { label: 'Recent matches', value: recent.length, color: '#2563EB' },
          { label: 'Wins', value: wins, color: '#059669' },
          { label: 'Losses', value: losses, color: '#D97706' },
        ].map(item => (
          <div key={item.label} style={statStyle}>
            <div style={{ fontSize: 25, fontWeight: 700, lineHeight: 1.2, color: item.color }}>{item.value}</div>
            <div style={{ fontSize: 11, color: C.muted, marginTop: 5 }}>{item.label}</div>
          </div>
        ))}
      </div>

      <section style={{ padding: '14px 15px', border: `1px solid ${C.line}`, borderRadius: 13 }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 11, display: 'flex', gap: 8, alignItems: 'center' }}>
          <span aria-hidden="true" style={{ color: '#059669' }}>↗</span> Your strengths
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {strengths.length ? strengths.map(skill => (
            <span key={skill.name} style={{ background: '#ECFDF5', color: '#047857', borderRadius: 999, padding: '7px 11px', fontWeight: 700, fontSize: 12 }}>
              {skill.name} · {skill.val}
            </span>
          )) : <span style={{ color: C.muted }}>No skill self-assessment yet.</span>}
        </div>
        <div style={{ color: C.muted, fontSize: 12, marginTop: 9 }}>Highest self-assessed badminton skills</div>
      </section>

      <section style={{ padding: '14px 15px', border: `1px solid ${C.line}`, borderRadius: 13 }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 11, display: 'flex', gap: 8, alignItems: 'center' }}>
          <span aria-hidden="true" style={{ color: '#D97706' }}>◎</span> Focus on improving
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {improvements.length ? improvements.map(skill => (
            <span key={skill.name} style={{ background: '#FFFBEB', color: '#92400E', borderRadius: 999, padding: '7px 11px', fontWeight: 700, fontSize: 12 }}>
              {skill.name} · {skill.val}
            </span>
          )) : <span style={{ color: C.muted }}>No skill self-assessment yet.</span>}
        </div>
        <div style={{ color: C.muted, fontSize: 12, marginTop: 9 }}>Lowest self-assessed badminton skills</div>
      </section>

      <section style={{ padding: '14px 15px', border: `1px solid ${C.line}`, borderRadius: 13 }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
          <span aria-hidden="true" style={{ color: '#2563EB' }}>✦</span> Your next training focus
        </div>
        {trainingItems.length ? trainingItems.map((item, index) => (
          <div key={`${index}-${item.title}`} style={{ display: 'flex', alignItems: 'flex-start', gap: 11, padding: '10px 0', borderTop: index ? `1px solid ${C.line}` : 'none' }}>
            <div aria-hidden="true" style={{ width: 28, height: 28, flexShrink: 0, borderRadius: 9, display: 'grid', placeItems: 'center', color: '#2563EB', background: '#EFF6FF', fontWeight: 700, fontSize: 12 }}>{index + 1}</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>{item.title}</div>
              <div style={{ color: C.muted, lineHeight: 1.55, fontSize: 13 }}>{item.detail}</div>
            </div>
          </div>
        )) : (
          <div style={{ color: C.muted, lineHeight: 1.55 }}>No specific training suggestions were returned. Try regenerating your insights.</div>
        )}
      </section>

      {recoveryNote && (
        <div style={{ display: 'flex', gap: 8, background: '#FFFBEB', borderRadius: 11, padding: '11px 13px', color: '#92400E', fontSize: 12, lineHeight: 1.5 }}>
          <span aria-hidden="true">ⓘ</span><span>{recoveryNote} Older recovery logs may not reflect today's condition.</span>
        </div>
      )}
    </div>
  )
}

export default function Performance() {
  const { user } = useAuth()
  const videoRef = useRef(null)
  const videoInputRef = useRef(null)

  const [profileId, setProfileId] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const showLoader = useLoadingDelay(isLoading, 350)
  const [isSaving, setIsSaving] = useState(false)
  // AI insights are held only in React state (not persisted).
  const [showAIInsights, setShowAIInsights] = useState(false)
  const [generatingAI, setGeneratingAI] = useState(false)
  const [aiInsight, setAiInsight] = useState('')
  const [aiError, setAiError] = useState('')
  const [aiRemaining, setAiRemaining] = useState(null)
  const [aiUsageLoading, setAiUsageLoading] = useState(true)
  const [aiUsageDate, setAiUsageDate] = useState('')

  const refreshAIAllowance = useCallback(async () => {
    if (!user?.id) {
      setAiRemaining(null)
      setAiUsageLoading(false)
      return
    }
    setAiUsageLoading(true)
    const usageDate = getMalaysiaUsageDate()
    const { data, error } = await supabase
      .from('ai_generation_usage')
      .select('generation_count')
      .eq('user_id', user.id)
      .eq('usage_date', usageDate)
      .maybeSingle()
    if (error) {
      console.error('Could not load AI generation allowance:', error)
      setAiRemaining(null)
    } else {
      setAiRemaining(Math.max(0, 5 - Number(data?.generation_count || 0)))
    }
    setAiUsageDate(usageDate)
    setAiUsageLoading(false)
  }, [user?.id])

  useEffect(() => {
    refreshAIAllowance()
  }, [refreshAIAllowance])

  const openAIInsights = () => {
    setShowAIInsights(true)
    // Refresh on reopening, including after the Malaysia midnight reset.
    if (aiUsageDate !== getMalaysiaUsageDate() || aiRemaining === null) {
      refreshAIAllowance()
    }
  }

  const generateAIInsights = async () => {
    if (generatingAI) return
    if (aiRemaining === 0 && aiUsageDate === getMalaysiaUsageDate()) {
      setAiError('You have used all 5 AI generations today. Please try again tomorrow (Malaysia time).')
      return
    }
    setGeneratingAI(true)
    setAiError('')

    try {
      const { data, error } = await supabase.functions.invoke(
        'shuttletrack-ai-insights',
        { method: 'POST', body: {} }
      )

      if (error) {
        let apiError = null
        let status = 0
        if (error.context instanceof Response) {
          status = error.context.status
          try { apiError = await error.context.json() } catch { /* keep generic message */ }
        }
        if (typeof apiError?.remaining === 'number') {
          setAiRemaining(Math.max(0, apiError.remaining))
          setAiUsageDate(getMalaysiaUsageDate())
        }
        if (status === 429 && apiError?.error === 'Daily AI generation limit reached') {
          setAiRemaining(0)
          setAiUsageDate(getMalaysiaUsageDate())
          throw new Error(apiError.message || 'Daily limit reached. Try again tomorrow (Malaysia time).')
        }
        throw new Error(apiError?.message || apiError?.error || error.message || 'Unable to contact the AI service.')
      }

      if (!data?.insight) throw new Error('No insight was returned.')
      setAiInsight(data.insight)
      if (typeof data.remaining === 'number') {
        setAiRemaining(Math.max(0, data.remaining))
        setAiUsageDate(getMalaysiaUsageDate())
      } else {
        // No-data responses may not consume a request; confirm using the usage table.
        await refreshAIAllowance()
      }
    } catch (error) {
      console.error('Generate AI insights error:', error)
      setAiError(error.message || 'Unable to generate AI insights.')
    } finally {
      setGeneratingAI(false)
    }
  }

  const [matches, setMatches] = useState([])
  const [upcomingMatches, setUpcomingMatches] = useState([])
  const [equipmentOptions, setEquipmentOptions] = useState([])
  const [skills, setSkills] = useState(defaultSkills)
  const [hasSkillRecord, setHasSkillRecord] = useState(false)
  const [skillDescription, setSkillDescription] = useState('')
  const [draftSkillDescription, setDraftSkillDescription] = useState('')
  const [skillWritingNotes, setSkillWritingNotes] = useState('')
  const [skillWritingTone, setSkillWritingTone] = useState('natural')
  const [generatingSkillDescription, setGeneratingSkillDescription] = useState(false)
  const [skillDescriptionError, setSkillDescriptionError] = useState('')
  const [skillHistory, setSkillHistory] = useState([])
  const [showSkillDevelopment, setShowSkillDevelopment] = useState(false)
  const [hasCoach, setHasCoach] = useState(false)
  const [personalPlan, setPersonalPlan] = useState(null)
  const [planText, setPlanText] = useState('')
  const [planDeadline, setPlanDeadline] = useState('')
  const [planCompletion, setPlanCompletion] = useState(0)
  const [editingPersonalPlan, setEditingPersonalPlan] = useState(true)
  const [savingPersonalPlan, setSavingPersonalPlan] = useState(false)
  const [aiPlanNotes, setAiPlanNotes] = useState('')
  const [aiPlanTone, setAiPlanTone] = useState('practical')
  const [generatingPersonalPlan, setGeneratingPersonalPlan] = useState(false)
  const [personalPlanAIError, setPersonalPlanAIError] = useState('')
  const [showPersonalPlanAIModal, setShowPersonalPlanAIModal] = useState(false)
  const [coachProgress, setCoachProgress] = useState([])
  const [coachAssessments, setCoachAssessments] = useState([])
  const [
    savingActionPlanId,
    setSavingActionPlanId,
  ] = useState(null)

  const [verificationRequest, setVerificationRequest] = useState(null)
  const [verificationSummary, setVerificationSummary] = useState({
    playerCount: 0,
    coachCount: 0,
  })
  const [verificationAssessments, setVerificationAssessments] = useState([])

  const [showVerificationModal, setShowVerificationModal] = useState(false)
  const [showVerificationQr, setShowVerificationQr] = useState(false)
  const [showVerificationDetailsModal, setShowVerificationDetailsModal] = useState(false)
  const [deletingVerificationId, setDeletingVerificationId] = useState(null)
  const [creatingVerification, setCreatingVerification] = useState(false)

  const [filterType, setFilterType] = useState('All')
  const [filterCategory, setFilterCategory] = useState('All categories')
  const [sortOrder, setSortOrder] = useState('Latest')
  const [showAllMatches, setShowAllMatches] = useState(false)

  const [showMatchModal, setShowMatchModal] = useState(false)
  const [showUpcomingModal, setShowUpcomingModal] = useState(false)
  const [editingUpcoming, setEditingUpcoming] = useState(null)
  const [upcomingForm, setUpcomingForm] = useState(emptyUpcomingForm)
  const [sourceUpcomingMatch, setSourceUpcomingMatch] = useState(null)
  const [showSkillModal, setShowSkillModal] = useState(false)
  const [expandedSkillDemo, setExpandedSkillDemo] = useState(null)
  const [showViewModal, setShowViewModal] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [duplicatePrompt, setDuplicatePrompt] = useState(false)
  const duplicateResolverRef = useRef(null)
  const askDuplicatePrompt = () => new Promise(resolve => {
    duplicateResolverRef.current = resolve
    setDuplicatePrompt(true)
  })
  const answerDuplicatePrompt = accepted => {
    setDuplicatePrompt(false)
    const resolve = duplicateResolverRef.current
    duplicateResolverRef.current = null
    resolve?.(accepted)
  }
  const [pendingPartnerMatches, setPendingPartnerMatches] = useState([])
  const [showPartnerInvitationModal, setShowPartnerInvitationModal] = useState(true)
  const [respondingPartnerId, setRespondingPartnerId] = useState(null)
  const respondToPartnerMatch = async (requestId, accepted) => {
    if (respondingPartnerId) return
    setRespondingPartnerId(requestId)
    try {
      const { error } = await supabase.rpc('respond_partner_match_request', {
        p_request_id: requestId, p_accept: accepted,
      })
      if (error) throw error
      await loadPageData()
    } catch (error) {
      console.error('Partner match response failed:', error)
      alert(error.message || 'Unable to respond to partner invitation.')
    } finally {
      setRespondingPartnerId(null)
    }
  }
  const [deleteMatchTarget, setDeleteMatchTarget] = useState(null)
  const [deletingMatch, setDeletingMatch] = useState(false)
  const DELETE_MESSAGE = deleteMatchTarget?.player_partner_group_id
    ? 'Deleting this match also removes the partner-confirmed copy from your partner’s history. This cannot be undone.'
    : 'This match will be permanently removed from your history. This cannot be undone.'
  const confirmDeleteMatch = async () => {
    if (!deleteMatchTarget || deletingMatch) return
    setDeletingMatch(true)
    try {
      const { error: deleteError } = await supabase.rpc('delete_owned_match', { p_match_id: deleteMatchTarget.id })
      if (deleteError) throw deleteError
      setDeleteMatchTarget(null)
      setShowViewModal(false)
      setViewMatch(null)
      await loadPageData()
    } catch (deleteError) {
      console.error('Delete match error:', deleteError)
      alert(deleteError.message || 'Unable to delete match.')
      setDeleteMatchTarget(null)
    } finally {
      setDeletingMatch(false)
    }
  }

  const [viewMatch, setViewMatch] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const calculatedResult = calculateMatchResult(form)
  const [removeVideo, setRemoveVideo] = useState(false)
  const [skillVals, setSkillVals] = useState(defaultSkills.map(skill => skill.val))

  const [partnerSuggestions, setPartnerSuggestions] = useState([])
  const [opponent1Suggestions, setOpponent1Suggestions] = useState([])
  const [opponent2Suggestions, setOpponent2Suggestions] = useState([])

  const set = key => e => {
    const value = e.target.value
    setForm(prev => ({ ...prev, [key]: value }))

    if (key === 'partnerName') setForm(prev => ({ ...prev, partnerUserId: null }))
    if (key === 'opponentName') setForm(prev => ({ ...prev, opponentUserId: null }))
    if (key === 'opponentName2') setForm(prev => ({ ...prev, opponentUserId2: null }))
  }

  const getAuthUser = async () => {
    const { data, error } = await supabase.auth.getUser()
    if (error || !data?.user) throw new Error('User not logged in')
    return data.user
  }

  const getOrCreateProfile = useCallback(async authUser => {
    const { data: existingProfile, error: selectError } = await supabase
      .from('player_profiles')
      .select('id, display_name')
      .eq('user_id', authUser.id)
      .maybeSingle()

    if (selectError) throw selectError
    if (existingProfile?.id) return existingProfile.id

    const { data: appUser } = await supabase
      .from('app_users')
      .select('full_name')
      .eq('user_id', authUser.id)
      .maybeSingle()

    const { data: newProfile, error: insertError } = await supabase
      .from('player_profiles')
      .insert({
        user_id: authUser.id,
        display_name: appUser?.full_name || authUser.email?.split('@')[0] || 'Player',
        info_source: 'Self-reported',
      })
      .select('id')
      .single()

    if (insertError) throw insertError
    return newProfile.id
  }, [])

  const loadVerificationData = useCallback(async authUser => {
    const { data: requestRows, error: requestError } = await supabase
      .from('skill_verification_requests')
      .select('*')
      .eq('player_user_id', authUser.id)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1)

    if (requestError) {
      console.error('Skill verification request load error:', requestError)
      setVerificationRequest(null)
      setVerificationSummary({ playerCount: 0, coachCount: 0 })
      setVerificationAssessments([])
      return
    }

    const activeRequest = requestRows?.[0] || null
    setVerificationRequest(activeRequest)

    if (!activeRequest?.id) {
      setVerificationSummary({ playerCount: 0, coachCount: 0 })
      setVerificationAssessments([])
      return
    }

    const { data: rows, error } = await supabase
      .from('skill_verifications')
      .select(`
        id,
        verifier_user_id,
        verifier_role,
        verified_at,
        smash,
        defense,
        footwork,
        drop_shot,
        net_play,
        serve,
        feedback
      `)
      .eq('request_id', activeRequest.id)
      .order('verified_at', { ascending: false })

    if (error) {
      console.error('Skill verification load error:', error)
      setVerificationSummary({ playerCount: 0, coachCount: 0 })
      setVerificationAssessments([])
      return
    }

    const rawVerificationRows = rows || []
    const verifierUserIds = [
      ...new Set(
        rawVerificationRows
          .map(row => row.verifier_user_id)
          .filter(Boolean)
      ),
    ]

    let verifierNamesByUserId = {}

    if (verifierUserIds.length > 0) {
      const [playerProfilesResult, appUsersResult] = await Promise.all([
        supabase
          .from('player_profiles')
          .select('user_id, display_name')
          .in('user_id', verifierUserIds),
        supabase
          .from('app_users')
          .select('user_id, full_name')
          .in('user_id', verifierUserIds),
      ])

      if (playerProfilesResult.error) {
        console.error(
          'Verifier player profile load error:',
          playerProfilesResult.error
        )
      }

      if (appUsersResult.error) {
        console.error('Verifier account name load error:', appUsersResult.error)
      }

      const accountNames = Object.fromEntries(
        (appUsersResult.data || []).map(user => [
          user.user_id,
          user.full_name?.trim() || '',
        ])
      )

      const playerProfileNames = Object.fromEntries(
        (playerProfilesResult.data || []).map(profile => [
          profile.user_id,
          profile.display_name?.trim() || '',
        ])
      )

      verifierNamesByUserId = {
        ...accountNames,
        ...playerProfileNames,
      }
    }

    const verificationRows = rawVerificationRows.map(row => ({
      ...row,
      verifier_name: verifierNamesByUserId[row.verifier_user_id] || '',
    }))

    setVerificationAssessments(verificationRows)
    setVerificationSummary({
      playerCount: verificationRows.filter(
        row => row.verifier_role === 'player'
      ).length,
      coachCount: verificationRows.filter(
        row => row.verifier_role === 'coach'
      ).length,
    })
  }, [])

  const loadPageData = useCallback(async () => {
    setIsLoading(true)

    try {
      const authUser = await getAuthUser()
      const currentProfileId = await getOrCreateProfile(authUser)
      setProfileId(currentProfileId)

      const { data: ownDescriptionRow, error: descriptionLoadError } = await supabase
        .from('player_profiles')
        .select('skill_assessment_description')
        .eq('user_id', authUser.id)
        .maybeSingle()
      // An optional profile-description query must never block match history,
      // skill ratings, coaching records, or the rest of the Performance page.
      // This can fail before the SQL migration is applied or under existing RLS.
      if (descriptionLoadError) {
        console.warn('Optional skill description unavailable:', descriptionLoadError)
      } else {
        const savedDescription = ownDescriptionRow?.skill_assessment_description || ''
        setSkillDescription(savedDescription)
        setDraftSkillDescription(savedDescription)
      }

      const {
        data: equipmentRow,
        error: equipmentError,
      } = await supabase
        .from('player_equipment')
        .select('*')
        .eq('player_id', currentProfileId)
        .maybeSingle()

      if (equipmentError) {
        console.error(
          'Player equipment load error:',
          equipmentError
        )
        setEquipmentOptions([])
      } else {
        setEquipmentOptions(
          normaliseEquipmentOptions(equipmentRow)
        )
      }

      const { data: matchRows, error: matchError } = await supabase
        .from('player_matches')
        .select('*')
        .eq('player_id', currentProfileId)
        .order('match_date', { ascending: false })
        .order('created_at', { ascending: false })

      if (matchError) throw matchError

      const loadedMatchRows = matchRows || []
      const matchIds = loadedMatchRows.map(row => row.id).filter(Boolean)

      let coachNoteRows = []

      if (matchIds.length > 0) {
        const { data: noteRows, error: noteError } = await supabase
          .from('coach_match_notes')
          .select(`
            id,
            match_id,
            coach_user_id,
            player_user_id,
            note,
            created_at,
            updated_at
          `)
          .eq('player_user_id', authUser.id)
          .in('match_id', matchIds)
          .order('updated_at', { ascending: false })

        if (noteError) {
          console.error('Coach match notes load error:', noteError)
        } else {
          coachNoteRows = noteRows || []
        }
      }

      const notesByMatchId = new Map()

      coachNoteRows.forEach(note => {
        const key = String(note.match_id)
        const current = notesByMatchId.get(key) || []
        current.push(note)
        notesByMatchId.set(key, current)
      })

      setMatches(
        loadedMatchRows.map(row =>
          mapDbMatch(
            row,
            notesByMatchId.get(String(row.id)) || []
          )
        )
      )

      const { data: partnerInvitations, error: partnerInvitationError } = await supabase.rpc(
        'list_pending_partner_match_requests'
      )
      if (partnerInvitationError) {
        console.error('Unable to load partner match invitations:', partnerInvitationError)
      } else {
        setPendingPartnerMatches(Array.isArray(partnerInvitations) ? partnerInvitations : [])
      }

      const today = new Date().toISOString().split('T')[0]

      const { data: upcomingRows, error: upcomingError } = await supabase
        .from('player_schedule')
        .select('*')
        .eq('user_id', authUser.id)
        .in('schedule_type', ['Competition', 'Friendly Match'])
        .gte('event_date', today)
        .order('event_date', { ascending: true })
        .order('event_time', { ascending: true })

      if (upcomingError) {
        console.error('Upcoming match schedule load error:', upcomingError)
        setUpcomingMatches([])
      } else {
        setUpcomingMatches(
          (upcomingRows || [])
            .map(mapUpcomingSchedule)
            .filter(item => item.schedule_status === 'scheduled')
        )
      }

      const { data: rating, error: ratingError } = await supabase
        .from('player_skill_ratings')
        .select('*')
        .eq('player_id', currentProfileId)
        .maybeSingle()

      if (ratingError) throw ratingError

      if (rating) {
        setHasSkillRecord(true)
        setSkills(
          SKILL_COLUMNS.map(skill => ({
            ...skill,
            val: Number(rating[skill.column] ?? 0),
          }))
        )
      } else {
        setHasSkillRecord(false)
        setSkills(defaultSkills)
      }

      const [historyResult, relationshipResult, personalPlanResult] = await Promise.all([
        supabase.from('player_skill_rating_history').select('*')
          .eq('player_id', currentProfileId).order('recorded_at', { ascending: true }),
        supabase.from('coach_player_relationships').select('status')
          .eq('player_user_id', authUser.id),
        supabase.from('player_performance_action_plans').select('*')
          .eq('user_id', authUser.id).maybeSingle(),
      ])
      if (historyResult.error) console.error('Skill history load error:', historyResult.error)
      setSkillHistory(historyResult.data || [])
      if (relationshipResult.error) console.error('Coach relationship load error:', relationshipResult.error)
      setHasCoach((relationshipResult.data || []).some(item =>
        ['accepted', 'active', 'connected'].includes(String(item.status || '').toLowerCase())
      ))
      if (personalPlanResult.error) console.error('Performance action plan load error:', personalPlanResult.error)
      const ownPlan = personalPlanResult.data || null
      setPersonalPlan(ownPlan)
      setPlanText(ownPlan?.plan_text || '')
      setPlanDeadline(ownPlan?.deadline || '')
      setPlanCompletion(Number(ownPlan?.completion_rate || 0))
      setEditingPersonalPlan(!ownPlan?.plan_text)

      const { data: progressRows, error: progressError } = await supabase
        .from('coach_player_progress')
        .select(`
          id,
          coach_user_id,
          progress_status,
          focus_area,
          coach_comment,
          next_review_date,
          updated_at
        `)
        .eq('player_user_id', authUser.id)
        .order('updated_at', { ascending: false })

      if (progressError) throw progressError
      setCoachProgress(progressRows || [])

      const { data: assessmentRows, error: assessmentError } = await supabase
        .from('coach_player_assessments')
        .select('*')
        .eq('player_user_id', authUser.id)
        .order('updated_at', { ascending: false })

      if (assessmentError) {
        console.error('Coach assessment load error:', assessmentError)
        setCoachAssessments([])
      } else {
        setCoachAssessments(assessmentRows || [])
      }

      await loadVerificationData(authUser)
    } catch (error) {
      console.error('Performance load error:', error)
      alert(error.message || 'Failed to load performance data')
    } finally {
      setIsLoading(false)
    }
  }, [getOrCreateProfile, loadVerificationData])

  useEffect(() => {
    loadPageData()
  }, [loadPageData])

  const searchPlayers = async (keyword, setter) => {
    const term = keyword.trim()

    if (term.length < 2) {
      setter([])
      return
    }

    const { data: authData } = await supabase.auth.getUser()
    const currentUserId = authData?.user?.id

    const [registeredRes, publicRes] = await Promise.all([
      supabase
        .from('player_profiles')
        .select('id, user_id, display_name, profile_photo_url')
        .ilike('display_name', `%${term}%`)
        .limit(6),

      supabase
        .from('public_players')
        .select('id, name')
        .ilike('name', `%${term}%`)
        .limit(6),
    ])

    if (registeredRes.error) {
      console.error('Registered player search error:', registeredRes.error)
    }

    if (publicRes.error) {
      console.error('Public player search error:', publicRes.error)
    }

    const registeredPlayers = (registeredRes.data || [])
      .filter(player => player.user_id !== currentUserId)
      .map(player => ({
        id: `registered-${player.id}`,
        profileId: player.id,
        user_id: player.user_id,
        display_name: player.display_name,
        profile_photo_url: player.profile_photo_url || '',
        source: 'Account',
      }))

    const publicPlayers = (publicRes.data || []).map(player => ({
      id: `public-${player.id}`,
      publicId: player.id,
      user_id: null,
      display_name: player.name,
      profile_photo_url: '',
      source: 'Public player',
    }))

    const merged = [...registeredPlayers, ...publicPlayers]
      .filter(player => player.display_name)
      .slice(0, 8)

    setter(merged)
  }

  useEffect(() => {
    const timer = setTimeout(() => searchPlayers(form.partnerName, setPartnerSuggestions), 250)
    return () => clearTimeout(timer)
  }, [form.partnerName])

  useEffect(() => {
    const timer = setTimeout(() => searchPlayers(form.opponentName, setOpponent1Suggestions), 250)
    return () => clearTimeout(timer)
  }, [form.opponentName])

  useEffect(() => {
    const timer = setTimeout(() => searchPlayers(form.opponentName2, setOpponent2Suggestions), 250)
    return () => clearTimeout(timer)
  }, [form.opponentName2])

  const selectPlayer = (field, player) => {
    if (field === 'partner') {
      setForm(prev => ({ ...prev, partnerName: player.display_name, partnerUserId: player.user_id }))
      setPartnerSuggestions([])
    }

    if (field === 'opponent1') {
      setForm(prev => ({ ...prev, opponentName: player.display_name, opponentUserId: player.user_id }))
      setOpponent1Suggestions([])
    }

    if (field === 'opponent2') {
      setForm(prev => ({ ...prev, opponentName2: player.display_name, opponentUserId2: player.user_id }))
      setOpponent2Suggestions([])
    }
  }

  const stats = useMemo(
    () => calculateMatchStats(matches),
    [matches]
  )

  const visibleMatches = useMemo(() => {
    const combined = [
      ...upcomingMatches,
      ...matches,
    ]

    return combined
      .filter(match => {
        if (filterCategory !== 'All categories' && getMatchCategory(match) !== filterCategory) return false
        if (filterType === 'All') return true
        if (match.is_upcoming) return false
        return match.match_type === filterType
      })
      .sort((a, b) => {
        const dateA = new Date(`${a.match_date}T00:00:00`).getTime()
        const dateB = new Date(`${b.match_date}T00:00:00`).getTime()

        return sortOrder === 'Latest'
          ? dateB - dateA
          : dateA - dateB
      })
  }, [matches, upcomingMatches, filterType, filterCategory, sortOrder])

  const displayedMatches = useMemo(() => visibleMatches.slice(0, 5), [visibleMatches])

  const recommendations = useMemo(() => {
    // Do not generate recommendations from placeholder/default values.
    // Recommendations begin only after the player saves a self-assessment.
    if (!hasSkillRecord) return []

    const lowSkills = skills.filter(skill => skill.val < 70)

    const output = lowSkills.slice(0, 2).map(skill => ({
      icon: 'warning',
      type: 'warning',
      text: `${skill.name} (${skill.val}): ${getSkillAdvice(skill.name)}`,
    }))

    const bestSkill = [...skills].sort((a, b) => b.val - a.val)[0]

    if (bestSkill) {
      output.push({
        icon: 'success',
        type: 'success',
        text: `${bestSkill.name} (${bestSkill.val}): Strong skill. Keep maintaining it.`,
      })
    }

    if (matches.length > 0) {
      output.push({
        icon: stats.losses > stats.wins ? 'warning' : 'success',
        type: stats.losses > stats.wins ? 'warning' : 'success',
        text: `Record: ${stats.wins}W ${stats.losses}L. ${
          stats.losses > stats.wins
            ? 'Focus on consistency and reducing unforced errors.'
            : 'Good match record so far.'
        }`,
      })
    }

    return output
  }, [hasSkillRecord, skills, matches.length, stats.losses, stats.wins])

  const getMatchesForSchedule = scheduleId =>
    matches.filter(match => match.source_schedule_id === scheduleId)

  const getSuggestedNextRound = scheduleId => {
    const linked = getMatchesForSchedule(scheduleId)
    return `Round ${linked.length + 1}`
  }

  const openUpcomingEdit = item => {
    setEditingUpcoming(item)
    setUpcomingForm({
      date: item.match_date || new Date().toISOString().split('T')[0],
      type: item.schedule_type || 'Competition',
      title: item.title || '',
      matchType: item.match_type || 'Singles',
      startTime: item.start_time ? String(item.start_time).slice(0, 5) : '',
      endTime: item.end_time ? String(item.end_time).slice(0, 5) : '',
      venue: item.venue || '',
      notes: item.notes || '',
    })
    setShowUpcomingModal(true)
  }

  const openMatchDetailsFromUpcoming = item => {
    const matchType =
      upcomingForm.matchType ||
      item?.match_type ||
      'Singles'

    const date =
      upcomingForm.date ||
      item?.match_date ||
      new Date().toISOString().split('T')[0]

    setEditingId(null)
    setRemoveVideo(false)

    if (videoInputRef.current) {
      videoInputRef.current.value = ''
    }

    setSourceUpcomingMatch({
      ...item,
      title: upcomingForm.title || item?.title || '',
      schedule_type:
        upcomingForm.type ||
        item?.schedule_type ||
        'Competition',
      match_type: matchType,
      match_date: date,
      venue: upcomingForm.venue || item?.venue || '',
      notes: upcomingForm.notes || item?.notes || '',
    })

    setForm({
      ...emptyForm,
      type: matchType,
      category: MATCH_CATEGORIES.includes(item?.schedule_type) ? item.schedule_type : '',
      date,
      roundName: getSuggestedNextRound(item?.schedule_id),
      notes: '',
      equipmentUsed:
        getDefaultEquipment(equipmentOptions),
    })

    setShowUpcomingModal(false)
    setEditingUpcoming(null)
    setShowMatchModal(true)
  }

  const finishUpcomingEvent = async item => {
    if (!item?.schedule_id) return

    const linkedMatches = getMatchesForSchedule(item.schedule_id)

    if (linkedMatches.length === 0) {
      alert('Add at least one match result before finishing this event.')
      return
    }

    const confirmed = window.confirm(
      `Finish ${item.title || 'this event'}? It will be removed from Upcoming Matches, but all logged rounds will stay in Match History.`
    )

    if (!confirmed) return

    setIsSaving(true)

    try {
      const authUser = await getAuthUser()
      const currentMeta = decodeScheduleNotes(item.raw_notes || '')

      const { error } = await supabase
        .from('player_schedule')
        .update({
          notes: encodeScheduleNotes({
            notes:
              upcomingForm.notes ||
              item.notes ||
              currentMeta.notes ||
              '',
            endTime:
              upcomingForm.endTime ||
              item.end_time ||
              currentMeta.endTime ||
              '',
            activity:
              upcomingForm.title ||
              item.title ||
              currentMeta.activity ||
              '',
            matchType:
              upcomingForm.matchType ||
              item.match_type ||
              currentMeta.matchType ||
              'Singles',
            status: 'completed',
          }),
        })
        .eq('id', item.schedule_id)
        .eq('user_id', authUser.id)

      if (error) throw error

      setShowUpcomingModal(false)
      setEditingUpcoming(null)
      await loadPageData()
    } catch (error) {
      console.error('Finish upcoming event error:', error)
      alert(error.message || 'Failed to finish this event')
    } finally {
      setIsSaving(false)
    }
  }

  const saveUpcomingMatch = async () => {
    if (!editingUpcoming?.schedule_id) return

    if (!upcomingForm.title.trim()) {
      alert(
        upcomingForm.type === 'Competition'
          ? 'Please enter the competition name.'
          : 'Please enter the match title.'
      )
      return
    }

    setIsSaving(true)

    try {
      const authUser = await getAuthUser()

      const payload = {
        event_date: upcomingForm.date,
        event_time: upcomingForm.startTime || null,
        schedule_type: upcomingForm.type,
        title: upcomingForm.title.trim(),
        location: upcomingForm.venue.trim() || null,
        notes: encodeScheduleNotes({
          notes: upcomingForm.notes.trim(),
          endTime: upcomingForm.endTime,
          activity: upcomingForm.title.trim(),
          matchType: upcomingForm.matchType || 'Singles',
          status: editingUpcoming.schedule_status || 'scheduled',
        }),
      }

      const { error } = await supabase
        .from('player_schedule')
        .update(payload)
        .eq('id', editingUpcoming.schedule_id)
        .eq('user_id', authUser.id)

      if (error) throw error

      setShowUpcomingModal(false)
      setEditingUpcoming(null)
      setUpcomingForm(emptyUpcomingForm)
      await loadPageData()
    } catch (error) {
      console.error('Save upcoming match error:', error)
      alert(error.message || 'Failed to update upcoming match')
    } finally {
      setIsSaving(false)
    }
  }

  const openAdd = () => {
    setEditingId(null)
    setSourceUpcomingMatch(null)
    setRemoveVideo(false)
    setForm({
      ...emptyForm,
      equipmentUsed:
        getDefaultEquipment(equipmentOptions),
    })
    if (videoInputRef.current) videoInputRef.current.value = ''
    setShowMatchModal(true)
  }

  const openEdit = (match, event) => {
    event?.stopPropagation?.()
    setSourceUpcomingMatch(null)
    setRemoveVideo(false)
    if (videoInputRef.current) videoInputRef.current.value = ''
    setEditingId(match.id)
    setForm({
      type: match.match_type,
      category: match.match_category || '',
      date: match.match_date || new Date().toISOString().split('T')[0],
      partnerName: match.partner_name || '',
      partnerUserId: match.partner_user_id || null,
      opponentName: match.opponent_name || '',
      opponentUserId: match.opponent_user_id || null,
      opponentName2: match.opponent_name2 || '',
      opponentUserId2: match.opponent_user_id2 || null,
      score1: match.score1 || '',
      score2: match.score2 || '',
      score3: match.score3 || '',
      result: match.result || 'Win',
      roundName: match.round_name || '',
      notes: match.notes || '',
      equipmentUsed: match.equipment_used || null,
      videoFile: null,
      videoUrl: match.video_url || '',
      videoFileName: match.video_file_name || '',
    })
    setShowMatchModal(true)
  }

  const handleVideoUpload = event => {
    const file = event.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('video/')) {
      alert('Please upload a video file.')
      event.target.value = ''
      return
    }

    if (file.size > 50 * 1024 * 1024) {
      alert('Match video must be below 50MB.')
      event.target.value = ''
      return
    }

    setRemoveVideo(false)

    setForm(prev => ({
      ...prev,
      videoFile: file,
      videoUrl: URL.createObjectURL(file),
      videoFileName: file.name,
    }))
  }

  const uploadMatchVideo = async (authUser, file) => {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const filePath = `${authUser.id}/match_${Date.now()}_${safeName}`

    const { error } = await supabase.storage
      .from('profile-media')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type,
      })

    if (error) throw error

    const { data } = supabase.storage
      .from('profile-media')
      .getPublicUrl(filePath)

    return data.publicUrl
  }

  const handleSaveMatch = async () => {
    if (editingId && matches.some(match =>
      match.id === editingId && (match.added_by_role === 'coach' || match.coach_mirror_group_id || match.player_partner_mirror_source_id)
    )) {
      alert('Coach-added matches are read-only for players.')
      return
    }
    if (!form.opponentName.trim()) {
      alert('Please enter opponent name.')
      return
    }

    if (!isSingles(form.type) && !form.opponentName2.trim()) {
      alert('Please enter opponent 2 name for doubles.')
      return
    }

    if (!form.score1.trim()) {
      alert('Please enter at least set 1 score.')
      return
    }

    if (!calculatedResult) {
      alert('Enter valid scores in the format 21-18 (your score first). Complete or clear any partially entered sets.')
      return
    }

    setIsSaving(true)

    try {
      const authUser = await getAuthUser()
      const currentProfileId =
        profileId ||
        (await getOrCreateProfile(authUser))

      setProfileId(currentProfileId)

      // Warn before saving when this looks like a previously recorded match.
      // The server also checks the registered Singles opponent's perspective.
      const { data: duplicateCheck, error: duplicateError } = await supabase.rpc(
        'check_possible_duplicate_match',
        { p_match: {
          player_id: currentProfileId,
          match_type: form.type,
          match_date: form.date,
          opponent_name: form.opponentName.trim(),
          opponent_user_id: form.opponentUserId || null,
          opponent_name2: form.opponentName2.trim(),
          partner_name: form.partnerName.trim(),
          score1: form.score1.trim(),
          score2: form.score2.trim() || null,
          score3: form.score3.trim() || null,
          exclude_match_id: editingId || null,
        } }
      )
      if (duplicateError) throw new Error(`Could not check possible duplicate matches: ${duplicateError.message}`)
      if (Number(duplicateCheck?.count || 0) > 0) {
        const proceed = await askDuplicatePrompt()
        if (!proceed) return
      }

      let finalVideoUrl = removeVideo ? null : form.videoUrl || null
      let finalVideoFileName = removeVideo ? null : form.videoFileName || null

      if (!removeVideo && form.videoFile) {
        finalVideoUrl = await uploadMatchVideo(authUser, form.videoFile)
        finalVideoFileName = form.videoFile.name
      }

      const payload = {
        player_id: currentProfileId,
        match_type: form.type,
        match_category: form.category || null,
        match_date: form.date,
        partner_name: isSingles(form.type)
          ? null
          : form.partnerName.trim() || null,
        partner_user_id: isSingles(form.type)
          ? null
          : form.partnerUserId,
        opponent_name: form.opponentName.trim(),
        opponent_user_id: form.opponentUserId,
        opponent_name2: isSingles(form.type)
          ? null
          : form.opponentName2.trim() || null,
        opponent_user_id2: isSingles(form.type)
          ? null
          : form.opponentUserId2,
        score1: form.score1.trim(),
        score2: form.score2.trim() || null,
        score3: form.score3.trim() || null,
        result: calculatedResult,
        source_schedule_id: sourceUpcomingMatch?.schedule_id || null,
        round_name: form.roundName.trim() || null,
        notes: form.notes.trim() || null,
        equipment_used: form.equipmentUsed?.name
          ? {
              name: form.equipmentUsed.name,
              isMain: Boolean(form.equipmentUsed.isMain),
            }
          : null,
        video_url: finalVideoUrl,
        video_file_name: finalVideoFileName,
        updated_at: new Date().toISOString(),
      }

      if (editingId) {
        const { error } = await supabase
          .from('player_matches')
          .update(payload)
          .eq('id', editingId)

        if (error) throw error
      } else {
        const { data: newRow, error } = await supabase
          .from('player_matches')
          .insert(payload)
          .select('id')
          .single()

        if (error) throw error
        if (!isSingles(form.type) && form.partnerUserId && newRow?.id) {
          const { error: invitationError } = await supabase.rpc(
            'request_player_partner_match_mirror', { p_match_id: newRow.id }
          )
          if (invitationError) {
            console.error('Partner invitation could not be sent:', invitationError)
            alert('Your match was saved, but the partner confirmation request could not be created: ' + invitationError.message)
          }
        }
      }

      setShowMatchModal(false)
      setSourceUpcomingMatch(null)
      setRemoveVideo(false)
      setForm(emptyForm)

      if (videoInputRef.current) {
        videoInputRef.current.value = ''
      }

      await loadPageData()
    } catch (error) {
      console.error('Save match error:', error)
      alert(error.message || 'Failed to save match')
    } finally {
      setIsSaving(false)
    }
  }

  const createVerificationRequest = async () => {
    if (creatingVerification) return

    if (!hasSkillRecord) {
      alert('Please save your skill self-assessment first.')
      return
    }

    setCreatingVerification(true)

    try {
      const authUser = await getAuthUser()
      const currentProfileId =
        profileId ||
        (await getOrCreateProfile(authUser))

      setProfileId(currentProfileId)

      const { error: invalidateError } = await supabase
        .from('skill_verification_requests')
        .update({
          is_active: false,
          invalidated_at: new Date().toISOString(),
        })
        .eq('player_user_id', authUser.id)
        .eq('is_active', true)

      if (invalidateError) throw invalidateError

      const payload = {
        player_user_id: authUser.id,
        player_profile_id: currentProfileId,
        smash: Number(skills[0]?.val ?? 0),
        defense: Number(skills[1]?.val ?? 0),
        footwork: Number(skills[2]?.val ?? 0),
        drop_shot: Number(skills[3]?.val ?? 0),
        net_play: Number(skills[4]?.val ?? 0),
        serve: Number(skills[5]?.val ?? 0),
        is_active: true,
      }

      const { data, error } = await supabase
        .from('skill_verification_requests')
        .insert(payload)
        .select('*')
        .single()

      if (error) throw error

      setVerificationRequest(data)
      setVerificationSummary({
        playerCount: 0,
        coachCount: 0,
      })
      setVerificationAssessments([])
      setShowVerificationModal(true)
    } catch (error) {
      console.error('Create verification request error:', error)
      alert(error.message || 'Failed to create verification request')
    } finally {
      setCreatingVerification(false)
    }
  }

  // Use the same verification address for both sharing methods.
  const verificationShareUrl = verificationRequest?.token
    ? `${String(window.location.origin || '').trim().replace(/\/$/, '')}/verify-skill/${encodeURIComponent(verificationRequest.token)}`
    : ''

  const copyVerificationLink = async () => {
    if (!verificationShareUrl) return
    const url = verificationShareUrl

    try {
      await navigator.clipboard.writeText(url)
      alert('Verification link copied.')
    } catch (error) {
      console.error('Copy verification link error:', error)
      window.prompt('Copy this verification link:', url)
    }
  }

  const deleteVerification = async verificationId => {
    if (!verificationId || deletingVerificationId) return

    const confirmed = window.confirm(
      'Remove this verification from your Verification Details?'
    )

    if (!confirmed) return

    setDeletingVerificationId(verificationId)

    try {
      const authUser = await getAuthUser()

      const { error } = await supabase
        .from('skill_verifications')
        .delete()
        .eq('id', verificationId)
        .eq('request_id', verificationRequest?.id)

      if (error) throw error

      await loadVerificationData(authUser)
    } catch (error) {
      console.error('Delete verification error:', error)
      alert(error.message || 'Failed to remove this verification')
    } finally {
      setDeletingVerificationId(null)
    }
  }

  const generateSkillDescription = async () => {
    if (generatingSkillDescription) return
    setGeneratingSkillDescription(true)
    setSkillDescriptionError('')
    try {
      const ratingPayload = Object.fromEntries(SKILL_COLUMNS.map((skill, index) => [
        skill.column, Math.max(1, Math.min(100, Number(skillVals[index]) || 1)),
      ]))
      const { data, error } = await supabase.functions.invoke('shuttletrack-skill-writing', {
        method: 'POST',
        body: {
          ratings: ratingPayload,
          notes: skillWritingNotes.trim().slice(0, 1000),
          tone: skillWritingTone,
        },
      })
      if (error) {
        let detail = null
        try { detail = await error.context?.json?.() } catch { /* retain SDK message */ }
        throw new Error(detail?.error || error.message || 'Unable to generate description.')
      }
      if (!data?.description) throw new Error('AI did not return a description.')
      setDraftSkillDescription(String(data.description).slice(0, 1500))
    } catch (writeError) {
      console.error('AI skill description error:', writeError)
      setSkillDescriptionError(writeError.message || 'Unable to generate a description. You can write one manually.')
    } finally {
      setGeneratingSkillDescription(false)
    }
  }

  const handleUpdateSkills = async () => {
    setIsSaving(true)

    try {
      const authUser = await getAuthUser()
      const currentProfileId =
        profileId ||
        (await getOrCreateProfile(authUser))

      setProfileId(currentProfileId)

      // The first verified assessment is a permanent baseline.
      // Updating self-ratings must not invalidate the existing verification.

      const payload = {
        player_id: currentProfileId,
        smash: skillVals[0],
        defense: skillVals[1],
        footwork: skillVals[2],
        drop_shot: skillVals[3],
        net_play: skillVals[4],
        serve: skillVals[5],
        source: 'Self-reported',
        updated_by_name: user?.name || 'Player',
        updated_at: new Date().toISOString(),
      }

      const { error } = await supabase
        .from('player_skill_ratings')
        .upsert(payload, { onConflict: 'player_id' })

      if (error) throw error

      const { data: descriptionSaved, error: descriptionSaveError } = await supabase
        .from('player_profiles')
        .update({ skill_assessment_description: draftSkillDescription.trim().slice(0, 1500) })
        .eq('user_id', authUser.id)
        .select('skill_assessment_description')
        .single()
      // Skill scores have already saved. Do not report the entire assessment
      // as failed or lose the score update because the optional description
      // column/policy is not configured yet.
      if (descriptionSaveError) {
        console.warn('Optional skill description could not be saved:', descriptionSaveError)
        setSkillDescriptionError(
          'Your six skill ratings were saved, but the description was not saved. Please check the skill-description database setup and try again.'
        )
        window.alert('Skill ratings saved. The optional description could not be saved: ' + descriptionSaveError.message)
      } else {
        setSkillDescription(descriptionSaved?.skill_assessment_description || '')
        setSkillDescriptionError('')
      }

      const { data: refreshedHistory, error: historyError } = await supabase
        .from('player_skill_rating_history').select('*')
        .eq('player_id', currentProfileId).order('recorded_at', { ascending: true })
      if (historyError) console.error('Reload skill history error:', historyError)
      else setSkillHistory(refreshedHistory || [])

      setSkills(
        SKILL_COLUMNS.map((skill, index) => ({
          ...skill,
          val: skillVals[index],
        }))
      )
      setHasSkillRecord(true)
      // Keep original verification and verifier details; refresh from the database.
      await loadVerificationData(authUser)
      setShowSkillModal(false)
    } catch (error) {
      console.error('Save skills error:', error)
      alert(error.message || 'Failed to save skills')
    } finally {
      setIsSaving(false)
    }
  }

  // AI assists only: the player reviews and saves the generated plan manually.
  // Existing coach-assigned plans and skill verification are not modified.
  const generatePersonalPerformancePlan = async () => {
    if (generatingPersonalPlan || !user?.id || hasCoach) return
    if (planText.trim() && !window.confirm('Replace your current action-plan draft with an AI suggestion? Your saved plan will not change until you click Save Action Plan.')) return
    setGeneratingPersonalPlan(true)
    setPersonalPlanAIError('')
    try {
      const { data, error } = await supabase.functions.invoke('shuttletrack-ai-action-plan', {
        method: 'POST',
        body: {
          notes: aiPlanNotes.trim().slice(0, 800),
          tone: aiPlanTone,
        },
      })
      if (error) {
        let detail = null
        try { detail = await error.context?.json?.() } catch { /* keep SDK error */ }
        throw new Error(detail?.error || detail?.message || error.message || 'Unable to generate an action plan.')
      }
      if (!data?.plan || !String(data.plan).trim()) {
        throw new Error('AI did not return an action plan.')
      }
      // A successful generation starts a NEW UNSAVED draft. Never update Supabase
      // until Save Action Plan is clicked. Cancel Edit restores the saved record.
      setPlanText(String(data.plan).trim().slice(0, 1000))
      setPlanDeadline('')
      setPlanCompletion(0)
      setEditingPersonalPlan(true)
      setShowPersonalPlanAIModal(false)
    } catch (planError) {
      console.error('Generate personal action plan error:', planError)
      setPersonalPlanAIError(planError.message || 'AI unavailable. You can still write your plan manually.')
    } finally {
      setGeneratingPersonalPlan(false)
    }
  }

  const savePersonalPerformancePlan = async () => {
    if (savingPersonalPlan) return
    if (!planText.trim()) return alert('Please enter your performance action plan.')
    if (!planDeadline) return alert('Please select a deadline.')
    setSavingPersonalPlan(true)
    try {
      const authUser = await getAuthUser()
      const { data, error } = await supabase.from('player_performance_action_plans').upsert({
        user_id: authUser.id,
        plan_text: planText.trim(),
        deadline: planDeadline,
        completion_rate: planCompletion,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' }).select('*').single()
      if (error) throw error
      setPersonalPlan(data)
      setPlanText(data.plan_text || '')
      setPlanDeadline(data.deadline || '')
      setPlanCompletion(Number(data.completion_rate || 0))
      setEditingPersonalPlan(false)
    } catch (error) {
      console.error('Save personal performance plan error:', error)
      alert(error.message || 'Failed to save performance plan.')
    } finally {
      setSavingPersonalPlan(false)
    }
  }

  const updatePerformanceActionCompletion =
    async (
      progressItem,
      completionRate
    ) => {
      if (
        !progressItem?.id ||
        savingActionPlanId
      ) {
        return
      }

      const nextCompletion =
        Math.max(
          0,
          Math.min(
            100,
            Number(
              completionRate
            ) || 0
          )
        )

      const currentPlans =
        decodeActionPlans(
          progressItem.coach_comment
        )

      const nextCoachComment =
        encodeActionPlans({
          performance:
            currentPlans.performance,
          performanceDeadline:
            currentPlans.performanceDeadline,
          performanceCompletion:
            nextCompletion,
          performanceReviewDate: getSectionReviewDate(progressItem, 'performance'),
          fitnessReviewDate: getSectionReviewDate(progressItem, 'fitness'),
          fitness:
            currentPlans.fitness,
          fitnessDeadline:
            currentPlans.fitnessDeadline,
          fitnessCompletion:
            currentPlans.fitnessCompletion,
        })

      setSavingActionPlanId(
        progressItem.id
      )

      try {
        const authUser =
          await getAuthUser()

        const {
          data,
          error,
        } = await supabase
          .from(
            'coach_player_progress'
          )
          .update({
            coach_comment:
              nextCoachComment,
            updated_at:
              new Date().toISOString(),
          })
          .eq(
            'id',
            progressItem.id
          )
          .eq(
            'player_user_id',
            authUser.id
          )
          .select(`
            id,
            coach_user_id,
            progress_status,
            focus_area,
            coach_comment,
            next_review_date,
            updated_at
          `)

        if (error) {
          throw error
        }

        const updatedRow =
          data?.[0] || null

        if (!updatedRow) {
          throw new Error(
            'Your account does not currently have permission to update this action plan completion rate.'
          )
        }

        setCoachProgress(
          current =>
            current.map(item =>
              item.id ===
              updatedRow.id
                ? updatedRow
                : item
            )
        )
      } catch (error) {
        console.error(
          'Update action plan completion error:',
          error
        )

        alert(
          error.message ||
            'Failed to update action plan completion.'
        )
      } finally {
        setSavingActionPlanId(
          null
        )
      }
    }

  const SuggestionBox = ({ items, onSelect }) => {
    if (!items.length) return null

    return (
      <div
        style={{
          border: `1px solid ${C.line}`,
          borderRadius: 10,
          background: '#FFFFFF',
          marginTop: 6,
          overflow: 'hidden',
          boxShadow: '0 10px 25px rgba(15, 23, 42, 0.08)',
        }}
      >
        {items.map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item)}
            style={{
              width: '100%',
              border: 'none',
              background: '#FFFFFF',
              padding: '10px 12px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              cursor: 'pointer',
              textAlign: 'left',
              color: '#0D1B3E',
            }}
          >
            <span
              className={styles.av}
              style={{
                width: 28,
                height: 28,
                fontSize: 12,
                background: '#E8EFFE',
                color: '#1A5FFF',
                WebkitTextFillColor: '#1A5FFF',
                border: '1px solid #D8E4FF',
                flexShrink: 0,
              }}
            >
              {getInitials(item.display_name)}
            </span>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: '#0D1B3E',
                  WebkitTextFillColor: '#0D1B3E',
                  lineHeight: 1.25,
                }}
              >
                {item.display_name}
              </div>
            </div>

            <span
              style={{
                fontSize: 13,
                color: '#8892A4',
                WebkitTextFillColor: '#8892A4',
                marginLeft: 'auto',
                flexShrink: 0,
              }}
            >
              {item.source || 'Account'}
            </span>
          </button>
        ))}
      </div>
    )
  }

  // Shared match table for the 5-row preview and full history popup.
  const renderMatchTable = rows => (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th style={{ width: 100 }}>Date</th>
                <th>Opponent</th>
                <th style={{ width: 135 }}>Type</th>
                <th style={{ width: 130 }}>Category</th>
                <th style={{ width: 180 }}>Score</th>
                <th style={{ width: 80, textAlign: 'center' }}>Result</th>
                <th style={{ width: 60 }}>Video</th>
              </tr>
            </thead>

            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan="7">
                    <div
                      style={{
                        padding: 38,
                        textAlign: 'center',
                        color: C.muted,
                      }}
                    >
                      <div style={{ fontSize: 34, marginBottom: 10 }}>🏸</div>
                      <div style={{ fontWeight: 700, color: C.text }}>
                        No matches logged yet
                      </div>
                      <div style={{ marginTop: 6, fontSize: 14 }}>
                        Start by adding your first match to see your win rate and progress.
                      </div>
                      <button
                        className={styles.btnPrimary}
                        style={{ marginTop: 14 }}
                        onClick={openAdd}
                      >
                        Log First Match
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map(match => {
                  if (match.is_upcoming) {
                    return (
                      <tr
                        key={match.id}
                        onClick={() => openUpcomingEdit(match)}
                        style={{ cursor: 'pointer' }}
                      >
                        <td style={{ color: C.muted, fontSize: 14 }}>
                          {fmtDate(match.match_date)}
                        </td>

                        <td>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              minWidth: 0,
                            }}
                          >
                            <div
                              className={styles.av}
                              style={{
                                width: 28,
                                height: 28,
                                fontSize: 12,
                                flexShrink: 0,
                              }}
                            >
                              {getInitials(match.title)}
                            </div>

                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, color: C.text }}>
                                {match.title}
                              </div>

                              <div
                                style={{
                                  marginTop: 2,
                                  fontSize: 12,
                                  color: C.muted,
                                }}
                              >
                                {match.schedule_type}
                                {match.venue ? ` • ${match.venue}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td>
                          <span
                            className={
                              match.match_type?.includes('Double')
                                ? styles.badgePurple
                                : styles.badgeBlue
                            }
                          >
                            {match.match_type || 'Singles'}
                          </span>
                        </td>

                        <td><span className={styles.badgeBlue}>{getMatchCategory(match)}</span></td>

                        <td style={{ fontSize: 14, color: C.muted }}>—</td>

                        <td style={{ textAlign: 'center' }}>
                          <span className={styles.badgeBlue}>Upcoming</span>
                        </td>

                        <td style={{ textAlign: 'center', color: C.muted }}>
                          —
                        </td>

                      </tr>
                    )
                  }

                  return (
                    <tr
                      key={match.id}
                      onClick={() => {
                        setViewMatch(match)
                        setShowViewModal(true)
                      }}
                      style={{ cursor: 'pointer' }}
                    >
                      <td style={{ color: C.muted, fontSize: 14 }}>
                          {fmtDate(match.match_date)}
                        </td>

                      <td>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <div
                            className={styles.av}
                            style={{
                              width: 28,
                              height: 28,
                              fontSize: 12,
                            }}
                          >
                            {getInitials(getDisplayName(match))}
                          </div>

                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, color: C.text }}>
                              {getDisplayName(match)}
                            </div>

                            {match.round_name && (
                              <div
                                style={{
                                  marginTop: 2,
                                  fontSize: 12,
                                  color: C.muted,
                                }}
                              >
                                {match.round_name}
                              </div>
                            )}
                          </div>

                          {match.coach_notes?.length > 0 && (
                            <span
                              title="Coach note available"
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                color: '#7C3AED',
                                background:
                                  'color-mix(in srgb, #7C3AED 12%, var(--card, #FFFFFF))',
                                borderRadius: 999,
                                padding: '2px 6px',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              Coach note
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <span
                          className={
                            match.match_type.includes('Double')
                              ? styles.badgePurple
                              : styles.badgeBlue
                          }
                        >
                          {match.match_type}
                        </span>
                      </td>

                      <td><span className={styles.badgeBlue}>{getMatchCategory(match)}</span></td>

                      <td
                        style={{
                          fontWeight: 600,
                          fontSize: 14,
                          color: C.text,
                        }}
                      >
                        {scoreText(match)}
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        <span
                          className={
                            match.result === 'Win'
                              ? styles.badgeGreen
                              : match.result === 'Tied'
                                ? styles.badgeBlue
                                : styles.badgeRed
                          }
                        >
                          {match.result}
                        </span>
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        {match.video_url ? (
                          <span style={{ fontSize: 16 }} title="Has video">
                            🎬
                          </span>
                        ) : (
                          <span style={{ fontSize: 14, color: C.muted }}>
                            —
                          </span>
                        )}
                      </td>

                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
  )

  if (isLoading && !showLoader) {
    return null
  }

  if (showLoader) {
    return (
      <div className={styles.card}>
        <Loader text="Loading performance..." />
      </div>
    )
  }

  return (
    <div className={styles.playerReadablePage}>
      <style>{`
        .performanceTimelineGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: stretch; }
        .performanceTimelineGrid > * { min-width: 0; }
        .performanceTimelineGrid .performanceCoachFeedbackGrid { grid-template-columns: minmax(0, 1fr) !important; }
        .performanceTimelineGrid .performanceCoachActionPlan { grid-column: auto !important; background: color-mix(in srgb, #1A5FFF 10%, var(--card, #FFFFFF)) !important; border-color: color-mix(in srgb, #1A5FFF 20%, var(--line, #EEF1F8)) !important; }
        .performanceTimelineGrid .performanceCoachFeedbackGrid > div { min-width: 0; }
        .performanceTimelineGrid .performanceCoachFeedbackGrid > div:first-child { background: color-mix(in srgb, #7C3AED 8%, var(--card, #FFFFFF)) !important; }
        @media (max-width: 900px) {
          .performanceTimelineGrid { grid-template-columns: minmax(0, 1fr); }
          .performancePlanInputs { grid-template-columns: minmax(0, 1fr) !important; }
        }
        .performanceVerificationNote {
          font-size: 14px !important;
        }

        .performanceCoachFeedback [style*='font-size: 12px'],
        .performanceCoachFeedback [style*='font-size: 13px'] {
          font-size: 14px !important;
        }

        .performanceCoachFeedback [style*='font-size: 14px'],
        .performanceCoachFeedback [style*='font-size: 14px'] {
          font-size: 14px !important;
        }

        .performanceRecommendation {
          font-size: 14px !important;
          font-weight: 400 !important;
        }

        .performanceCoachFeedbackGrid {
          display: grid;
          grid-template-columns:
            minmax(160px, 0.75fr)
            minmax(280px, 1.5fr)
            minmax(160px, 0.75fr);
          gap: 10px;
          margin-top: 12px;
          width: 100%;
          min-width: 0;
        }

        .performanceCoachFeedbackGrid > div {
          min-width: 0;
          max-width: 100%;
          box-sizing: border-box;
        }

        .performanceCoachFeedbackGrid input[type='range'] {
          width: 100%;
          max-width: 100%;
          min-width: 0;
        }

        .performanceCoachActionPlanText {
          overflow-wrap: anywhere;
          word-break: break-word;
        }

        .performanceDueStamp {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 24px;
          padding: 3px 9px;
          border: 2px solid currentColor;
          border-radius: 7px;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.8px;
          line-height: 1;
          text-transform: uppercase;
          white-space: nowrap;
          box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent);
        }

        @media (max-width: 900px) {
          .performanceCoachFeedbackGrid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .performanceCoachActionPlan {
            grid-column: 1 / -1;
          }
        }

        @media (max-width: 640px) {
          .performanceCoachFeedback {
            overflow: hidden;
          }

          .performanceCoachFeedback [aria-label^='Action plan status'] {
            width: min(76%, 240px) !important;
            min-height: 64px !important;
            padding: 8px 12px !important;
            font-size: 24px !important;
            letter-spacing: 2.5px !important;
            border-width: 4px !important;
          }

          .performanceCoachFeedbackGrid {
            grid-template-columns: minmax(0, 1fr);
          }

          .performanceCoachActionPlan {
            grid-column: auto;
          }

          .performanceCoachFeedback > div,
          .performanceCoachFeedbackGrid,
          .performanceCoachFeedbackGrid > div {
            width: 100%;
            max-width: 100%;
            min-width: 0;
          }

          .performanceMatchModal,
          .performanceMatchModal > *,
          .performanceMatchTopGrid,
          .performanceMatchTopGrid > *,
          .performanceMatchScoreGrid,
          .performanceMatchScoreGrid > *,
          .performanceMatchResultGrid,
          .performanceMatchResultGrid > * {
            min-width: 0 !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
          }

          .performanceMatchModal input,
          .performanceMatchModal select,
          .performanceMatchModal textarea,
          .performanceMatchModal button {
            min-width: 0 !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
          }

          .performanceMatchModal input[type="date"] {
            width: 100% !important;
            min-width: 0 !important;
            max-width: 100% !important;
          }

          .performanceMatchTopGrid,
          .performanceMatchResultGrid {
            grid-template-columns: minmax(0, 1fr) !important;
          }
            
          .performanceMatchScoreGrid {
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
          }
        }
      `}</style>

      <div className={styles.pageHead}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
          }}
        >
          <div>
            <div className={styles.pageTitle}>Performance</div>
            <div className={styles.pageSub}>
              Match records, results, and skill progress
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button className={styles.btnPrimary} onClick={openAdd}>
              <MiniIcon
                type="plus"
                color="var(--add-icon-color, currentColor)"
              />
              Log Match
            </button>

            <NotificationBell
              supabase={supabase}
              userId={user?.id}
              title="Performance notifications"
              sourceTypes={PERFORMANCE_NOTIFICATION_TYPES}
            />
          </div>
        </div>
      </div>

      <div className={styles.g4} style={{ marginBottom: 16 }}>
        <div className={styles.metric}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#E8EFFE',
              color: '#1A5FFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 10,
            }}
          >
            <MiniIcon type="matches" color="#1A5FFF" />
          </div>
          <div
            className={styles.metricVal}
            style={{
              color: '#1A5FFF',
              WebkitTextFillColor: '#1A5FFF',
            }}
          >
            {matches.length}
          </div>
          <div className={styles.metricLbl}>Total matches</div>
        </div>

        <div className={styles.metric}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#DDF8EF',
              color: '#00C48C',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 10,
            }}
          >
            <MiniIcon type="win" color="#00C48C" />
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
          <div className={styles.metricLbl} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            Win rate
            <MetricFormulaInfo label="Win rate" formula="(Matches won ÷ Total matches played) × 100"
              example="Winning 6 out of 10 matches gives a win rate of 60%." />
          </div>
        </div>

        <div className={styles.metric}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#E8EFFE',
              color: '#1A5FFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 10,
            }}
          >
            <MiniIcon type="score" color="#1A5FFF" />
          </div>
          <div
            className={styles.metricVal}
            style={{
              color: '#1A5FFF',
              WebkitTextFillColor: '#1A5FFF',
            }}
          >
            {stats.averageScorePerSet}
          </div>
          <div className={styles.metricLbl} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            Avg score/set
            <MetricFormulaInfo label="Avg score/set" formula="Total points scored ÷ Total recorded sets"
              example="Scoring 21, 15 and 18 points in three sets gives an average of 18 points per set." />
          </div>
        </div>

        <div className={styles.metric}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#FEF3C7',
              color: '#F59E0B',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 10,
            }}
          >
            <MiniIcon type="streak" color="#F59E0B" />
          </div>
          <div
            className={styles.metricVal}
            style={{
              color: '#F59E0B',
              WebkitTextFillColor: '#F59E0B',
            }}
          >
            {stats.bestWinStreak}W
          </div>
          <div className={styles.metricLbl}>Best win streak</div>
        </div>
      </div>

      <div className={styles.card} style={{ marginBottom: 16 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 14,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (visibleMatches.length > 5) {
                setShowAllMatches(true)
              }
            }}
            title={
              visibleMatches.length > 5
                ? 'View all matches'
                : undefined
            }
            style={{
              border: 'none',
              background: 'transparent',
              padding: 0,
              margin: 0,
              textAlign: 'left',
              cursor:
                visibleMatches.length > 5
                  ? 'pointer'
                  : 'default',
              color: 'inherit',
            }}
          >
            <div className={styles.cardTitle}>
              Match history — upcoming and completed matches
            </div>

            {visibleMatches.length > 5 && (
              <div
                style={{
                  marginTop: 3,
                  fontSize: 12,
                  color: C.muted,
                  fontWeight: 500,
                }}
              >
                {`Showing latest 5 of ${visibleMatches.length} matches`}
              </div>
            )}
          </button>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {visibleMatches.length > 5 && (
              <button
                type="button"
                className={styles.btnOutline}
                onClick={() =>
                  setShowAllMatches(true)
                }
                style={{
                  height: 36,
                  fontSize: 13,
                  whiteSpace: 'nowrap',
                }}
              >
                View all
              </button>
            )}

            <select
              className={styles.formSelect}
              value={filterType}
              onChange={e => setFilterType(e.target.value)}
              style={{ width: 155, height: 36 }}
            >
              <option>All</option>
              {MATCH_TYPES.map(type => (
                <option key={type}>{type}</option>
              ))}
            </select>

            <select
              className={styles.formSelect}
              aria-label="Match category filter"
              value={filterCategory}
              onChange={e => setFilterCategory(e.target.value)}
              style={{ width: 155, height: 36 }}
            >
              <option>All categories</option>
              {[...MATCH_CATEGORIES, '-'].map(category => <option key={category}>{category}</option>)}
            </select>

            <select
              className={styles.formSelect}
              value={sortOrder}
              onChange={e => setSortOrder(e.target.value)}
              style={{ width: 120, height: 36 }}
            >
              <option>Latest</option>
              <option>Oldest</option>
            </select>
          </div>
        </div>

        {renderMatchTable(displayedMatches)}
      </div>

      {showAllMatches && (
        <div className={styles.modalOverlay} onClick={event => {
          if (event.target === event.currentTarget) setShowAllMatches(false)
        }}>
          <div className={styles.modal} style={{ width: 'min(1100px, 96vw)', maxWidth: '96vw', maxHeight: '88vh', overflowY: 'auto' }}>
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>All Match History</div>
              <button type="button" className={styles.modalClose} aria-label="Close all match history" onClick={() => setShowAllMatches(false)}>✕</button>
            </div>
            <div style={{ color: C.muted, fontSize: 13, marginBottom: 12 }}>
              Showing {visibleMatches.length} match{visibleMatches.length === 1 ? '' : 'es'} · Use the filters on the Performance page to refine this list.
            </div>
            {renderMatchTable(visibleMatches)}
            <div style={{ marginTop: 18, textAlign: 'right' }}>
              <button type="button" className={styles.btnOutline} onClick={() => setShowAllMatches(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      <div className="performanceTimelineGrid">
        <div className={styles.card}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
            <div className={styles.cardTitle} style={{ marginBottom: 0 }}>
              {showSkillDevelopment ? 'Performance Development' : 'Skill self-assessment'}
            </div>
            <button
              type="button"
              className={styles.btnOutline}
              onClick={() => setShowSkillDevelopment(current => !current)}
              aria-label={showSkillDevelopment ? 'Flip to skill self-assessment' : 'Flip to performance development'}
              title={showSkillDevelopment ? 'View skill self-assessment' : 'View performance development'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', flexShrink: 0, fontSize: 13 }}
            >
              <span aria-hidden="true">↻</span>
              <span>{showSkillDevelopment ? 'Back to skills' : 'Flip'}</span>
            </button>
          </div>
          {showSkillDevelopment ? (
            <PerformanceTimeline records={skillHistory} />
          ) : (
            <>

          {skills.map(skill => {
            const latestCoachAssessment = coachAssessments[0] || null

            return (
              <PerformanceComparisonRow
                key={skill.name}
                label={skill.name}
                playerValue={skill.val}
                coachValue={latestCoachAssessment?.[skill.column]}
                verifierLabel="Coach"
                verifierColor="#7C3AED"
              />
            )
          })}

          <div
            style={{
              marginTop: 16,
              paddingTop: 14,
              borderTop: `1px solid ${C.line}`,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: C.text,
                    marginBottom: 4,
                  }}
                >
                  Verification
                </div>

                {verificationRequest ? (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {verificationSummary.playerCount > 0 && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: '#059669',
                          background: '#ECFDF5',
                          borderRadius: 999,
                          padding: '4px 8px',
                        }}
                      >
                        ✓ Verified by {verificationSummary.playerCount} Player{verificationSummary.playerCount === 1 ? '' : 's'}
                      </span>
                    )}

                    {verificationSummary.coachCount > 0 && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: '#7C3AED',
                          background: '#F3E8FF',
                          borderRadius: 999,
                          padding: '4px 8px',
                        }}
                      >
                        ✓ Verified by {verificationSummary.coachCount} Coach{verificationSummary.coachCount === 1 ? '' : 'es'}
                      </span>
                    )}

                    {verificationSummary.playerCount === 0 &&
                      verificationSummary.coachCount === 0 && (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: '#D97706',
                            background: '#FFF7ED',
                            borderRadius: 999,
                            padding: '4px 8px',
                          }}
                        >
                          Pending verification
                        </span>
                      )}
                  </div>
                ) : (
                  <div>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#D97706',
                        background: '#FFF7ED',
                        borderRadius: 999,
                        padding: '4px 8px',
                      }}
                    >
                      Not verified
                    </span>
                    <div
                      style={{
                        marginTop: 5,
                        fontSize: 12,
                        color: C.muted,
                      }}
                    >
                      Self-assessment only
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  className={styles.btnOutline}
                  style={{ fontSize: 14, padding: '7px 14px' }}
                  onClick={() => {
                    setSkillVals(
                      hasSkillRecord
                        ? skills.map(skill => skill.val)
                        : SKILL_COLUMNS.map(() => 1)
                    )
                    setExpandedSkillDemo(null)
                    setDraftSkillDescription(skillDescription)
                    setSkillWritingNotes('')
                    setSkillDescriptionError('')
                    setShowSkillModal(true)
                  }}
                >
                  {hasSkillRecord ? 'Update skills' : 'Assess skills'}
                </button>

                {verificationAssessments.length > 0 && (
                  <button
                    className={styles.btnOutline}
                    style={{ fontSize: 14, padding: '7px 14px' }}
                    onClick={() => setShowVerificationDetailsModal(true)}
                  >
                    View verification
                  </button>
                )}

                <button
                  className={styles.btnPrimary}
                  style={{ fontSize: 14, padding: '7px 14px' }}
                  onClick={() => {
                    if (verificationRequest) {
                      setShowVerificationModal(true)
                    } else {
                      createVerificationRequest()
                    }
                  }}
                  disabled={creatingVerification}
                >
                  {creatingVerification
                    ? 'Creating...'
                    : verificationRequest
                      ? 'Share verification'
                      : 'Verify skills'}
                </button>
              </div>
            </div>
          </div>


          <div
            className="performanceVerificationNote"
            style={{ marginTop: 10, fontSize: 13, color: C.muted, lineHeight: 1.5 }}
          >
            Initial skill verification is optional and provides a baseline assessment.
            Later skill updates remain self-assessed and do not reset that baseline.
            The purple marker shows your coach&apos;s latest rating; original verified
            scores remain in Verification Details.
          </div>

            </>
          )}
        </div>
        {hasSkillRecord ? (
          <div className={styles.card}>
            <div className={styles.cardTitle}>Recommendations</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {recommendations.map((item, index) => (
                <div
                  key={index}
                  className={`${
                    item.type === 'success'
                      ? styles.alertSuccess
                      : styles.alertWarning
                  } performanceRecommendation`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    minHeight: 52,
                    paddingTop: 10,
                    paddingBottom: 10,
                  }}
                >
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background:
                        item.type === 'success'
                          ? '#DDF8EF'
                          : '#FFF3D6',
                      color:
                        item.type === 'success'
                          ? '#059669'
                          : '#D97706',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <MiniIcon
                      type={item.icon}
                      color={
                        item.type === 'success'
                          ? '#059669'
                          : '#D97706'
                      }
                      size={16}
                    />
                  </span>

                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'block',
                      lineHeight: 1.45,
                      padding: 0,
                    }}
                  >
                    {item.text}
                  </span>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: C.muted, lineHeight: 1.5 }}>
                ✦ View AI Insights to get a detailed breakdown.
              </span>
              <button type="button" className={styles.btnPrimary} onClick={openAIInsights}>
                ✨ {aiInsight ? 'View AI Insights' : 'Generate AI Insights'}
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.card} style={{ minWidth: 0 }}>
            <div className={styles.cardTitle}>Recommendations</div>
            <div style={{ color: C.muted, marginTop: 12 }}>Save a skill self-assessment to see recommendations.</div>
          </div>
        )}
      </div>
      <div style={{ marginTop: 16 }}>
      {hasCoach && (
        <div
          className={`${styles.card} performanceCoachFeedback`}
          style={{ minWidth: 0 }}
        >
          <div className={styles.cardTitle}>Coach Feedback</div>
        {coachProgress.length === 0 && !coachAssessments[0]?.performance_comment && (
          <div style={{ color: C.muted, padding: 18 }}>No coach feedback has been added yet.</div>
        )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {coachProgress.map(item => {
              const actionPlans = decodeActionPlans(item.coach_comment)

              const deadlineStatus =
                getActionPlanDeadlineStatus(
                  actionPlans.performanceDeadline,
                  actionPlans.performanceCompletion
                )

              const matchingAssessment =
                coachAssessments.find(
                  assessment =>
                    String(assessment.coach_user_id || '') ===
                    String(item.coach_user_id || '')
                ) ||
                coachAssessments[0] ||
                null

              return (
                <div
                  key={item.id}
                  style={{
                    position: 'relative',
                    padding: 14,
                    background: C.soft,
                    borderRadius: 12,
                    borderLeft: '3px solid #1A5FFF',
                    overflow: 'hidden',
                  }}
                >
                  {deadlineStatus && (
                    <div
                      aria-label={`Action plan status: ${deadlineStatus.label}`}
                      style={{
                        position: 'absolute',
                        left: '50%',
                        top: '50%',
                        transform: 'translate(-50%, -50%) rotate(-18deg)',
                        zIndex: 4,
                        width: 'min(72%, 360px)',
                        minHeight: 84,
                        padding: '10px 18px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: `5px double ${deadlineStatus.color}`,
                        borderRadius: 12,
                        color: deadlineStatus.color,
                        background: 'transparent',
                        fontSize:
                          deadlineStatus.label === 'DUE TODAY'
                            ? 34
                            : 38,
                        fontWeight: 900,
                        letterSpacing: 4,
                        lineHeight: 1,
                        textTransform: 'uppercase',
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                        opacity: 0.42,
                        pointerEvents: 'none',
                        userSelect: 'none',
                        boxSizing: 'border-box',
                      }}
                    >
                      {deadlineStatus.label}
                    </div>
                  )}

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                      marginBottom: 10,
                    }}
                  >
                    <span className={styles.badgeBlue}>
                      {item.progress_status || 'Not reviewed'}
                    </span>

                    <span style={{ fontSize: 13, color: C.muted }}>
                      {item.updated_at
                        ? new Date(item.updated_at).toLocaleDateString('en-MY', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : ''}
                    </span>
                  </div>

                  <div
                    style={{
                      fontSize: 14,
                      color: C.text,
                      lineHeight: 1.65,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {matchingAssessment?.performance_comment ||
                      'No performance feedback provided.'}
                  </div>

                  <div className="performanceCoachFeedbackGrid">
                    <div
                      style={{
                        background: C.card,
                        border: `1px solid ${C.line}`,
                        borderRadius: 10,
                        padding: '10px 12px',
                      }}
                    >
                      <div style={{ fontSize: 12, color: C.muted, marginBottom: 3 }}>
                        Focus area
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>
                        {item.focus_area || 'Not set'}
                      </div>
                    </div>

                    <div
                      className="performanceCoachActionPlan"
                      style={{
                        position: 'relative',
                        background: C.card,
                        border: `1px solid ${C.line}`,
                        borderRadius: 10,
                        padding: '10px 12px',
                        minWidth: 0,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12,
                          color: C.muted,
                          marginBottom: 3,
                        }}
                      >
                        Performance action plan
                      </div>

                      <div
                        className="performanceCoachActionPlanText"
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          color: C.text,
                          lineHeight: 1.55,
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {actionPlans.performance ||
                          'No performance action plan set.'}
                      </div>

                      {actionPlans.performance && (
                        <>
                          <div
                            style={{
                              marginTop: 10,
                              paddingTop: 9,
                              borderTop:
                                `1px solid ${C.line}`,
                              display: 'flex',
                              justifyContent:
                                'space-between',
                              gap: 10,
                              flexWrap: 'wrap',
                              fontSize: 14,
                              color: C.muted,
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                flexWrap: 'wrap',
                                minWidth: 0,
                              }}
                            >
                              <span>
                                Deadline:{' '}
                                <strong
                                  style={{
                                    fontWeight: 700,
                                    color: C.text,
                                  }}
                                >
                                  {actionPlans.performanceDeadline
                                    ? new Date(
                                        `${actionPlans.performanceDeadline}T00:00:00`
                                      ).toLocaleDateString(
                                        'en-MY',
                                        {
                                          day: 'numeric',
                                          month: 'short',
                                          year: 'numeric',
                                        }
                                      )
                                    : 'Not set'}
                                </strong>
                              </span>

                            </div>

                            <span
                              style={{
                                fontSize: 14,
                                fontWeight: 700,
                                color:
                                  deadlineStatus?.label === 'COMPLETED'
                                    ? '#059669'
                                    : '#1A5FFF',
                              }}
                            >
                              {actionPlans.performanceCompletion}%
                            </span>
                          </div>

                          <div
                            style={{
                              marginTop: 8,
                            }}
                          >
                            <input
                              type="range"
                              min="0"
                              max="100"
                              step="5"
                              value={
                                actionPlans.performanceCompletion
                              }
                              disabled={
                                savingActionPlanId ===
                                item.id
                              }
                              onChange={event => {
                                const nextValue =
                                  Number(
                                    event.target.value
                                  )

                                setCoachProgress(
                                  current =>
                                    current.map(
                                      progress =>
                                        progress.id ===
                                        item.id
                                          ? {
                                              ...progress,
                                              coach_comment:
                                                encodeActionPlans(
                                                  {
                                                    performance:
                                                      actionPlans.performance,
                                                    performanceDeadline:
                                                      actionPlans.performanceDeadline,
                                                    performanceCompletion:
                                                      nextValue,
                                                    performanceReviewDate: getSectionReviewDate(progress, 'performance'),
                                                    fitnessReviewDate: getSectionReviewDate(progress, 'fitness'),
                                                    fitness:
                                                      actionPlans.fitness,
                                                    fitnessDeadline:
                                                      actionPlans.fitnessDeadline,
                                                    fitnessCompletion:
                                                      actionPlans.fitnessCompletion,
                                                  }
                                                ),
                                            }
                                          : progress
                                    )
                                )
                              }}
                              onMouseUp={event =>
                                updatePerformanceActionCompletion(
                                  item,
                                  event.currentTarget.value
                                )
                              }
                              onTouchEnd={event =>
                                updatePerformanceActionCompletion(
                                  item,
                                  event.currentTarget.value
                                )
                              }
                              onKeyUp={event => {
                                if (
                                  [
                                    'ArrowLeft',
                                    'ArrowRight',
                                    'Home',
                                    'End',
                                    'PageUp',
                                    'PageDown',
                                  ].includes(
                                    event.key
                                  )
                                ) {
                                  updatePerformanceActionCompletion(
                                    item,
                                    event.currentTarget.value
                                  )
                                }
                              }}
                              style={{
                                width: '100%',
                                accentColor:
                                  '#1A5FFF',
                                cursor:
                                  savingActionPlanId ===
                                  item.id
                                    ? 'wait'
                                    : 'pointer',
                              }}
                            />

                            <div
                              style={{
                                display: 'flex',
                                justifyContent:
                                  'space-between',
                                marginTop: 4,
                                fontSize: 12,
                                color: C.muted,
                              }}
                            >
                              <span>0%</span>
                              <span>50%</span>
                              <span>100%</span>
                            </div>

                            <div
                              style={{
                                marginTop: 6,
                                fontSize: 13,
                                color: C.muted,
                              }}
                            >
                              {savingActionPlanId ===
                              item.id
                                ? 'Saving progress...'
                                : 'Move the slider to update your completion.'}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    <div
                      style={{
                        background: C.card,
                        border: `1px solid ${C.line}`,
                        borderRadius: 10,
                        padding: '10px 12px',
                      }}
                    >
                      <div style={{ fontSize: 12, color: C.muted, marginBottom: 3 }}>
                        Next review
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>
                        {getSectionReviewDate(item, 'performance')
                          ? fmtDate(`${getSectionReviewDate(item, 'performance')}T00:00:00`)
                          : 'Not set'}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {!hasCoach && (
        <div className={styles.card} style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div className={styles.cardTitle}>My Performance Action Plan</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className={styles.btnOutline}
                disabled={generatingPersonalPlan || savingPersonalPlan}
                onClick={() => { setPersonalPlanAIError(''); setShowPersonalPlanAIModal(true) }}>
                ✦ AI Generate Plan
              </button>
              <span style={{ borderRadius: 999, padding: '4px 10px', background: '#E8EFFE', color: '#1A5FFF', fontSize: 12, fontWeight: 700 }}>Self-managed</span>
            </div>
          </div>
          <p style={{ color: C.muted, fontSize: 14, lineHeight: 1.6, margin: '12px 0' }}>
            Set clear badminton performance goals. Describe the skills you want to improve and how often you will practise.
          </p>
          <textarea className={styles.formTextarea} maxLength={1000} rows={6}
            placeholder="Example: Practise drop shots and footwork three times a week and increase my drop shot rating to 65."
            value={planText} readOnly={Boolean(personalPlan?.plan_text) && !editingPersonalPlan}
            onChange={e => setPlanText(e.target.value)}
            style={{ width: '100%', minHeight: 128, boxSizing: 'border-box', background: personalPlan?.plan_text && !editingPersonalPlan ? 'var(--soft, #F8FAFC)' : undefined }} />
          <div className="performancePlanInputs" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.7fr)', gap: 14, marginTop: 12 }}>
            <div><label className={styles.formLabel}>Action plan deadline</label>
              <input className={styles.formInput} type="date" value={planDeadline}
                disabled={Boolean(personalPlan?.plan_text) && !editingPersonalPlan}
                onChange={e => setPlanDeadline(e.target.value)} style={{ width: '100%', boxSizing: 'border-box' }}/></div>
            <div><div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <label className={styles.formLabel}>Completion rate</label><strong style={{ color: '#1A5FFF' }}>{planCompletion}%</strong>
              </div>
              <input type="range" min="0" max="100" step="5" value={planCompletion}
                onChange={e => setPlanCompletion(Number(e.target.value))} style={{ width: '100%', accentColor: '#1A5FFF' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', color: C.muted, fontSize: 11 }}><span>0%</span><span>50%</span><span>100%</span></div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
            <span style={{ color: C.muted, fontSize: 12 }}>{planText.length}/1000 {planDeadline ? ` · Deadline: ${planDeadline}` : ''}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              {personalPlan?.plan_text && !editingPersonalPlan && <button className={styles.btnOutline} onClick={() => setEditingPersonalPlan(true)}>Edit Plan</button>}
              {personalPlan?.plan_text && editingPersonalPlan && <button className={styles.btnOutline}
                onClick={() => { setPlanText(personalPlan.plan_text || ''); setPlanDeadline(personalPlan.deadline || ''); setPlanCompletion(Number(personalPlan.completion_rate || 0)); setEditingPersonalPlan(false) }}>Cancel Edit</button>}
              <button className={styles.btnPrimary} onClick={savePersonalPerformancePlan} disabled={savingPersonalPlan}>
                {savingPersonalPlan ? 'Saving...' : personalPlan?.plan_text && !editingPersonalPlan ? 'Save Progress' : 'Save Action Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      </div>

      {showPersonalPlanAIModal && !hasCoach && (
        <div className={styles.modalOverlay} role="presentation"
          onClick={event => {
            if (event.target === event.currentTarget && !generatingPersonalPlan) {
              setShowPersonalPlanAIModal(false)
            }
          }}>
          <div className={styles.modal} role="dialog" aria-modal="true"
            aria-labelledby="performance-ai-plan-title"
            style={{ maxWidth: 540, width: 'min(92vw, 540px)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className={styles.modalHead}>
              <div className={styles.modalTitle} id="performance-ai-plan-title">✦ AI Performance Action Plan</div>
              <button type="button" className={styles.modalClose}
                aria-label="Close AI action plan popup"
                disabled={generatingPersonalPlan}
                onClick={() => setShowPersonalPlanAIModal(false)}>×</button>
            </div>
            <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.6, margin: '0 0 14px' }}>
              Gemini suggests a training plan based on your saved skill ratings and recent matches.
              You can edit its suggestion before saving. Your saved plan stays unchanged until you save.
            </p>
            <label className={styles.formLabel} htmlFor="ai-personal-plan-notes">Training goals or notes (optional)</label>
            <textarea id="ai-personal-plan-notes" className={styles.formTextarea} rows={3} maxLength={800}
              placeholder="e.g. I struggle with drop shots and want two training sessions per week."
              value={aiPlanNotes} onChange={event => setAiPlanNotes(event.target.value)}
              disabled={generatingPersonalPlan}
              style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', marginBottom: 12 }} />
            <label className={styles.formLabel} htmlFor="ai-personal-plan-tone">Plan style</label>
            <select id="ai-personal-plan-tone" className={styles.formSelect} value={aiPlanTone}
              disabled={generatingPersonalPlan}
              onChange={event => setAiPlanTone(event.target.value)}
              style={{ width: '100%', marginBottom: 12 }}>
              <option value="practical">Practical</option>
              <option value="beginner">Beginner-friendly</option>
              <option value="concise">Short and simple</option>
            </select>
            {!hasSkillRecord && <div style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
              Save your skill self-assessment before generating a personal action plan.
            </div>}
            {personalPlanAIError && <div role="alert" style={{ color: '#B91C1C', fontSize: 12, lineHeight: 1.5, marginBottom: 10 }}>
              {personalPlanAIError}
            </div>}
            <p style={{ color: C.muted, fontSize: 11, lineHeight: 1.6 }}>
              Each generation uses one of five daily requests. After generation, the draft deadline
              is cleared and completion returns to 0%. Cancel Edit restores your previous saved plan.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
              <button type="button" className={styles.btnOutline}
                disabled={generatingPersonalPlan} onClick={() => setShowPersonalPlanAIModal(false)}>Cancel</button>
              <button type="button" className={styles.btnPrimary}
                disabled={generatingPersonalPlan || savingPersonalPlan || !hasSkillRecord}
                onClick={generatePersonalPerformancePlan}>
                {generatingPersonalPlan ? 'Generating action plan...' : '✦ Generate Action Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showUpcomingModal && editingUpcoming && (
        <div
          className={styles.modalOverlay}
          onClick={event => {
            if (event.target === event.currentTarget) {
              setShowUpcomingModal(false)
              setEditingUpcoming(null)
            }
          }}
        >
          <div
            className={styles.modal}
            style={{
              maxWidth: 560,
              maxHeight: '92vh',
              overflowY: 'auto',
            }}
          >
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>Edit Upcoming Match</div>

              <button
                className={styles.modalClose}
                onClick={() => {
                  setShowUpcomingModal(false)
                  setEditingUpcoming(null)
                }}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 14,
              }}
            >
              <div className={styles.formRow}>
                <label className={styles.formLabel}>Date</label>
                <input
                  className={styles.formInput}
                  type="date"
                  value={upcomingForm.date}
                  onChange={event =>
                    setUpcomingForm(prev => ({
                      ...prev,
                      date: event.target.value,
                    }))
                  }
                />
              </div>

              <div className={styles.formRow}>
                <label className={styles.formLabel}>Type</label>
                <select
                  className={styles.formSelect}
                  value={upcomingForm.type}
                  onChange={event =>
                    setUpcomingForm(prev => ({
                      ...prev,
                      type: event.target.value,
                    }))
                  }
                >
                  <option>Competition</option>
                  <option>Friendly Match</option>
                </select>
              </div>
            </div>

            {editingUpcoming.created_at && (
              <div
                style={{
                  marginTop: -2,
                  marginBottom: 14,
                  padding: '9px 11px',
                  borderRadius: 10,
                  background: C.soft,
                  border: `1px solid ${C.line}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  fontSize: 13,
                }}
              >
                <span
                  style={{
                    color: C.muted,
                  }}
                >
                  Added
                </span>

                <span
                  style={{
                    color: C.text,
                    fontWeight: 700,
                    textAlign: 'right',
                  }}
                >
                  {fmtAddedTime(editingUpcoming.created_at)}
                </span>
              </div>
            )}

            <div className={styles.formRow}>
              <label className={styles.formLabel}>
                {upcomingForm.type === 'Competition'
                  ? 'Competition name'
                  : 'Match title'}
              </label>
              <input
                className={styles.formInput}
                value={upcomingForm.title}
                placeholder={
                  upcomingForm.type === 'Competition'
                    ? 'e.g. Penang Open Championship'
                    : 'e.g. Club friendly vs KBA'
                }
                onChange={event =>
                  setUpcomingForm(prev => ({
                    ...prev,
                    title: event.target.value,
                  }))
                }
              />
            </div>

            <div className={styles.formRow}>
              <label className={styles.formLabel}>Match type</label>
              <select
                className={styles.formSelect}
                value={upcomingForm.matchType}
                onChange={event =>
                  setUpcomingForm(prev => ({
                    ...prev,
                    matchType: event.target.value,
                  }))
                }
              >
                <option>Singles</option>
                <option>Mixed Doubles</option>
                <option>Womens Doubles</option>
                <option>Mens Double</option>
              </select>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 14,
              }}
            >
              <div className={styles.formRow}>
                <label className={styles.formLabel}>Start time</label>
                <input
                  className={styles.formInput}
                  type="time"
                  value={upcomingForm.startTime}
                  onChange={event =>
                    setUpcomingForm(prev => ({
                      ...prev,
                      startTime: event.target.value,
                    }))
                  }
                />
              </div>

              <div className={styles.formRow}>
                <label className={styles.formLabel}>End time</label>
                <input
                  className={styles.formInput}
                  type="time"
                  value={upcomingForm.endTime}
                  onChange={event =>
                    setUpcomingForm(prev => ({
                      ...prev,
                      endTime: event.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className={styles.formRow}>
              <label className={styles.formLabel}>Venue</label>
              <input
                className={styles.formInput}
                placeholder="e.g. Sports Arena"
                value={upcomingForm.venue}
                onChange={event =>
                  setUpcomingForm(prev => ({
                    ...prev,
                    venue: event.target.value,
                  }))
                }
              />
            </div>

            <div className={styles.formRow}>
              <label className={styles.formLabel}>Notes optional</label>
              <textarea
                className={styles.formTextarea}
                value={upcomingForm.notes}
                placeholder="e.g. Bring extra racket and warm up early"
                onChange={event =>
                  setUpcomingForm(prev => ({
                    ...prev,
                    notes: event.target.value,
                  }))
                }
              />
            </div>

            {getMatchesForSchedule(editingUpcoming.schedule_id).length > 0 && (
              <div
                style={{
                  marginBottom: 14,
                  padding: '12px',
                  borderRadius: 10,
                  border: `1px solid ${C.line}`,
                  background: C.soft,
                }}
              >
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: C.text,
                    marginBottom: 8,
                  }}
                >
                  Matches in this event
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 7,
                  }}
                >
                  {getMatchesForSchedule(editingUpcoming.schedule_id).map(match => (
                    <div
                      key={match.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        fontSize: 13,
                      }}
                    >
                      <div style={{ minWidth: 0, color: C.text }}>
                        <span style={{ fontWeight: 700 }}>
                          {match.round_name || 'Match'}
                        </span>
                        {' · '}
                        vs {getDisplayName(match)}
                      </div>

                      <span
                        className={
                          match.result === 'Win'
                            ? styles.badgeGreen
                            : styles.badgeRed
                        }
                      >
                        {match.result}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div
              style={{
                padding: '10px 12px',
                marginBottom: 14,
                borderRadius: 10,
                background:
                  'color-mix(in srgb, #1A5FFF 8%, var(--card, #FFFFFF))',
                color: C.muted,
                fontSize: 13,
                lineHeight: 1.5,
              }}
            >
              This is the same calendar record from Fitness. Editing it here also updates the Fitness calendar. It does not affect your win rate or streak until a completed match result is logged.
            </div>

            <div
              style={{
                display: 'flex',
                gap: 10,
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  className={styles.btnOutline}
                  onClick={() => openMatchDetailsFromUpcoming(editingUpcoming)}
                  disabled={isSaving}
                >
                  + Add match / next round
                </button>

                {getMatchesForSchedule(editingUpcoming.schedule_id).length > 0 && (
                  <button
                    className={styles.btnOutline}
                    onClick={() => finishUpcomingEvent(editingUpcoming)}
                    disabled={isSaving}
                    style={{
                      color: '#00A878',
                      borderColor: '#A7F3D0',
                    }}
                  >
                    Finish event
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  className={styles.btnOutline}
                  onClick={() => {
                    setShowUpcomingModal(false)
                    setEditingUpcoming(null)
                  }}
                >
                  Cancel
                </button>

                <button
                  className={styles.btnPrimary}
                  onClick={saveUpcomingMatch}
                  disabled={isSaving}
                >
                  {isSaving ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showMatchModal && (
        <div
          className={styles.modalOverlay}
          onClick={event => {
            if (event.target === event.currentTarget) {
              setShowMatchModal(false)
              setSourceUpcomingMatch(null)
              setRemoveVideo(false)
              if (videoInputRef.current) {
                videoInputRef.current.value = ''
              }
            }
          }}
        >
          <div
            className={`${styles.modal} performanceMatchModal`}
            style={{
              maxWidth: 580,
              maxHeight: '92vh',
              overflowY: 'auto',
            }}
          >
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>
                {editingId ? 'Edit Match' : 'Log a match'}
              </div>
              <button
                className={styles.modalClose}
                onClick={() => {
                  setShowMatchModal(false)
                  setSourceUpcomingMatch(null)
                  setRemoveVideo(false)
                  if (videoInputRef.current) {
                    videoInputRef.current.value = ''
                  }
                }}
              >
                ✕
              </button>
            </div>

            {sourceUpcomingMatch && !editingId && (
              <div
                style={{
                  marginBottom: 16,
                  padding: '11px 12px',
                  borderRadius: 10,
                  background:
                    'color-mix(in srgb, #1A5FFF 8%, var(--card, #FFFFFF))',
                  border:
                    '1px solid color-mix(in srgb, #1A5FFF 16%, var(--line, #EEF1F8))',
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: '#1A5FFF',
                    textTransform: 'uppercase',
                    letterSpacing: 0.5,
                    marginBottom: 4,
                  }}
                >
                  From upcoming {sourceUpcomingMatch.schedule_type}
                </div>

                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    color: C.text,
                  }}
                >
                  {sourceUpcomingMatch.title}
                </div>

                <div
                  style={{
                    marginTop: 3,
                    fontSize: 13,
                    color: C.muted,
                  }}
                >
                  {fmtDate(sourceUpcomingMatch.match_date)}
                  {sourceUpcomingMatch.venue
                    ? ` • ${sourceUpcomingMatch.venue}`
                    : ''}
                </div>
              </div>
            )}

            <div
              className="performanceMatchTopGrid"
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 14,
                marginBottom: 16,
              }}
            >
              <div>
                <label className={styles.formLabel}>Match type</label>
                <select
                  className={styles.formSelect}
                  value={form.type}
                  onChange={e =>
                    setForm(prev => ({
                      ...prev,
                      type: e.target.value,
                      partnerName: '',
                      partnerUserId: null,
                      opponentName2: '',
                      opponentUserId2: null,
                    }))
                  }
                >
                  {MATCH_TYPES.map(type => (
                    <option key={type}>{type}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className={styles.formLabel}>Date</label>
                <input
                  className={styles.formInput}
                  type="date"
                  value={form.date}
                  onChange={set('date')}
                />
              </div>
            </div>

            <div className={styles.formRow}>
              <label className={styles.formLabel}>Match category</label>
              <select
                className={styles.formSelect}
                value={form.category}
                onChange={set('category')}
                style={{ width: '100%' }}
              >
                <option value="">-</option>
                {MATCH_CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}
              </select>
            </div>

            {sourceUpcomingMatch && !editingId && (
              <div className={styles.formRow}>
                <label className={styles.formLabel}>Round</label>
                <input
                  className={styles.formInput}
                  list="match-round-options"
                  placeholder="Choose a round or type manually"
                  value={form.roundName}
                  onChange={set('roundName')}
                  autoComplete="off"
                />
                <datalist id="match-round-options">
                  <option value="Group Stage" />
                  <option value="Round 1" />
                  <option value="Round 2" />
                  <option value="Round 3" />
                  <option value="Round 4" />
                  <option value="Round of 64" />
                  <option value="Round of 32" />
                  <option value="Round of 16" />
                  <option value="Quarter Final" />
                  <option value="Semi Final" />
                  <option value="Final" />
                  <option value="3rd Place Playoff" />
                  <option value="Other" />
                </datalist>

                <div style={{ marginTop: 5, fontSize: 12, color: C.muted }}>
                  Select a suggested round or type your own, e.g. Qualifier, Pool A Match 2, Bronze Match.
                </div>
              </div>
            )}

            {!isSingles(form.type) && (
              <div className={styles.formRow}>
                <label className={styles.formLabel}>Your Partner Name</label>
                <input
                  className={styles.formInput}
                  placeholder="Search account or type manually"
                  value={form.partnerName}
                  onChange={set('partnerName')}
                />
                <SuggestionBox
                  items={partnerSuggestions}
                  onSelect={player => selectPlayer('partner', player)}
                />
                {form.partnerUserId && (
                  <div
                    style={{
                      fontSize: 13,
                      color: '#00C48C',
                      marginTop: 5,
                    }}
                  >
                    Linked to account ✓
                  </div>
                )}
              </div>
            )}

            <div
              className={
                isSingles(form.type)
                  ? styles.formRow
                  : styles.g2
              }
              style={{ marginBottom: 0 }}
            >
              <div className={styles.formRow}>
                <label className={styles.formLabel}>
                  {isSingles(form.type)
                    ? 'Opponent Name'
                    : 'Opponent 1 Name'}
                </label>
                <input
                  className={styles.formInput}
                  placeholder="Search account or type manually"
                  value={form.opponentName}
                  onChange={set('opponentName')}
                />
                <SuggestionBox
                  items={opponent1Suggestions}
                  onSelect={player => selectPlayer('opponent1', player)}
                />
                {form.opponentUserId && (
                  <div
                    style={{
                      fontSize: 13,
                      color: '#00C48C',
                      marginTop: 5,
                    }}
                  >
                    Linked to account ✓
                  </div>
                )}
              </div>

              {!isSingles(form.type) && (
                <div className={styles.formRow}>
                  <label className={styles.formLabel}>Opponent 2 Name</label>
                  <input
                    className={styles.formInput}
                    placeholder="Search account or type manually"
                    value={form.opponentName2}
                    onChange={set('opponentName2')}
                  />
                  <SuggestionBox
                    items={opponent2Suggestions}
                    onSelect={player => selectPlayer('opponent2', player)}
                  />
                  {form.opponentUserId2 && (
                    <div
                      style={{
                        fontSize: 13,
                        color: '#00C48C',
                        marginTop: 5,
                      }}
                    >
                      Linked to account ✓
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className={styles.formRow}>
              <label className={styles.formLabel}>Game Score (own score - opponent)</label>
              <div
                className="performanceMatchScoreGrid"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr 1fr',
                  gap: 10,
                }}
              >
                {['score1', 'score2', 'score3'].map((key, index) => (
                  <div key={key}>
                    <div
                      style={{
                        fontSize: 13,
                        color: C.muted,
                        marginBottom: 5,
                        fontWeight: 500,
                      }}
                    >
                      Set {index + 1}
                    </div>
                    <input
                      className={styles.formInput}
                      placeholder={
                        index === 2
                          ? '—'
                          : index === 0
                            ? '21-18'
                            : '21-15'
                      }
                      value={form[key]}
                      onChange={set(key)}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div
              className="performanceMatchResultGrid"
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 14,
                marginBottom: 16,
              }}
            >
              <div>
                <label className={styles.formLabel}>Result</label>
                <input
                  className={styles.formInput}
                  value={calculatedResult}
                  placeholder="Enter game scores"
                  readOnly
                  aria-label="Automatically calculated match result"
                  style={{
                    fontWeight: 700,
                    color: calculatedResult === 'Win'
                      ? '#059669'
                      : calculatedResult === 'Loss'
                        ? '#DC2626'
                        : 'var(--text-muted)',
                  }}
                />
                <div style={{ marginTop: 5, fontSize: 12, color: C.muted }}>
                  Automatically calculated from completed set scores.
                </div>
              </div>

              <div>
                <label className={styles.formLabel}>Upload Video</label>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  onChange={handleVideoUpload}
                  style={{ display: 'none' }}
                />

                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  style={{
                    width: '100%',
                    height: 42,
                    borderRadius: 10,
                    border: '1.5px solid var(--line)',
                    background:
                      form.videoFile || form.videoUrl
                        ? '#F0FDF4'
                        : '#FFFFFF',
                    color:
                      form.videoFile || form.videoUrl
                        ? '#00A878'
                        : 'var(--text-muted)',
                    fontSize: 14,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 20 20"
                    fill="none"
                  >
                    <path
                      d="M10 3v9M10 3L7 6M10 3l3 3"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M4 13v2a2 2 0 002 2h8a2 2 0 002-2v-2"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>
                    {form.videoFile || form.videoUrl
                      ? 'Video selected'
                      : 'Upload video'}
                  </span>
                </button>

                {form.videoFileName && (
                  <div
                    style={{
                      marginTop: 7,
                      fontSize: 13,
                      color: 'var(--text-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {form.videoFileName}
                  </div>
                )}
              </div>
            </div>

            <div
              className={styles.formRow}
              style={{
                marginTop: 2,
                marginBottom: 16,
                padding: 14,
                borderRadius: 12,
                border: `1px solid ${C.line}`,
                background: C.soft,
              }}
            >
              <label className={styles.formLabel}>
                Racket Used optional
              </label>

              {equipmentOptions.length > 0 ? (
                <>
                  <select
                    className={styles.formSelect}
                    value={
                      form.equipmentUsed
                        ? JSON.stringify(form.equipmentUsed)
                        : ''
                    }
                    onChange={event => {
                      if (!event.target.value) {
                        setForm(previous => ({
                          ...previous,
                          equipmentUsed: null,
                        }))
                        return
                      }

                      try {
                        const selected = JSON.parse(
                          event.target.value
                        )

                        setForm(previous => ({
                          ...previous,
                          equipmentUsed: selected,
                        }))
                      } catch {
                        setForm(previous => ({
                          ...previous,
                          equipmentUsed: null,
                        }))
                      }
                    }}
                  >
                    <option value="">Not recorded</option>

                    {form.equipmentUsed &&
                      !equipmentOptions.some(
                        item =>
                          JSON.stringify(item) ===
                          JSON.stringify(form.equipmentUsed)
                      ) && (
                        <option
                          value={JSON.stringify(
                            form.equipmentUsed
                          )}
                        >
                          Previous racket —{' '}
                          {getEquipmentLabel(
                            form.equipmentUsed
                          )}
                        </option>
                      )}

                    {equipmentOptions.map(
                      (equipment, index) => (
                        <option
                          key={`${equipment.name}-${index}`}
                          value={JSON.stringify(equipment)}
                        >
                          {equipment.isMain
                            ? 'Main racket — '
                            : `Racket ${index + 1} — `}
                          {getEquipmentLabel(equipment)}
                        </option>
                      )
                    )}
                  </select>

                  <div
                    style={{
                      marginTop: 7,
                      fontSize: 12,
                      lineHeight: 1.5,
                      color: C.muted,
                    }}
                  >
                    Select the racket used for this match. Only the
                    racket name is recorded here.
                  </div>
                </>
              ) : (
                <div
                  style={{
                    padding: '10px 11px',
                    borderRadius: 10,
                    background: C.card,
                    border: `1px solid ${C.line}`,
                    fontSize: 13,
                    lineHeight: 1.5,
                    color: C.muted,
                  }}
                >
                  No rackets are saved in My Profile yet.
                  Add a racket in Profile first if you want to
                  record which racket was used.
                </div>
              )}
            </div>

            <div className={styles.formRow}>
              <label className={styles.formLabel}>Notes</label>
              <textarea
                className={styles.formTextarea}
                placeholder="e.g. Need improve speed"
                value={form.notes}
                onChange={set('notes')}
                style={{ minHeight: 80 }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                gap: 10,
                justifyContent: 'flex-end',
                marginTop: 8,
              }}
            >
              <button
                className={styles.btnOutline}
                onClick={() => {
                  setShowMatchModal(false)
                  setSourceUpcomingMatch(null)
                  setRemoveVideo(false)
                  if (videoInputRef.current) {
                    videoInputRef.current.value = ''
                  }
                }}
              >
                Cancel
              </button>

              <button
                className={styles.btnPrimary}
                onClick={handleSaveMatch}
                disabled={isSaving}
              >
                {isSaving
                  ? 'Saving...'
                  : editingId
                    ? 'Update'
                    : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showViewModal && viewMatch && (
        <div
          className={styles.modalOverlay}
          onClick={event =>
            event.target === event.currentTarget &&
            setShowViewModal(false)
          }
        >
          <div
            className={styles.modal}
            style={{
              maxWidth: 520,
              maxHeight: '88vh',
              overflowY: 'auto',
            }}
          >
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>Match Details</div>
              <button
                className={styles.modalClose}
                onClick={() => setShowViewModal(false)}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                background:
                  viewMatch.result === 'Win'
                    ? 'rgba(0, 196, 140, 0.12)'
                    : 'rgba(239, 68, 68, 0.12)',
                borderRadius: 12,
                padding: '14px 18px',
                marginBottom: 20,
                display: 'flex',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <div
                className={styles.av}
                style={{
                  width: 48,
                  height: 48,
                  fontSize: 16,
                  background:
                    viewMatch.result === 'Win'
                      ? '#00C48C'
                      : '#EF4444',
                  color: '#fff',
                }}
              >
                {getInitials(getDisplayName(viewMatch))}
              </div>

              <div>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 16,
                    color: C.text,
                  }}
                >
                  vs {getDisplayName(viewMatch)}
                </div>
                <div
                  style={{
                    fontSize: 14,
                    color: C.muted,
                    marginTop: 2,
                  }}
                >
                  {viewMatch.match_type} · {fmtDate(viewMatch.match_date)}
                </div>
              </div>

              <span
                className={
                  viewMatch.result === 'Win'
                    ? styles.badgeGreen
                    : styles.badgeRed
                }
                style={{
                  marginLeft: 'auto',
                  fontSize: 14,
                  padding: '5px 14px',
                }}
              >
                {viewMatch.result}
              </span>
            </div>

            {!isSingles(viewMatch.match_type) && (
              <div className={styles.statRow}>
                <span className={styles.statLabel}>Your partner</span>
                <span className={styles.statVal}>
                  {viewMatch.partner_name || '—'}
                </span>
              </div>
            )}

            <div className={styles.statRow}>
              <span className={styles.statLabel}>Score</span>
              <span
                className={styles.statVal}
                style={{ fontWeight: 600 }}
              >
                {scoreText(viewMatch)}
              </span>
            </div>

            <div className={styles.statRow}>
              <span className={styles.statLabel}>Match type</span>
              <span className={styles.statVal}>
                {viewMatch.match_type}
              </span>
            </div>

            <div className={styles.statRow}>
              <span className={styles.statLabel}>Match category</span>
              <span className={styles.statVal}>{getMatchCategory(viewMatch)}</span>
            </div>

            <div className={styles.statRow}>
              <span className={styles.statLabel}>Date</span>
              <span className={styles.statVal}>
                {fmtDate(viewMatch.match_date)}
              </span>
            </div>

            {viewMatch.equipment_used?.name && (
              <div className={styles.statRow}>
                <span className={styles.statLabel}>
                  Racket used
                </span>
                <span
                  className={styles.statVal}
                  style={{
                    textAlign: 'right',
                    maxWidth: '65%',
                  }}
                >
                  {viewMatch.equipment_used.name}
                  {viewMatch.equipment_used.isMain && (
                    <span
                      style={{
                        display: 'block',
                        marginTop: 2,
                        fontSize: 10,
                        color: '#1A5FFF',
                        fontWeight: 700,
                      }}
                    >
                      Main racket
                    </span>
                  )}
                </span>
              </div>
            )}

            {viewMatch.added_by_role && (
              <div className={styles.statRow}>
                <span className={styles.statLabel}>Added by</span>
                <span className={styles.statVal}>
                  {viewMatch.added_by_role === 'coach'
                    ? 'Coach'
                    : 'Player'}
                </span>
              </div>
            )}

            {viewMatch.created_at && (
              <div className={styles.statRow}>
                <span className={styles.statLabel}>Added</span>
                <span className={styles.statVal}>
                  {fmtAddedTime(viewMatch.created_at)}
                </span>
              </div>
            )}

            {viewMatch.round_name && (
              <div className={styles.statRow}>
                <span className={styles.statLabel}>Round</span>
                <span className={styles.statVal}>
                  {viewMatch.round_name}
                </span>
              </div>
            )}

            <div
              className={styles.statRow}
              style={{ alignItems: 'flex-start', paddingTop: 12 }}
            >
              <span className={styles.statLabel}>Notes</span>
              <span
                className={styles.statVal}
                style={{
                  textAlign: 'right',
                  color: C.muted,
                  fontWeight: 400,
                }}
              >
                {viewMatch.notes || '—'}
              </span>
            </div>

            {viewMatch.coach_notes?.length > 0 && (
              <div
                style={{
                  marginTop: 18,
                  padding: 14,
                  borderRadius: 12,
                  background:
                    'color-mix(in srgb, #7C3AED 8%, var(--soft, #F6F8FF))',
                  border:
                    '1px solid color-mix(in srgb, #7C3AED 20%, var(--line, #EEF1F8))',
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#7C3AED',
                    textTransform: 'uppercase',
                    letterSpacing: 0.6,
                    marginBottom: 8,
                  }}
                >
                  Coach match note
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {viewMatch.coach_notes.map(note => (
                    <div
                      key={note.id}
                      style={{
                        padding: '10px 11px',
                        borderRadius: 10,
                        background: C.card,
                        border: `1px solid ${C.line}`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          lineHeight: 1.6,
                          color: C.text,
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {note.note}
                      </div>

                      <div
                        style={{
                          marginTop: 7,
                          fontSize: 14,
                          fontWeight: 400,
                          color: C.muted,
                        }}
                      >
                        {note.updated_at
                          ? `Updated ${fmtDate(note.updated_at)}`
                          : note.created_at
                            ? `Added ${fmtDate(note.created_at)}`
                            : 'Coach feedback'}
                      </div>
                    </div>
                  ))}
                </div>

                <div
                  style={{
                    marginTop: 8,
                    fontSize: 14,
                    fontWeight: 400,
                    color: C.muted,
                  }}
                >
                  Coach notes are read-only.
                </div>
              </div>
            )}

            <div style={{ marginTop: 20 }}>
              <div className={styles.cardTitle}>Match video</div>
              {viewMatch.video_url ? (
                <video
                  ref={videoRef}
                  src={viewMatch.video_url}
                  controls
                  style={{
                    width: '100%',
                    borderRadius: 12,
                    background: '#000',
                    maxHeight: 280,
                  }}
                />
              ) : (
                <div
                  style={{
                    background: C.soft,
                    borderRadius: 12,
                    padding: '32px 20px',
                    textAlign: 'center',
                    color: C.muted,
                    fontSize: 14,
                    border: `2px dashed ${C.line}`,
                  }}
                >
                  <div style={{ fontSize: 32, marginBottom: 8 }}>🎬</div>
                  No video uploaded for this match.
                </div>
              )}
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
                marginTop: 20,
              }}
            >
              {viewMatch.added_by_role !== 'coach' && !viewMatch.coach_mirror_group_id && !viewMatch.coach_added_by_user_id && !viewMatch.player_partner_mirror_source_id && (
                <button
                  type="button"
                  onClick={() => setDeleteMatchTarget(viewMatch)}
                  style={{ border: '1px solid #FCA5A5', borderRadius: 8, padding: '9px 13px', background: 'transparent', color: '#DC2626', cursor: 'pointer', fontWeight: 700 }}
                >Delete Match</button>
              )}
              {viewMatch.added_by_role !== 'coach' && !viewMatch.coach_mirror_group_id && !viewMatch.player_partner_mirror_source_id ? (
                <button
                  className={styles.btnOutline}
                  onClick={() => {
                    setShowViewModal(false)
                    openEdit(viewMatch)
                  }}
                >
                  Edit Match
                </button>
              ) : (
                <span style={{ color: C.muted, fontSize: 12, alignSelf: 'center' }}>
                  Coach-added or partner-confirmed match · Read-only
                </span>
              )}

              <button
                className={styles.btnPrimary}
                onClick={() => setShowViewModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showVerificationModal && verificationRequest && (
        <div
          className={styles.modalOverlay}
          onClick={event => {
            if (event.target === event.currentTarget) {
              setShowVerificationModal(false)
            }
          }}
        >
          <div
            className={styles.modal}
            style={{
              maxWidth: 520,
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>
                Verify Skill Assessment
              </div>

              <button
                className={styles.modalClose}
                onClick={() => setShowVerificationModal(false)}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                background: '#F8FAFC',
                border: `1px solid ${C.line}`,
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: C.text,
                  marginBottom: 5,
                }}
              >
                Verification is optional
              </div>

              <div
                style={{
                  fontSize: 13,
                  color: C.muted,
                  lineHeight: 1.55,
                }}
              >
                Your self-assessment can still be used without verification.
                If you want an independent check, share the verification link
                with another ShuttleTrack player or coach.
              </div>
            </div>

            <div
              style={{
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: C.text,
                  marginBottom: 8,
                }}
              >
                Current self-assessment
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                }}
              >
                {[
                  ['Smash', verificationRequest.smash],
                  ['Defense', verificationRequest.defense],
                  ['Footwork', verificationRequest.footwork],
                  ['Drop shot', verificationRequest.drop_shot],
                  ['Net play', verificationRequest.net_play],
                  ['Serve', verificationRequest.serve],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    style={{
                      padding: '10px 11px',
                      borderRadius: 10,
                      background: C.soft,
                      border: `1px solid ${C.line}`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        color: C.muted,
                        marginBottom: 3,
                      }}
                    >
                      {label}
                    </div>

                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        color: C.text,
                      }}
                    >
                      {value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background:
                  'color-mix(in srgb, #1A5FFF 8%, var(--card, #FFFFFF))',
                color: C.muted,
                fontSize: 13,
                lineHeight: 1.55,
                marginBottom: 16,
              }}
            >
              The verifier must be logged in. You cannot verify your own
              assessment, and each account can verify the initial assessment
              only once. Later updates to your skills do not reset that verification.
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                className={styles.btnOutline}
                aria-label="Display skill verification QR code"
                title="Display skill verification QR code"
                onClick={() => setShowVerificationQr(true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 38,
                  height: 38,
                  padding: 7,
                  marginRight: 'auto',
                }}
              >
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/>
                  <path d="M5.5 5.5h2v2h-2zM16.5 5.5h2v2h-2zM5.5 16.5h2v2h-2z" fill="currentColor"/>
                  <path d="M14 14h3v3h-3zM21 14v3h-2M14 20h3M20 20h1v1" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/>
                </svg>
              </button>

              <button
                className={styles.btnOutline}
                onClick={() => setShowVerificationModal(false)}
              >
                Not now
              </button>

              <button
                className={styles.btnPrimary}
                onClick={copyVerificationLink}
              >
                Copy verification link
              </button>
            </div>
          </div>
        </div>
      )}

      {showVerificationModal && showVerificationQr && verificationShareUrl && (
        <div
          className={styles.modalOverlay}
          style={{ zIndex: 11000 }}
          onClick={event => {
            if (event.target === event.currentTarget) setShowVerificationQr(false)
          }}
        >
          <div
            className={styles.modal}
            style={{
              maxWidth: 350,
              width: '100%',
              padding: 24,
              textAlign: 'center',
              background: C.card,
            }}
          >
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>Skill Verification QR</div>
              <button
                type="button"
                className={styles.modalClose}
                aria-label="Close verification QR"
                onClick={() => setShowVerificationQr(false)}
              >
                ✕
              </button>
            </div>
            <div style={{
              display: 'inline-flex',
              padding: 14,
              borderRadius: 14,
              background: '#FFFFFF',
              border: `1px solid ${C.line}`,
              margin: '14px auto',
              maxWidth: '100%',
            }}>
              <QRCodeCanvas
                value={verificationShareUrl}
                size={225}
                level="H"
                includeMargin
              />
            </div>
            <div style={{ color: C.muted, fontSize: 13, lineHeight: 1.5 }}>
              Ask another ShuttleTrack player or coach to scan this code to verify your skills.
            </div>
          </div>
        </div>
      )}

      {showVerificationDetailsModal && (
        <div
          className={styles.modalOverlay}
          onClick={event => {
            if (event.target === event.currentTarget) {
              setShowVerificationDetailsModal(false)
            }
          }}
        >
          <div
            className={styles.modal}
            style={{
              maxWidth: 620,
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>
                Verification Details
              </div>

              <button
                className={styles.modalClose}
                onClick={() => setShowVerificationDetailsModal(false)}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                fontSize: 14,
                color: C.muted,
                lineHeight: 1.6,
                marginBottom: 16,
              }}
            >
              These ratings were submitted independently by other ShuttleTrack users for your initial skill assessment.
              They do not change your self-assessment and they do not add extra markers
              to the main skill chart. Use the × button on a verification card to remove
              it after you no longer need it.
            </div>

            {verificationAssessments.length === 0 ? (
              <div
                style={{
                  padding: 18,
                  borderRadius: 12,
                  background: C.soft,
                  border: `1px solid ${C.line}`,
                  color: C.muted,
                  fontSize: 14,
                  textAlign: 'center',
                }}
              >
                No verification assessment has been submitted yet.
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                {verificationAssessments.map((item, index) => {
                  const isCoachVerification = item.verifier_role === 'coach'
                  const roleLabel = isCoachVerification ? 'Coach' : 'Player'
                  const verifierName = item.verifier_name?.trim()
                  const accent = isCoachVerification ? '#7C3AED' : '#059669'

                  return (
                    <div
                      key={item.id || `${item.verifier_user_id}-${index}`}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        border: `1px solid ${C.line}`,
                        background: C.card,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          flexWrap: 'wrap',
                          marginBottom: 12,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            color: accent,
                            background: `color-mix(in srgb, ${accent} 10%, var(--card, #FFFFFF))`,
                            borderRadius: 999,
                            padding: '5px 9px',
                          }}
                        >
                          Verified by{' '}
                          {verifierName
                            ? `${verifierName} (${roleLabel})`
                            : roleLabel}
                        </span>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12,
                              color: C.muted,
                            }}
                          >
                            {item.verified_at
                              ? new Date(item.verified_at).toLocaleDateString('en-MY', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })
                              : ''}
                          </span>

                          <button
                            type="button"
                            onClick={() => deleteVerification(item.id)}
                            disabled={deletingVerificationId === item.id}
                            title="Remove verification"
                            aria-label="Remove verification"
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: 8,
                              border: '1px solid #FECACA',
                              background: '#FECACA',
                              color: '#7F1D1D',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor:
                                deletingVerificationId === item.id
                                  ? 'not-allowed'
                                  : 'pointer',
                              opacity:
                                deletingVerificationId === item.id
                                  ? 0.55
                                  : 1,
                              fontSize: 14,
                              fontWeight: 700,
                              lineHeight: 1,
                              flexShrink: 0,
                            }}
                          >
                            {deletingVerificationId === item.id ? '…' : '✕'}
                          </button>
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          gap: 8,
                        }}
                      >
                        {SKILL_COLUMNS.map(skill => {
                          // Use the original assessment snapshot, not the player's latest edited ratings.
                          const playerScore = Number(
                            verificationRequest?.[skill.column] ??
                            skills.find(current => current.column === skill.column)?.val ?? 0
                          )
                          const verifierScore = Number(item[skill.column] ?? playerScore)
                          const difference = verifierScore - playerScore

                          return (
                            <div
                              key={skill.column}
                              style={{
                                padding: '10px 11px',
                                borderRadius: 10,
                                background: C.soft,
                                border: `1px solid ${C.line}`,
                              }}
                            >
                              <div
                                style={{
                                  fontSize: 12,
                                  color: C.muted,
                                  marginBottom: 5,
                                }}
                              >
                                {skill.name}
                              </div>

                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  alignItems: 'center',
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: 13,
                                    color: C.text,
                                  }}
                                >
                                  You: <strong>{playerScore}</strong>
                                </span>

                                <span
                                  style={{
                                    fontSize: 13,
                                    color: accent,
                                  }}
                                >
                                  {roleLabel}: <strong>{verifierScore}</strong>
                                </span>
                              </div>

                              {difference !== 0 && (
                                <div
                                  style={{
                                    marginTop: 4,
                                    fontSize: 10,
                                    color: C.muted,
                                  }}
                                >
                                  Difference: {difference > 0 ? '+' : ''}{difference}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>

                      {item.feedback && (
                        <div
                          style={{
                            marginTop: 12,
                            padding: '10px 11px',
                            borderRadius: 10,
                            background: `color-mix(in srgb, ${accent} 7%, var(--card, #FFFFFF))`,
                            border: `1px solid ${C.line}`,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: accent,
                              marginBottom: 5,
                              textTransform: 'uppercase',
                              letterSpacing: 0.5,
                            }}
                          >
                            Feedback
                          </div>

                          <div
                            style={{
                              fontSize: 13,
                              lineHeight: 1.55,
                              color: C.text,
                              whiteSpace: 'pre-wrap',
                            }}
                          >
                            {item.feedback}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                marginTop: 18,
              }}
            >
              <button
                className={styles.btnPrimary}
                onClick={() => setShowVerificationDetailsModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showSkillModal && (
        <div
          className={styles.modalOverlay}
          onClick={event =>
            event.target === event.currentTarget &&
            setShowSkillModal(false)
          }
        >
          <div
            className={styles.modal}
            style={{
              width: 'min(760px, 94vw)',
              maxWidth: '94vw',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxSizing: 'border-box',
            }}
          >
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>Update Skills</div>
              <button
                className={styles.modalClose}
                onClick={() => setShowSkillModal(false)}
              >
                ✕
              </button>
            </div>

            <div className={styles.tip}>
              Rate each skill honestly from 1–100 based on your current ability. These scores are self-reported. Verification is optional, and later updates do not reset your initial verified baseline.
            </div>

            <div
              style={{
                padding: '12px 14px',
                border: `1px solid ${C.line}`,
                background: C.soft,
                borderRadius: 12,
                marginBottom: 18,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 8 }}>
                Rating guide
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px 12px' }}>
                {SKILL_RATING_LEVELS.map((level, index) => (
                  <span key={level.label} style={{ fontSize: 12, color: C.muted }}>
                    <strong style={{ color: C.text }}>
                      {index === 0 ? '1' : SKILL_RATING_LEVELS[index - 1].max + 1}–{level.max}
                    </strong>{' '}
                    {level.label}
                  </span>
                ))}
              </div>
              <div style={{ color: C.muted, fontSize: 11, marginTop: 8, lineHeight: 1.4 }}>
                Use these descriptions as a guide, not a formal skill test. Tap any skill name to watch a technique demonstration.
              </div>
            </div>

            {skills.map((skill, index) => (
              <div key={skill.name} className={styles.formRow}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: 6,
                  }}
                >
                  <button type="button" aria-expanded={expandedSkillDemo === skill.name}
                    aria-controls={`skill-demo-${index}`}
                    onClick={() => setExpandedSkillDemo(current => current === skill.name ? null : skill.name)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '3px 0', border: 0, background: 'transparent', color: C.text, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                    {skill.name}
                    <span style={{ color: 'var(--blue, #1A5FFF)', fontSize: 11, fontWeight: 600 }}>{expandedSkillDemo === skill.name ? '▴ Hide demo' : '▷ View demo'}</span>
                  </button>
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 700,
                      color: C.text,
                    }}
                  >
                    {skillVals[index]}/100
                  </span>
                </div>

                <div id={`skill-demo-${index}`}>
                  {expandedSkillDemo === skill.name && <SkillTechniqueDemo key={skill.name} name={skill.name} />}
                </div>
                <input
                  type="range"
                  min="1"
                  max="100"
                  value={skillVals[index]}
                  aria-label={`${skill.name} skill rating`}
                  style={{
                    width: '100%',
                    accentColor: 'var(--blue, #1A5FFF)',
                  }}
                  onChange={event =>
                    setSkillVals(prev =>
                      prev.map((value, i) =>
                        i === index
                          ? Number(event.target.value)
                          : value
                      )
                    )
                  }
                />
                <div
                  aria-live="off"
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    marginTop: 7,
                    fontSize: 12,
                    lineHeight: 1.45,
                  }}
                >
                  <span
                    style={{
                      color: 'var(--blue, #1A5FFF)',
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    {getSkillRatingLevel(skillVals[index]).label}
                  </span>
                  <span style={{ color: C.muted }}>
                    {getSkillRatingLevel(skillVals[index]).description}
                  </span>
                </div>
              </div>
            ))}

            <div style={{ marginTop: 18, padding: 15, background: C.soft,
              border: `1px solid ${C.line}`, borderRadius: 12 }}>
              <label htmlFor="skill-self-description" style={{ display: 'block', fontSize: 14,
                fontWeight: 700, color: C.text, marginBottom: 6 }}>
                Overall skill self-assessment description (optional)
              </label>
              <div style={{ color: C.muted, fontSize: 12, lineHeight: 1.55, marginBottom: 10 }}>
                Explain why you gave yourself these six ratings. You can write your own description or use AI to help draft one.
                Your saved description can be viewed by other ShuttleTrack users who can view your profile.
              </div>
              <textarea id="skill-self-description" className={styles.formTextarea}
                value={draftSkillDescription} maxLength={1500} rows={5}
                placeholder="For example: My smash and defense feel stronger, but I need to improve movement and shot consistency..."
                onChange={event => setDraftSkillDescription(event.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', minHeight: 110 }} />
              <div style={{ textAlign: 'right', fontSize: 11, color: C.muted }}>{draftSkillDescription.length}/1500</div>
              <label htmlFor="skill-writing-notes" style={{ display: 'block', fontSize: 12,
                fontWeight: 700, color: C.text, marginTop: 10, marginBottom: 5 }}>
                Personal notes for AI (optional)
              </label>
              <textarea id="skill-writing-notes" className={styles.formTextarea} rows={2}
                maxLength={1000} value={skillWritingNotes}
                onChange={event => setSkillWritingNotes(event.target.value)}
                placeholder="What can you do well? What challenges do you experience in matches?"
                style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical' }} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap', marginTop: 10 }}>
                <label htmlFor="skill-writing-tone" style={{ fontSize: 12, color: C.text }}>Writing style</label>
                <select id="skill-writing-tone" className={styles.formSelect}
                  value={skillWritingTone} onChange={event => setSkillWritingTone(event.target.value)}>
                  <option value="natural">Natural</option>
                  <option value="professional">Professional</option>
                  <option value="short">Short</option>
                </select>
                <button type="button" className={styles.btnOutline}
                  disabled={generatingSkillDescription || isSaving}
                  onClick={generateSkillDescription}>
                  {generatingSkillDescription ? 'Generating...' : '✦ AI Help Me Write'}
                </button>
              </div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 9, lineHeight: 1.5 }}>
                AI provides an editable draft based on your ratings and notes. Check its accuracy before saving.
                Generating uses a request; writing and saving manually does not.
              </div>
              {skillDescriptionError && (
                <div role="alert" style={{ fontSize: 12, color: '#B91C1C', marginTop: 8 }}>
                  {skillDescriptionError}
                </div>
              )}
            </div>

            <div
              style={{
                display: 'flex',
                gap: 10,
                justifyContent: 'flex-end',
                marginTop: 8,
              }}
            >
              <button
                className={styles.btnOutline}
                onClick={() => setShowSkillModal(false)}
              >
                Cancel
              </button>

              <button
                className={styles.btnPrimary}
                onClick={handleUpdateSkills}
                disabled={isSaving}
              >
                {isSaving ? 'Saving...' : 'Save Skills'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingPartnerMatches.length > 0 && !showPartnerInvitationModal && (
        <button type="button" onClick={() => setShowPartnerInvitationModal(true)} style={{ position: 'fixed', bottom: 22, right: 22, zIndex: 10040, background: '#194D91', color: '#fff', border: 0, padding: '12px 16px', borderRadius: 12, fontWeight: 700, cursor: 'pointer' }}>
          Partner match requests ({pendingPartnerMatches.length})
        </button>
      )}
      {pendingPartnerMatches.length > 0 && showPartnerInvitationModal && (
        <div className={styles.modalOverlay} style={{ zIndex: 10045 }}>
          <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Doubles partner match confirmation" style={{ maxWidth: 500, padding: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
              <h3 style={{ margin: '0 0 12px' }}>Confirm doubles match</h3>
              <button type="button" aria-label="Close partner match requests" onClick={() => setShowPartnerInvitationModal(false)} className={styles.btnOutline}>Close</button>
            </div>
            <p style={{ lineHeight: 1.6 }}>Your partner recorded a doubles match involving you. Confirm before a copy appears in your Match History.</p>
            {pendingPartnerMatches.map(item => (
              <div key={item.id} style={{ borderTop: '1px solid #DCE3EE', padding: '12px 0' }}>
                <div><strong>{item.requester_name}</strong> invited you for {item.match_type} on {item.match_date}.</div>
                <div>Against: {[item.opponent_name, item.opponent_name2].filter(Boolean).join(' & ')}</div>
                <div>Scores: {[item.score1, item.score2, item.score3].filter(Boolean).join(', ')} — {item.result}</div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                  <button type="button" className={styles.btnOutline} disabled={Boolean(respondingPartnerId)} onClick={() => respondToPartnerMatch(item.id, false)}>Reject</button>
                  <button type="button" className={styles.btnPrimary} disabled={Boolean(respondingPartnerId)} onClick={() => respondToPartnerMatch(item.id, true)}>Accept match</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {duplicatePrompt && (
        <div className={styles.modalOverlay} style={{ zIndex: 10050 }}>
          <div className={styles.modal} role="alertdialog" aria-modal="true" aria-label="Possible duplicate match" style={{ maxWidth: 460, padding: 24 }}>
            <h3 style={{ margin: '0 0 12px', color: 'var(--text, #0D1B3E)' }}>Possible duplicate match</h3>
            <p style={{ color: 'var(--text-muted, #8892A4)', lineHeight: 1.6 }}>
              A match involving these players, with similar scores and a date within one day, may already exist. Check the history before saving another record.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap', marginTop: 20 }}>
              <button type="button" className={styles.btnOutline} onClick={() => answerDuplicatePrompt(false)}>Review match</button>
              <button type="button" className={styles.btnPrimary} onClick={() => answerDuplicatePrompt(true)}>Save anyway</button>
            </div>
          </div>
        </div>
      )}
      {showAIInsights && (
        <div
          className={styles.modalOverlay}
          style={{ zIndex: 10060, padding: '12px', boxSizing: 'border-box' }}
          onClick={event => {
            if (event.target === event.currentTarget && !generatingAI) setShowAIInsights(false)
          }}
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="AI Performance Insights"
            style={{
              width: 'min(760px, 96vw)',
              maxWidth: '96vw',
              maxHeight: 'min(90vh, 850px)',
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              background: 'var(--card, #FFFFFF)',
            }}
          >
            {/* Fixed header: does not scroll away with long AI responses. */}
            <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '18px 20px', borderBottom: '1px solid var(--line, #E5EAF3)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <span aria-hidden="true" style={{ width: 42, height: 42, flexShrink: 0, display: 'grid', placeItems: 'center', background: '#EAF1FF', borderRadius: 12, color: '#2563EB', fontSize: 22 }}>✦</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.3, color: C.text }}>AI Performance Insights</div>
                  <div style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>Personalized badminton analysis · Gemini AI</div>
                </div>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                aria-label="Close AI insights"
                onClick={() => setShowAIInsights(false)}
                disabled={generatingAI}
                style={{ flexShrink: 0 }}
              >✕</button>
            </div>

            {/* Only the content area scrolls. */}
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '18px 20px', overscrollBehavior: 'contain' }}>
              {aiInsight ? <AIInsightContent content={aiInsight} skills={hasSkillRecord ? skills : []} matches={matches} /> : !generatingAI && !aiError ? (
                <div style={{ padding: '28px 16px', textAlign: 'center', borderRadius: 14, background: 'var(--soft, #F6F8FF)', border: '1px solid var(--line, #E5EAF3)' }}>
                  <div aria-hidden="true" style={{ fontSize: 29, color: '#2563EB', marginBottom: 9 }}>✦</div>
                  <div style={{ color: C.text, fontWeight: 700, fontSize: 16, marginBottom: 7 }}>Ready to analyze your performance?</div>
                  <div style={{ fontSize: 14, color: C.muted, lineHeight: 1.6 }}>Generate a summary, areas to improve, and badminton training suggestions based on your recorded data.</div>
                </div>
              ) : null}

              {generatingAI && (
                <div role="status" style={{ marginTop: 13, padding: 16, borderRadius: 12, background: 'var(--soft, #F6F8FF)', color: C.muted, textAlign: 'center', fontSize: 14 }}>
                  Generating insights from your ShuttleTrack records...
                </div>
              )}
              {aiError && (
                <div role="alert" style={{ marginTop: 13, padding: 12, borderRadius: 10, background: '#FFF3D6', color: '#92400E', overflowWrap: 'anywhere', fontSize: 14 }}>
                  {aiError}
                </div>
              )}
              <div style={{ marginTop: 16, padding: '10px 12px', borderRadius: 10, background: 'var(--soft, #F6F8FF)', border: '1px solid var(--line, #E5EAF3)', color: C.text, fontSize: 13, lineHeight: 1.55 }}>
                <strong style={{ fontWeight: 700 }}>Daily AI allowance:</strong>{' '}
                {aiUsageLoading ? 'Checking remaining generations...' : aiRemaining === null
                  ? 'Allowance unavailable. You can try generating; the server will enforce the limit.'
                  : aiRemaining === 0
                    ? '0 of 5 generations remaining today. New generations are available tomorrow (Malaysia time).'
                    : `${aiRemaining} of 5 generations remaining today.`}
                {' '}Reopening an existing result does not use another generation.
              </div>
              <div style={{ marginTop: 12, color: C.muted, fontSize: 12, lineHeight: 1.65 }}>
                AI-generated guidance may be inaccurate and is not medical advice. Generating insights sends selected match, skill, fitness, recovery and training data to Google Gemini. Insights are not saved to ShuttleTrack's database.
              </div>
            </div>

            {/* Fixed actions: accessible even for long AI responses. */}
            <div style={{ flexShrink: 0, padding: '13px 20px', borderTop: '1px solid var(--line, #E5EAF3)', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: 10, background: 'var(--card, #FFFFFF)' }}>
              <button type="button" className={styles.btnOutline} onClick={() => setShowAIInsights(false)} disabled={generatingAI}>
                Close
              </button>
              <button type="button" className={styles.btnPrimary} onClick={generateAIInsights}
                disabled={generatingAI || (aiRemaining === 0 && aiUsageDate === getMalaysiaUsageDate())}>
                {generatingAI ? 'Generating...' : aiRemaining === 0 && aiUsageDate === getMalaysiaUsageDate()
                  ? 'Daily Limit Reached' : aiInsight ? '↻ Regenerate Insights' : '✦ Generate AI Insights'}
              </button>
            </div>
          </div>
        </div>
      )}
      {deleteMatchTarget && (
        <div className={styles.modalOverlay} style={{ zIndex: 10050 }}>
          <div className={styles.modal} role="alertdialog" aria-modal="true" aria-label="Delete match" style={{ maxWidth: 460, padding: 24 }}>
            <h3 style={{ margin: '0 0 12px', color: 'var(--text, #0D1B3E)' }}>Delete match?</h3>
            <p style={{ color: 'var(--text-muted, #8892A4)', lineHeight: 1.6 }}>
              {DELETE_MESSAGE}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap', marginTop: 20 }}>
              <button type="button" className={styles.btnOutline} disabled={deletingMatch} onClick={() => setDeleteMatchTarget(null)}>Cancel</button>
              <button type="button" disabled={deletingMatch} onClick={confirmDeleteMatch} style={{ background: '#DC2626', color: '#fff', border: 0, borderRadius: 9, padding: '10px 16px', cursor: deletingMatch ? 'wait' : 'pointer', fontWeight: 700 }}>
                {deletingMatch ? 'Deleting...' : 'Delete match'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}