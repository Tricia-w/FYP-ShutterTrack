import { useCallback, useEffect, useRef, useState } from 'react'
import NotificationBell from '../Notifications/NotificationBell'
import { supabase } from '../../lib/supabase'
import MonthlyTrendLineChart from '../Layout/MonthlyTrendLineChart'
import CoachServicePayments from './expenses/CoachServicePayments'
import RecurringExpenses from './expenses/RecurringExpenses'
import styles from '../Layout/Pages.module.css'
import Loader from '../Loader/Loader'
import useLoadingDelay from '../Loader/LoadingDelay'

const categoryInfo = {
  Court: { label: 'Court rental', badge: 'blue', color: '#1A5FFF' },
  Equipment: { label: 'Equipment', badge: 'green', color: '#00C48C' },
  Shuttlecocks: { label: 'Shuttlecocks', badge: 'green', color: '#00C48C' },
  Stringing: { label: 'Stringing', badge: 'purple', color: '#7C3AED' },
  Transport: { label: 'Transport', badge: 'amber', color: '#F59E0B' },
  Other: { label: 'Other', badge: 'gray', color: '#8892A4' },
  'Coaching Fees': { label: 'Coaching fees', badge: 'purple', color: '#7C3AED' },
}

const MONTH_NAMES_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

const today = new Date()
const currentYear = today.getFullYear()
const currentMonthIndex = today.getMonth()
const currentMonthKey = `${MONTH_NAMES_LONG[currentMonthIndex]} ${currentYear}`
const baseMonthOptions = Array.from(
  { length: currentMonthIndex + 1 },
  (_, i) => `${MONTH_NAMES_LONG[i]} ${currentYear}`
)

const C = {
  text: 'var(--text, #0D1B3E)',
  muted: 'var(--text-muted, #8892A4)',
  card: 'var(--card, #FFFFFF)',
  soft: 'var(--soft, #EEF1F8)',
  line: 'var(--line, #EEF1F8)',
}

function ExpenseIcon({ type, color = 'currentColor', size = 18 }) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    'aria-hidden': true,
  }
  if (type === 'bell') {
    return (
      <svg {...props}>
        <path
          d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M10 21h4"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  if (type === 'wallet') {
    return (
      <svg {...props}>
        <rect
          x="3"
          y="6"
          width="18"
          height="13"
          rx="3"
          stroke={color}
          strokeWidth="1.8"
        />
        <path
          d="M3 10h18"
          stroke={color}
          strokeWidth="1.8"
        />
        <path
          d="M16 13h3"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  if (type === 'budget') {
    return (
      <svg {...props}>
        <rect
          x="4"
          y="3"
          width="16"
          height="18"
          rx="3"
          stroke={color}
          strokeWidth="1.8"
        />
        <path
          d="M8 8h8M8 12h8M8 16h5"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  if (type === 'trend') {
    return (
      <svg {...props}>
        <path
          d="M4 17l5-5 4 4 7-8"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M15 8h5v5"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (type === 'average') {
    return (
      <svg {...props}>
        <circle
          cx="12"
          cy="12"
          r="8"
          stroke={color}
          strokeWidth="1.8"
        />
        <path
          d="m8.5 12 2.3 2.3L15.8 9"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (type === 'warning') {
    return (
      <svg {...props}>
        <path
          d="M10.3 4.9 2.8 18a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 4.9a2 2 0 0 0-3.4 0Z"
          stroke={color}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M12 9v4M12 17h.01"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  if (type === 'check') {
    return (
      <svg {...props}>
        <circle
          cx="12"
          cy="12"
          r="9"
          stroke={color}
          strokeWidth="1.8"
        />
        <path
          d="m8 12.5 2.5 2.5L16 9.5"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (type === 'info') {
    return (
      <svg {...props}>
        <circle
          cx="12"
          cy="12"
          r="9"
          stroke={color}
          strokeWidth="1.8"
        />
        <path
          d="M12 11v5M12 8h.01"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  return null
}

function getSuggestionMeta(type) {
  if (type === 'danger') {
    return {
      icon: 'warning',
      background: '#FEE2E2',
      color: '#EF4444',
    }
  }
  if (type === 'warning') {
    return {
      icon: 'warning',
      background: '#FEF3C7',
      color: '#F59E0B',
    }
  }
  if (type === 'success') {
    return {
      icon: 'check',
      background: '#DDF8EF',
      color: '#00C48C',
    }
  }
  return {
    icon: 'info',
    background: '#E8EFFE',
    color: '#1A5FFF',
  }
}

function formatRM(v) {
  return `RM ${Number(v || 0).toFixed(2)}`
}

function formatRMNoDecimal(v) {
  return `RM ${Math.round(Number(v || 0))}`
}

function getLocalDateISO(value) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function getTodayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`
}

const RECEIPT_BUCKET = 'shuttletrack-payment-receipts'
const RECEIPT_LIMIT = 5 * 1024 * 1024
const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

function validateReceiptFile(file) {
  if (!file) return
  if (!RECEIPT_TYPES.includes(file.type)) throw new Error('Choose a JPG, PNG, WebP image or PDF.')
  if (file.size > RECEIPT_LIMIT) throw new Error('Receipt must be 5 MB or smaller.')
}

async function uploadPaymentReceipt(userId, kind, recordId, file) {
  validateReceiptFile(file)
  if (!userId || !recordId || !file) throw new Error('Missing receipt or payment record.')
  const suffix = file.type === 'application/pdf' ? 'pdf'
    : file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  const path = `${userId}/${kind}/${recordId}/${unique}.${suffix}`
  const { error } = await supabase.storage.from(RECEIPT_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false, cacheControl: '3600' })
  if (error) throw error
  return path
}

async function viewPaymentReceipt(path) {
  if (!path) return
  // Open during the click so browsers do not block the tab after awaiting a signed URL.
  const tab = window.open('about:blank', '_blank')
  if (tab) tab.opener = null
  try {
    const { data, error } = await supabase.storage.from(RECEIPT_BUCKET)
      .createSignedUrl(path, 120)
    if (error || !data?.signedUrl) throw error || new Error('Receipt could not be opened.')
    if (tab) tab.location.replace(data.signedUrl)
    else window.location.assign(data.signedUrl)
  } catch (error) {
    if (tab) tab.close()
    throw error
  }
}

function createEmptyExpenseForm() {
  return {
    date: getTodayISO(),
    category: 'Court',
    desc: '',
    amount: '',
    payment_status: 'paid',
    recurrence: 'once',
  }
}

function parseMonth(monthStr) {
  const [monthName, yearText] = monthStr.split(' ')
  return {
    monthIdx: MONTH_NAMES_LONG.indexOf(monthName),
    year: Number(yearText),
  }
}

function sortMonths(months) {
  return [...months].sort((a, b) => {
    const ma = parseMonth(a)
    const mb = parseMonth(b)
    if (ma.year !== mb.year) return ma.year - mb.year
    return ma.monthIdx - mb.monthIdx
  })
}

function isoToDisplay(iso) {
  if (!iso) return { dateStr: '', monthKey: '' }
  const [year, month, day] = iso.split('-').map(Number)
  const monthIdx = month - 1
  return {
    dateStr: `${day} ${MONTH_NAMES_SHORT[monthIdx]}`,
    monthKey: `${MONTH_NAMES_LONG[monthIdx]} ${year}`,
  }
}

function getCategoryBadgeClass(color) {
  if (color === 'blue') return styles.badgeBlue
  if (color === 'green') return styles.badgeGreen
  if (color === 'purple') return styles.badgePurple
  if (color === 'amber') return styles.badgeAmber
  return styles.badgeGray
}

const PERSONAL_EXPENSE_CATEGORIES = ['Court', 'Equipment', 'Shuttlecocks', 'Stringing', 'Transport', 'Coaching Fees', 'Other']
const CUSTOM_CATEGORY_OPTION = '__custom_expense_category__'

function ExpenseModal({ title, form, onChange, onSave, onClose, onDelete, savedCategories = [], onSaveCategory, onRemoveCategory, onReceiptSelected, receiptPath }) {
  const [categoryBusy, setCategoryBusy] = useState(false)
  const [categoryError, setCategoryError] = useState('')
  const savedCategoryNames = savedCategories.map(item => item.name)
  const knownCategories = [...PERSONAL_EXPENSE_CATEGORIES, ...savedCategoryNames]

  const [customCategoryOpen, setCustomCategoryOpen] = useState(
    () => Boolean(form.category && !knownCategories.includes(form.category))
  )
  const [customCategoryText, setCustomCategoryText] = useState(
    () => !knownCategories.includes(form.category) ? form.category : ''
  )
  const categoryIsCustom = customCategoryOpen || !knownCategories.includes(form.category)
  const saveCustomCategory = async () => {
    setCategoryError('')
    const name = customCategoryText.trim().replace(/\s+/g, ' ')
    if (!name || name.length > 60) {
      setCategoryError('Enter a category name (1–60 characters).')
      return
    }
    setCategoryBusy(true)
    try {
      const savedName = await onSaveCategory(name)
      setCustomCategoryOpen(false)
      onChange('category', savedName)
    } catch (error) {
      setCategoryError(error?.message || 'Unable to save category.')
    } finally {
      setCategoryBusy(false)
    }
  }
  const removeSavedCategory = async item => {
    if (!window.confirm(`Remove "${item.name}" from your saved categories? Existing expense records will not be changed.`)) return
    setCategoryBusy(true)
    setCategoryError('')
    try {
      await onRemoveCategory(item)
      if (form.category === item.name) {
        setCustomCategoryOpen(false)
        setCustomCategoryText('')
        onChange('category', 'Other')
      }
    } catch (error) {
      setCategoryError(error?.message || 'Unable to remove category.')
    } finally {
      setCategoryBusy(false)
    }
  }
  const setCategoryChoice = value => {
    if (value === CUSTOM_CATEGORY_OPTION) {
      setCustomCategoryOpen(true)
      setCustomCategoryText('')
      onChange('category', '')
    } else {
      setCustomCategoryOpen(false)
      onChange('category', value)
    }
  }

  return (
    <div
      className={styles.modalOverlay}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className={styles.modal} style={{ maxWidth: 480 }}>
        <div className={styles.modalHead}>
          <div className={styles.modalTitle}>{title}</div>
          <button className={styles.modalClose} onClick={onClose}>✕</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div className={styles.formRow}>
            {form.recurrence === 'monthly' ? (
              <>
                <label className={styles.formLabel}>Start month</label>
                <input
                  className={styles.formInput}
                  type="month"
                  value={(form.date || '').slice(0, 7)}
                  onChange={e => {
                    const month = e.target.value
                    if (month) onChange('date', `${month}-${String(Number((form.date || '').slice(8, 10)) || 1).padStart(2, '0')}`)
                  }}
                />
              </>
            ) : (
              <>
                <label className={styles.formLabel}>Expense / due date</label>
                <input
                  className={styles.formInput}
                  type="date"
                  value={form.date}
                  onChange={e => onChange('date', e.target.value)}
                />
              </>
            )}
          </div>
          <div className={styles.formRow}>
            <label className={styles.formLabel}>Category</label>
            <select
              className={styles.formSelect}
              value={categoryIsCustom ? CUSTOM_CATEGORY_OPTION : form.category}
              onChange={e => setCategoryChoice(e.target.value)}
            >
              {PERSONAL_EXPENSE_CATEGORIES.map(category => (
                <option key={category} value={category}>{category}</option>
              ))}
              {savedCategories.map(item => (
                <option key={item.id} value={item.name}>{item.name}</option>
              ))}
              <option value={CUSTOM_CATEGORY_OPTION}>+ Add custom category...</option>
            </select>
            {categoryIsCustom && (
              <div style={{ display: 'flex', gap: 7, marginTop: 8, alignItems: 'center' }}>
                <input
                  className={styles.formInput}
                  aria-label="Custom expense category"
                  placeholder="e.g. Tournament fees"
                  maxLength={60}
                  value={customCategoryText}
                  onChange={e => {
                    setCustomCategoryText(e.target.value)
                    onChange('category', e.target.value)
                    setCategoryError('')
                  }}
                  style={{ minWidth: 0, flex: '1 1 auto' }}
                />
                <button type="button" className={styles.btnOutline} disabled={categoryBusy || !customCategoryText.trim()} onClick={saveCustomCategory} style={{ flexShrink: 0, fontSize: 11, padding: '8px 10px' }}>
                  {categoryBusy ? 'Saving...' : 'Save Category'}
                </button>
              </div>
            )}
            {savedCategories.length > 0 && (
              <div style={{ marginTop: 7, fontSize: 11, color: C.muted }}>
                <div style={{ marginBottom: 5 }}>Saved categories (click × to remove)</div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {savedCategories.map(item => (
                    <span key={item.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 7px', border: `1px solid ${C.line}`, borderRadius: 8 }}>
                      {item.name}
                      <button type="button" disabled={categoryBusy} title={`Remove ${item.name}`} aria-label={`Remove saved category ${item.name}`} onClick={() => removeSavedCategory(item)} style={{ border: 0, background: 'transparent', color: '#DC2626', cursor: 'pointer', padding: 0 }}>×</button>
                    </span>
                  ))}
                </div>
              </div>
            )}
            {categoryError && <div role="alert" style={{ color: '#DC2626', fontSize: 11, marginTop: 6 }}>{categoryError}</div>}
          </div>
        </div>
        <div className={styles.formRow}>
          <label className={styles.formLabel}>Description optional</label>
          <input
            className={styles.formInput}
            placeholder="e.g. Kompleks Sukan court"
            value={form.desc}
            onChange={e => onChange('desc', e.target.value)}
          />
        </div>
        <div className={styles.formRow}>
          <label className={styles.formLabel}>Amount RM</label>
          <input
            className={styles.formInput}
            type="number"
            placeholder="e.g. 20"
            value={form.amount}
            onChange={e => onChange('amount', e.target.value)}
          />
        </div>
        {!onDelete && title === 'Add Expense' && <div className={styles.formRow}>
          <label className={styles.formLabel}>Payment type</label>
          <select className={styles.formSelect} value={form.recurrence || 'once'}
            onChange={e => {
              const nextType = e.target.value
              onChange('recurrence', nextType)
              if (nextType === 'monthly') onChange('payment_status', 'unpaid')
              if (nextType === 'once' && form.date) {
                const year = Number(form.date.slice(0, 4))
                const month = Number(form.date.slice(5, 7))
                const day = Number(form.date.slice(8, 10))
                const lastDay = new Date(year, month, 0).getDate()
                onChange('date', `${form.date.slice(0, 7)}-${String(Math.min(day || 1, lastDay)).padStart(2, '0')}`)
              }
            }}>
            <option value="once">One-time expense</option>
            <option value="monthly">Monthly recurring expense</option>
          </select>
          {form.recurrence === 'monthly' && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div>
                <label className={styles.formLabel} htmlFor="monthly-expense-due-day">Due day each month</label>
                <select
                  id="monthly-expense-due-day"
                  className={styles.formSelect}
                  value={String(Number((form.date || '').slice(8, 10)) || 1)}
                  onChange={e => onChange('date', `${(form.date || getTodayISO()).slice(0, 7)}-${String(e.target.value).padStart(2, '0')}`)}
                >
                  {Array.from({ length: 31 }, (_, index) => index + 1).map(day => (
                    <option key={day} value={String(day)}>Day {day}</option>
                  ))}
                </select>
              </div>
              <div style={{ fontSize: 11, color: C.muted, lineHeight: 1.55, paddingTop: 4 }}>
                One unpaid charge per month, starting from your chosen month. For shorter months, the last day is used. You can edit or pause future charges under Recurring Expenses.
              </div>
            </div>
          )}
        </div>}
        {form.recurrence !== 'monthly' && <div className={styles.formRow}>
          <label className={styles.formLabel}>Payment status</label>
          <select className={styles.formSelect} value={form.payment_status || 'paid'}
            onChange={e => onChange('payment_status', e.target.value)}>
            <option value="paid">Paid — include in Expense Log</option>
            <option value="unpaid">Not Paid — show in Upcoming Payments</option>
          </select>
          <div style={{ fontSize: 11, marginTop: 5, color: C.muted }}>
            Unpaid amounts stay in Upcoming Payments after the due date until marked paid.
          </div>
        </div>}
        {form.recurrence !== 'monthly' && <div className={styles.formRow}>
          <label className={styles.formLabel}>Receipt / proof (optional)</label>
          <input type="file" className={styles.formInput} accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={e => onReceiptSelected?.(e.target.files?.[0] || null)} />
          {receiptPath && <button type="button" className={styles.btnOutline} style={{ marginTop:7, fontSize:12 }}
            onClick={async () => { try { await viewPaymentReceipt(receiptPath) } catch (e) { window.alert(e.message) } }}>
            View saved receipt
          </button>}
          <div style={{ fontSize:11, color:C.muted, marginTop:4 }}>JPG, PNG, WebP or PDF, up to 5 MB</div>
        </div>}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22, paddingTop: 10, gap: 12 }}>
          {onDelete ? (
            <button
              onClick={onDelete}
              style={{
                padding: '9px 16px',
                borderRadius: 10,
                border: '1.5px solid #FCA5A5',
                background: '#FEF2F2',
                color: '#EF4444',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Delete
            </button>
          ) : <div />}
          <div style={{ display: 'flex', gap: 10 }}>
            <button className={styles.btnOutline} onClick={onClose}>Cancel</button>
            <button className={styles.btnPrimary} onClick={onSave}>Save</button>
          </div>
        </div>
      </div>
    </div>
  )
}

function BudgetModal({
  monthlyBudget,
  setMonthlyBudget,
  selectedMonthTotal,
  budgetUsedPercent,
  onClose,
  onSave,
}) {

  return (
    <div
      className={styles.modalOverlay}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className={styles.modal} style={{ maxWidth: 420 }}>
        <div className={styles.modalHead}>
          <div className={styles.modalTitle}>Set Monthly Budget</div>
          <button className={styles.modalClose} onClick={onClose}>✕</button>
        </div>
        <div className={styles.formRow}>
          <label className={styles.formLabel}>Monthly badminton budget</label>
          <input
            className={styles.formInput}
            type="number"
            value={monthlyBudget}
            onChange={e => setMonthlyBudget(Number(e.target.value))}
            placeholder="Example: 200"
          />
        </div>
        <div className={styles.statRow}>
          <span className={styles.statLabel}>Current spending</span>
          <span className={styles.statVal}>{formatRM(selectedMonthTotal)}</span>
        </div>
        <div className={styles.statRow}>
          <span className={styles.statLabel}>Budget used</span>
          <span className={styles.statVal}>
            {Number.isFinite(budgetUsedPercent) ? `${budgetUsedPercent}%` : '—'}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
          <button className={styles.btnOutline} onClick={onClose}>Cancel</button>
          <button className={styles.btnPrimary} onClick={onSave}>Save Budget</button>
        </div>
      </div>
    </div>
  )
}


// Quick calculator for badminton expenses. Calculations stay local and are not saved.
function ExpenseCalculator({ onClose }) {
  const [display, setDisplay] = useState('0')
  const [storedValue, setStoredValue] = useState(null)
  const [operator, setOperator] = useState(null)
  const [startNewNumber, setStartNewNumber] = useState(false)
  const [error, setError] = useState('')

  const calculate = (left, right, operation) => {
    if (operation === '+') return left + right
    if (operation === '−') return left - right
    if (operation === '×') return left * right
    if (operation === '÷') return right === 0 ? null : left / right
    return right
  }

  const formatResult = value => {
    if (value === null || !Number.isFinite(value)) return null
    return String(Number(value.toPrecision(12)))
  }

  const pressKey = key => {
    if (key === 'C') {
      setDisplay('0')
      setStoredValue(null)
      setOperator(null)
      setStartNewNumber(false)
      setError('')
      return
    }
    if (error) return

    if (key === '⌫') {
      if (startNewNumber) return
      setDisplay(previous => previous.length <= 1 || (previous.length === 2 && previous.startsWith('-')) ? '0' : previous.slice(0, -1))
      return
    }
    if (/^[0-9]$/.test(key) || key === '.' || key === '00') {
      if (startNewNumber) {
        setDisplay(key === '.' ? '0.' : key)
        setStartNewNumber(false)
      } else if (key === '.') {
        if (!display.includes('.')) setDisplay(previous => `${previous}.`)
      } else {
        setDisplay(previous => previous === '0' ? (key === '00' ? '0' : key) : previous.length + key.length > 16 ? previous : `${previous}${key}`)
      }
      return
    }
    if (key === '%') {
      const result = formatResult(Number(display) / 100)
      if (result !== null) setDisplay(result)
      return
    }
    if (['+', '−', '×', '÷'].includes(key)) {
      const currentValue = Number(display)
      if (operator && storedValue !== null && !startNewNumber) {
        const result = formatResult(calculate(storedValue, currentValue, operator))
        if (result === null) {
          setError('Cannot divide by zero')
          return
        }
        setDisplay(result)
        setStoredValue(Number(result))
      } else {
        setStoredValue(currentValue)
      }
      setOperator(key)
      setStartNewNumber(true)
      return
    }
    if (key === '=' && operator && storedValue !== null) {
      const result = formatResult(calculate(storedValue, Number(display), operator))
      if (result === null) {
        setError('Cannot divide by zero')
        return
      }
      setDisplay(result)
      setStoredValue(null)
      setOperator(null)
      setStartNewNumber(true)
    }
  }

  const keys = [
    'C', '⌫', '%', '÷',
    '7', '8', '9', '×',
    '4', '5', '6', '−',
    '1', '2', '3', '+',
    '0', '00', '.', '=',
  ]

  return (
    <div className={styles.modalOverlay} onClick={event => event.target === event.currentTarget && onClose()}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Expense calculator"
        style={{ width: 'min(360px, 92vw)', maxHeight: '90vh', overflowY: 'auto', padding: 20 }}>
        <div className={styles.modalHead}>
          <div className={styles.modalTitle}>Calculator</div>
          <button type="button" className={styles.modalClose} aria-label="Close calculator" onClick={onClose}>✕</button>
        </div>
        <div style={{ padding: '14px 12px', borderRadius: 12, background: C.soft, textAlign: 'right', marginBottom: 12, minHeight: 77 }}>
          <div style={{ fontSize: 12, color: C.muted, minHeight: 18 }}>
            {storedValue !== null && operator ? `${storedValue} ${operator}` : 'Calculator · RM'}
          </div>
          <div aria-live="polite" style={{ fontSize: 29, fontWeight: 700, color: error ? '#DC2626' : C.text, overflowWrap: 'anywhere' }}>
            {error || display}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
          {keys.map(key => (
            <button key={key} type="button" onClick={() => pressKey(key)}
              style={{ height: 48, borderRadius: 10, border: `1px solid ${C.line}`,
                background: key === '=' ? '#16A34A' : ['+', '−', '×', '÷'].includes(key) ? '#E8EFFE' : C.card,
                color: key === '=' ? '#FFFFFF' : C.text, fontSize: 18, fontWeight: 700, cursor: 'pointer' }}>
              {key}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 12, fontSize: 12, color: C.muted, textAlign: 'center' }}>
          For quick calculations only. Results are not added to expenses.
        </div>
      </div>
    </div>
  )
}

const groupPanelCss = {
  label: { fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 5, display: 'block' },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  small: { fontSize: 12, color: C.muted },
  chip: { padding: '4px 9px', borderRadius: 20, background: C.soft, fontSize: 11, fontWeight: 700 },
}

function GroupExpenseManager({ currentUserId, onGroupChanged }) {
  const [items, setItems] = useState([])
  const [savedGroups, setSavedGroups] = useState([])
  const [loadingGroups, setLoadingGroups] = useState(true)
  const [section, setSection] = useState('active')
  const [creating, setCreating] = useState(false)
  const [editingExpenseId, setEditingExpenseId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [groupModal, setGroupModal] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [editingGroupId, setEditingGroupId] = useState(null)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('Court')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(getTodayISO())
  const [notes, setNotes] = useState('')
  const [players, setPlayers] = useState([])
  const [manualName, setManualName] = useState('')
  const [playerQuery, setPlayerQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [playerSearchError, setPlayerSearchError] = useState('')
  const [expandedId, setExpandedId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [groupProofs, setGroupProofs] = useState({})
  const [groupPaymentDetail, setGroupPaymentDetail] = useState(null)
  const [groupProofFile, setGroupProofFile] = useState(null)
  const [groupProofNote, setGroupProofNote] = useState('')
  const [groupProofError, setGroupProofError] = useState('')
  const [groupCorrectionOpen, setGroupCorrectionOpen] = useState(false)
  const [groupCorrectionReason, setGroupCorrectionReason] = useState('')
  const [chatInviteWarning, setChatInviteWarning] = useState('')
  const initialInviteSyncDone = useRef(false)
  const inviteSyncInProgress = useRef(new Set())

  // Keep the Expenses record as the source of truth. A DM card is only a link
  // to that record, not a second invitation. Handles older pending expenses too.
  const syncGroupExpenseChatInvites = useCallback(async (expenseRows) => {
    if (!currentUserId) return
    const errors = []
    const eligible = (expenseRows || []).filter(expense =>
      expense.created_by === currentUserId && expense.status === 'active')
    for (const expense of eligible) {
      for (const participant of (expense.group_expense_participants || [])) {
        if (!participant.user_id || participant.user_id === currentUserId ||
          participant.request_status !== 'pending') continue
        const marker = `[[st-group-expense:${expense.id}:${participant.id}]]`
        if (inviteSyncInProgress.current.has(marker)) continue
        inviteSyncInProgress.current.add(marker)
        try {
          const { data: opened, error: openError } = await supabase.rpc('st_open_dm', {
            p_other: participant.user_id,
          })
          if (openError) throw openError
          const conversationId = typeof opened === 'string' ? opened :
            (opened?.id || opened?.conversation_id)
          if (!conversationId) throw new Error('Could not open the participant conversation.')
          // Search by the participant's unique, stored invitation marker. Search
          // ALL message types so previously delivered cards are not duplicated.
          const { data: previous, error: previousError } = await supabase
            .from('st_direct_messages')
            .select('id')
            .eq('conversation_id', conversationId)
            .eq('sender_id', currentUserId)
            .ilike('body', `%${marker}%`)
            .limit(1)
          if (previousError) throw previousError
          if ((previous || []).length) continue
          const content = `Group expense: ${expense.title}\nYour share: RM ${Number(participant.amount_owed || 0).toFixed(2)}\n${marker}`
          // st_send_dm validates invitation kinds independently. The database
          // already created the *actual* expense invitation, so send a normal
          // DM and render it as a group expense card using its linked marker.
          // Do not pass an unsupported group_expense invitation/reference.
          const { error: sendError } = await supabase.rpc('st_send_dm', {
            p_conversation: conversationId,
            p_body: content,
            p_kind: 'text',
            p_invite_type: null,
            p_reference: null,
          })
          if (sendError) throw sendError
        } catch (error) {
          console.error('Group expense chat invitation:', expense.id, participant.id, error)
          errors.push(`${participant.player_name || 'Participant'}: ${error.message || 'Chat delivery failed'}`)
        } finally {
          inviteSyncInProgress.current.delete(marker)
        }
      }
    }
    if (errors.length) setChatInviteWarning(`The group expense was saved, but some chat cards could not be delivered: ${errors.join('; ')}`)
    else setChatInviteWarning('')
  }, [currentUserId])



  // Chat updates are informational: the existing Expenses RPC remains authoritative.
  // One marker per successful action; repeated sends with the same marker are skipped.
  const sendGroupExpenseChatUpdate = async ({ participant, expense, action, detail = '', recipientId, token }) => {
    if (!participant?.id || !expense?.id || !recipientId || recipientId === currentUserId) return
    const marker = `[[st-group-update:${expense.id}:${participant.id}:${action}:${token}]]`
    try {
      const { data: opened, error: openError } = await supabase.rpc('st_open_dm', { p_other: recipientId })
      if (openError) throw openError
      const conversationId = typeof opened === 'string' ? opened : (opened?.id || opened?.conversation_id)
      if (!conversationId) throw new Error('Could not open the chat conversation.')
      const { data: existing, error: checkError } = await supabase.from('st_direct_messages')
        .select('id').eq('conversation_id', conversationId).ilike('body', `%${marker}%`).limit(1)
      if (checkError) throw checkError
      if (existing?.length) return
      const amount = `RM ${Number(participant.amount_owed || 0).toFixed(2)}`
      const labels = {
        accept: `${participant.player_name || 'A player'} accepted the group expense request.`,
        decline: `${participant.player_name || 'A player'} declined the group expense request.`,
        paid: `${participant.player_name || 'A player'} submitted payment of ${amount} for confirmation.`,
        confirmed: `Your payment of ${amount} has been confirmed.`,
        correction: `A correction was requested for your payment of ${amount}. Please check Expenses.`,
      }
      const body = `Group expense: ${expense.title || 'Shared expense'}\n${labels[action] || 'Group expense updated.'}${detail ? `\n${detail}` : ''}\n${marker}`
      const { error: sendError } = await supabase.rpc('st_send_dm', {
        p_conversation: conversationId, p_body: body, p_kind: 'text', p_invite_type: null, p_reference: null,
      })
      if (sendError) throw sendError
    } catch (chatError) {
      console.warn('Group expense updated, but chat notification was not delivered:', chatError)
      setChatInviteWarning(`Expense was updated, but the chat notification could not be delivered: ${chatError.message || 'Unknown error'}`)
    }
  }
  const groupActionToken = () => (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`

  const load = useCallback(async () => {
    if (!currentUserId) return
    setLoadingGroups(true)
    const [expenseRes, savedRes] = await Promise.all([
      supabase.from('group_expenses')
        .select('*,group_expense_participants(*)')
        .order('expense_date', { ascending: false }),
      supabase.from('expense_saved_groups')
        .select('*,expense_saved_group_members(*)')
        .order('group_name', { ascending: true }),
    ])
    if (expenseRes.error) console.error('Group expense load:', expenseRes.error)
    if (savedRes.error) console.error('Saved group load:', savedRes.error)
    setItems(expenseRes.data || [])
    // One-time backfill: previously created, still-pending group invitations
    // also appear in Messages, without duplicating an existing DM card.
    if (!expenseRes.error && !initialInviteSyncDone.current) {
      initialInviteSyncDone.current = true
      void syncGroupExpenseChatInvites(expenseRes.data || [])
    }
    setSavedGroups(savedRes.data || [])
    const ids = (expenseRes.data || []).flatMap(expense =>
      (expense.group_expense_participants || []).map(participant => participant.id))
    if (ids.length) {
      const { data: proofs, error: proofError } = await supabase
        .from('group_expense_payment_proofs').select('*').in('participant_id', ids)
      if (proofError) console.error('Group payment proof load:', proofError)
      setGroupProofs(Object.fromEntries((proofs || []).map(proof => [proof.participant_id, proof])))
    } else setGroupProofs({})
    setLoadingGroups(false)
    return expenseRes.data || []
  }, [currentUserId, syncGroupExpenseChatInvites])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!playerQuery.trim() || playerQuery.trim().length < 2) {
      setSearchResults([])
      setSearching(false)
      setPlayerSearchError('')
      return
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      setSearching(true)
      const { data, error } = await supabase.rpc('search_group_expense_players', { p_query: playerQuery.trim() })
      if (!cancelled) {
        setSearchResults(error ? [] : (data || []))
        setSearching(false)
        setPlayerSearchError(error ? 'Unable to search players. Run Group_Expense_Search_All_Players.sql in Supabase.' : '')
        if (error) console.error('Player search:', error)
      }
    }, 300)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [playerQuery])

  const addPlayer = player => {
    const id = player.user_id || null
    const name = String(player.player_name || '').trim()
    if (!name) return
    if (id && players.some(p => p.user_id === id)) return
    if (!id && players.some(p => !p.user_id && p.player_name.toLowerCase() === name.toLowerCase())) return
    setPlayers(prev => [...prev, { user_id: id, player_name: name }])
    setManualName('')
    setPlayerQuery('')
    setSearchResults([])
  }
  const applySavedGroup = id => {
    const group = savedGroups.find(s => s.id === id)
    if (group) setPlayers((group.expense_saved_group_members || []).map(p => ({
      user_id: p.user_id || null, player_name: p.player_name,
    })))
  }
  const resetForm = () => {
    setEditingExpenseId(null)
    setCreating(false); setTitle(''); setAmount(''); setCategory('Court')
    setDate(getTodayISO()); setNotes(''); setPlayers([])
    setManualName(''); setPlayerQuery('')
  }
  const canEditExpense = item => (
    item.created_by === currentUserId &&
    item.status === 'active' &&
    (item.group_expense_participants || []).length > 0 &&
    (item.group_expense_participants || []).every(p =>
      p.request_status === 'pending' && p.payment_status === 'unpaid'
    )
  )
  const beginEditExpense = item => {
    if (!canEditExpense(item)) return
    setGroupModal(false)
    setEditingExpenseId(item.id)
    setTitle(item.title || '')
    setCategory(item.category || 'Court')
    setAmount(String(item.total_amount ?? ''))
    setDate(item.expense_date || getTodayISO())
    setNotes(item.notes || '')
    setPlayers((item.group_expense_participants || []).map(p => ({
      user_id: p.user_id || null,
      player_name: p.player_name,
    })))
    setManualName('')
    setPlayerQuery('')
    setSearchResults([])
    setCreating(true)
  }
  const createExpense = async () => {
    const parsed = Number(amount)
    if (!title.trim() || !Number.isFinite(parsed) || parsed <= 0 || Math.abs(Math.round(parsed * 100) - parsed * 100) > 0.000001) {
      alert('Enter a title and a valid amount with at most 2 decimal places.'); return
    }
    if (!players.length) { alert('Add at least one other player.'); return }
    setSaving(true)
    const { error } = await supabase.rpc('create_group_expense', {
      p_title: title.trim(), p_category: category, p_total_amount: parsed,
      p_players: players, p_expense_date: date, p_notes: notes.trim() || null,
    })
    setSaving(false)
    if (error) { alert(error.message || 'Unable to create group expense.'); return }
    resetForm()
    const updated = await load()
    await syncGroupExpenseChatInvites((updated || []).filter(expense =>
      expense.created_by === currentUserId && expense.title === title.trim() &&
      expense.expense_date === date))
    await onGroupChanged()
  }
  const updateExpense = async () => {
    if (!editingExpenseId) return
    const parsed = Number(amount)
    if (!title.trim() || !Number.isFinite(parsed) || parsed <= 0 ||
        Math.abs(Math.round(parsed * 100) - parsed * 100) > 0.000001) {
      alert('Enter a title and a valid amount with at most 2 decimal places.')
      return
    }
    if (!players.length) { alert('Add at least one other player.'); return }
    if (parsed * 100 < players.length + 1) {
      alert('Total is too small to give every player a share.'); return
    }
    setSaving(true)
    const { error } = await supabase.rpc('edit_group_expense', {
      p_expense_id: editingExpenseId,
      p_title: title.trim(),
      p_category: category,
      p_total_amount: parsed,
      p_players: players,
      p_expense_date: date,
      p_notes: notes.trim() || null,
    })
    setSaving(false)
    if (error) { alert(error.message || 'Unable to update group expense.'); return }
    resetForm()
    await load()
    await onGroupChanged()
  }
  const saveGroup = async () => {
    if (!groupName.trim() || !players.length) { alert('Enter a group name and add at least one other player.'); return }
    setSaving(true)
    const { error } = await supabase.rpc('save_expense_group', {
      p_group_name: groupName.trim(), p_players: players, p_group_id: editingGroupId,
    })
    setSaving(false)
    if (error) { alert(error.message || 'Unable to save the group.'); return }
    setGroupModal(false); setEditingGroupId(null); setGroupName(''); setPlayers([])
    await load()
  }
  const deleteSavedGroup = async group => {
    if (!window.confirm(`Delete saved group "${group.group_name}"? Previous expenses will stay in History.`)) return
    const { error } = await supabase.rpc('delete_expense_saved_group', { p_group_id: group.id })
    if (error) { alert(error.message); return }
    await load()
  }
  const handlePayment = async (participant, action) => {
    const expense = items.find(entry => (entry.group_expense_participants || []).some(p => p.id === participant.id))
    const recipientId = expense?.created_by === currentUserId ? participant.user_id : expense?.created_by
    const token = groupActionToken()
    setBusyId(participant.id)
    const { error } = await supabase.rpc('update_group_expense_payment', {
      p_participant_id: participant.id, p_action: action,
    })
    setBusyId(null)
    if (error) { alert(error.message || 'Unable to update payment.'); return }
    if ((action === 'accept' || action === 'decline') && expense) {
      await sendGroupExpenseChatUpdate({ participant, expense, action, recipientId, token })
    }
    await load()
    await onGroupChanged()
  }
  const openGroupPaymentDetail = (participant, item, owned) => {
    setGroupPaymentDetail({ participant, item, owned })
    setGroupProofNote(groupProofs[participant.id]?.payment_note || '')
    setGroupProofFile(null)
    setGroupProofError('')
    setGroupCorrectionOpen(false)
    setGroupCorrectionReason('')
  }
  const submitGroupPaymentProof = async () => {
    if (!groupPaymentDetail || busyId) return
    const { participant } = groupPaymentDetail
    setBusyId(participant.id)
    setGroupProofError('')
    try {
      if (groupProofFile) validateReceiptFile(groupProofFile)
      if (groupProofNote.length > 500) throw new Error('Payment note must not exceed 500 characters.')
      const existing = groupProofs[participant.id]
      let receiptPath = existing?.receipt_path || null
      let receiptName = existing?.receipt_name || null
      let receiptType = existing?.receipt_type || null
      if (groupProofFile) {
        receiptPath = await uploadPaymentReceipt(currentUserId, 'group', participant.id, groupProofFile)
        receiptName = groupProofFile.name
        receiptType = groupProofFile.type
      }
      // This RPC calls the existing mark_sent workflow for the first submission.
      // Resubmissions keep awaiting_confirmation and update proof/status only.
      const { error } = await supabase.rpc('submit_my_group_payment_proof', {
        p_participant_id: participant.id,
        p_receipt_path: receiptPath,
        p_receipt_name: receiptName,
        p_receipt_type: receiptType,
        p_payment_note: groupProofNote.trim() || null,
      })
      if (error) throw error
      await sendGroupExpenseChatUpdate({
        participant, expense: groupPaymentDetail.item, action: 'paid',
        recipientId: groupPaymentDetail.item.created_by, token: groupActionToken(),
      })
      setGroupPaymentDetail(null)
      setGroupProofFile(null)
      await load()
      await onGroupChanged()
    } catch (error) {
      setGroupProofError(error.message || 'Payment submission failed.')
    } finally { setBusyId(null) }
  }
  const requestGroupPaymentCorrection = async () => {
    if (!groupPaymentDetail || busyId) return
    const reason = groupCorrectionReason.trim()
    if (!reason || reason.length > 500) {
      setGroupProofError('Provide a correction reason of 1–500 characters.')
      return
    }
    const { participant } = groupPaymentDetail
    setBusyId(participant.id)
    setGroupProofError('')
    try {
      const { error } = await supabase.rpc('request_group_payment_correction', {
        p_participant_id: participant.id, p_reason: reason,
      })
      if (error) throw error
      await sendGroupExpenseChatUpdate({
        participant, expense: groupPaymentDetail.item, action: 'correction',
        recipientId: participant.user_id, token: groupActionToken(),
        detail: reason ? `Reason: ${reason.slice(0, 300)}` : '',
      })
      setGroupCorrectionOpen(false)
      setGroupCorrectionReason('')
      setGroupPaymentDetail(null)
      await load()
      await onGroupChanged()
    } catch (error) {
      setGroupProofError(error.message || 'Unable to request correction.')
    } finally {
      setBusyId(null)
    }
  }
  const confirmGroupPayment = async () => {
    if (!groupPaymentDetail || busyId) return
    const { participant } = groupPaymentDetail
    setBusyId(participant.id)
    const { error } = await supabase.rpc('confirm_group_payment_proof', {
      p_participant_id: participant.id,
    })
    setBusyId(null)
    if (error) { setGroupProofError(error.message); return }
    await sendGroupExpenseChatUpdate({
      participant, expense: groupPaymentDetail.item, action: 'confirmed',
      recipientId: participant.user_id, token: groupActionToken(),
    })
    setGroupPaymentDetail(null)
    await load()
    await onGroupChanged()
  }
  // Player-only personal view: archive an unpaid request or restore it to Active.
  // Paid requests move to History automatically and cannot be restored.
  const changeMyExpenseHistory = async (participant, shouldArchive) => {
    if (!participant || busyId) return
    setBusyId(participant.id)
    const { error } = await supabase.rpc('set_group_expense_archived', {
      p_participant_id: participant.id,
      p_archived: shouldArchive,
    })
    setBusyId(null)
    if (error) {
      alert(error.message || 'Could not update your expense history.')
      return
    }
    await load()
  }

  const cancelExpense = async item => {
    if (!window.confirm(`Cancel "${item.title}"? This will remove its personal spending shares.`)) return
    setBusyId(item.id)
    const { error } = await supabase.rpc('cancel_group_expense', { p_expense_id: item.id })
    setBusyId(null)
    if (error) { alert(error.message || 'Unable to cancel expense.'); return }
    await load()
    await onGroupChanged()
  }
  const buttons = (participant, owned, active) => {
    // The creator sees one compact tick per participant. Only eligible
    // payments can be confirmed, and a confirmed tick is read-only.
    if (owned && participant.payment_status === 'paid') {
      return <span role="img" aria-label={`${participant.player_name}: payment received`}
        title="Payment received"
        style={{ width: 25, height: 25, display: 'inline-grid', placeItems: 'center',
          border: '1.5px solid #16A34A', borderRadius: 7, background: '#DCFCE7',
          color: '#15803D', fontSize: 16, fontWeight: 700 }}>✓</span>
    }
    if (!active || participant.payment_status === 'paid') return null
    if (owned) {
      if (!participant.user_id || (participant.request_status === 'accepted' && participant.payment_status === 'awaiting_confirmation')) {
        return <button type="button" disabled={busyId === participant.id}
          aria-label={`Confirm payment received from ${participant.player_name}`}
          title="Tick to confirm payment received"
          onClick={() => {
            const expense = items.find(entry => (entry.group_expense_participants || []).some(p => p.id === participant.id))
            if (expense && participant.user_id) openGroupPaymentDetail(participant, expense, true)
            else handlePayment(participant, 'confirm_received')
          }}
          style={{ width: 25, height: 25, display: 'inline-grid', placeItems: 'center',
            border: `1.5px solid ${C.muted}`, borderRadius: 7, background: C.card,
            color: C.text, fontSize: 16, fontWeight: 700, cursor: 'pointer',
            opacity: busyId === participant.id ? 0.55 : 1 }}>
          ✓
        </button>
      }
      return null
    }
    if (participant.user_id !== currentUserId) return null
    if (participant.request_status === 'pending') return <span style={{ display: 'flex', gap: 6 }}>
      <button type="button" className={styles.btnPrimary} disabled={busyId === participant.id}
        style={{ fontSize: 11, padding: '5px 9px' }} onClick={() => handlePayment(participant, 'accept')}>Accept</button>
      <button type="button" className={styles.btnOutline} disabled={busyId === participant.id}
        style={{ fontSize: 11, padding: '5px 9px' }} onClick={() => handlePayment(participant, 'decline')}>Decline</button>
    </span>
    if (participant.request_status === 'accepted' && participant.payment_status === 'unpaid') {
      return <button type="button" className={styles.btnPrimary} disabled={busyId === participant.id}
        onClick={() => {
          const expense = items.find(entry => (entry.group_expense_participants || []).some(p => p.id === participant.id))
          if (expense) openGroupPaymentDetail(participant, expense, false)
        }} style={{ fontSize: 11, padding: '5px 9px' }}>I've Paid</button>
    }
    if (participant.user_id === currentUserId && participant.payment_status === 'awaiting_confirmation') {
      return <button type="button" className={styles.btnOutline}
        style={{ fontSize: 11, padding: '5px 9px' }}
        onClick={() => {
          const expense = items.find(entry => (entry.group_expense_participants || []).some(p => p.id === participant.id))
          if (expense) openGroupPaymentDetail(participant, expense, false)
        }}>{groupProofs[participant.id]?.status === 'correction_requested' ? 'Edit & Resubmit' : 'View / Update Proof'}</button>
    }
    return null
  }
  const displayStatus = participant => {
    if (participant.payment_status === 'paid') return 'Paid'
    if (participant.request_status === 'declined') return 'Declined'
    if (participant.payment_status === 'awaiting_confirmation') {
      if (groupProofs[participant.id]?.status === 'correction_requested') return 'Correction requested'
      return 'Awaiting confirmation'
    }
    if (participant.request_status === 'pending' && participant.user_id) return 'Awaiting acceptance'
    return 'Pending'
  }
  const modal = (heading, onSave, onClose) => <div className={styles.modalOverlay}
    onClick={e => e.target === e.currentTarget && onClose()}>
    <div className={styles.modal} style={{ width: 'min(95vw, 560px)', maxHeight: '88vh', overflowY: 'auto' }}>
      <div className={styles.modalHead}><div className={styles.modalTitle}>{heading}</div>
        <button type="button" className={styles.modalClose} onClick={onClose}>✕</button></div>
      {!groupModal && <>
        <div className={styles.formRow}><label className={styles.formLabel}>Expense title</label>
          <input className={styles.formInput} value={title} maxLength={120} onChange={e => setTitle(e.target.value)} placeholder="e.g. Friday badminton court" /></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          <div className={styles.formRow}><label className={styles.formLabel}>Category</label>
            <select className={styles.formSelect} value={category} onChange={e => setCategory(e.target.value)}>
              <option value="Court">Court rental</option><option value="Shuttlecocks">Shuttlecocks</option><option value="Other">Other</option>
            </select></div>
          <div className={styles.formRow}><label className={styles.formLabel}>Date</label>
            <input className={styles.formInput} type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
        </div>
        <div className={styles.formRow}><label className={styles.formLabel}>Total paid by you (RM)</label>
          <input className={styles.formInput} type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="60.00" /></div>
        <div className={styles.formRow}><label className={styles.formLabel}>Notes (optional)</label>
          <input className={styles.formInput} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Court or session details" /></div>
      </>}
      {groupModal && <div className={styles.formRow}><label className={styles.formLabel}>Saved group name</label>
        <input className={styles.formInput} value={groupName} maxLength={80} onChange={e => setGroupName(e.target.value)} placeholder="e.g. Friday Badminton" /></div>}
      {!groupModal && savedGroups.length > 0 && <div className={styles.formRow}>
        <label className={styles.formLabel}>Use saved players (optional)</label>
        <select className={styles.formSelect} defaultValue="" onChange={e => { if (e.target.value) applySavedGroup(e.target.value) }}>
          <option value="">Select a saved group...</option>
          {savedGroups.map(group => <option key={group.id} value={group.id}>{group.group_name}</option>)}
        </select></div>}
      <div className={styles.formRow}>
        <label className={styles.formLabel}>Search players (registered or public)</label>
        <input className={styles.formInput} value={playerQuery} onChange={e => setPlayerQuery(e.target.value)} spellCheck={false} autoCorrect="off" autoCapitalize="off" placeholder="Search player name (at least 2 letters)" />
        {searching && <div style={groupPanelCss.small}>Searching...</div>}
        {playerSearchError && <div style={{ ...groupPanelCss.small, color: '#DC2626' }}>{playerSearchError}</div>}
        {!searching && !playerSearchError && playerQuery.trim().length >= 2 && searchResults.length === 0 && <div style={groupPanelCss.small}>No matching players found. You can enter a name manually below.</div>}
        {searchResults.filter(result => !players.some(p => result.user_id ? p.user_id === result.user_id : (!p.user_id && p.player_name.toLowerCase() === result.player_name.toLowerCase()))).map(result =>
          <button type="button" key={`${result.player_type}-${result.user_id || result.player_name}`} onClick={() => addPlayer(result)}
            style={{ display: 'block', width: '100%', padding: 9, textAlign: 'left', border: `1px solid ${C.line}`, background: C.card, color: C.text, cursor: 'pointer' }}>
            + {result.player_name} <span style={{ color: C.muted, fontSize: 11 }}>· {result.player_type === 'registered' ? 'Registered · payment request' : 'Public directory · manual payment tracking'}</span>
          </button>)}
      </div>
      <div className={styles.formRow}><label className={styles.formLabel}>Or add player without an account</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className={styles.formInput} value={manualName} maxLength={120}
            onChange={e => setManualName(e.target.value)} placeholder="Player name" />
          <button type="button" className={styles.btnOutline} onClick={() => addPlayer({ player_name: manualName })}>Add</button>
        </div></div>
      <div style={{ padding: 12, background: C.soft, borderRadius: 10, marginBottom: 14 }}>
        <div style={groupPanelCss.row}><strong style={{ fontSize: 12 }}>Players (you + {players.length})</strong>
          {!groupModal && Number(amount) > 0 && <strong style={{ fontSize: 12 }}>Approx. {formatRM(Number(amount) / (players.length + 1))} each</strong>}</div>
        {players.length === 0 && <p style={groupPanelCss.small}>No other players added yet.</p>}
        {players.map((player, i) => <div key={`${player.user_id || player.player_name}-${i}`} style={{ ...groupPanelCss.row, marginTop: 8, fontSize: 12 }}>
          <span>{player.player_name}</span>
          <button type="button" onClick={() => setPlayers(prev => prev.filter((_, j) => j !== i))}
            style={{ border: 'none', background: 'transparent', color: '#DC2626', cursor: 'pointer' }}>Remove</button>
        </div>)}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className={styles.btnOutline} onClick={onClose}>Cancel</button>
        <button type="button" className={styles.btnPrimary} disabled={saving} onClick={onSave}>
          {saving ? 'Saving...' : groupModal ? 'Save Group' : editingExpenseId ? 'Save Changes' : 'Create Expense'}
        </button>
      </div>
    </div>
  </div>

  // Creator: History only when the entire group is completed/cancelled.
  // Tagged player: History as soon as THEIR payment is confirmed, or when
  // they close their own card; other participants' statuses do not matter.
  const isInHistory = item => {
    if (item.created_by === currentUserId) return item.status !== 'active'
    const mine = (item.group_expense_participants || []).find(p => p.user_id === currentUserId)
    return item.status !== 'active' || mine?.payment_status === 'paid' || Boolean(mine?.archived_by_player_at)
  }
  const active = items.filter(item => !isInHistory(item))
  const history = items.filter(isInHistory)
  const listed = section === 'active' ? active : history

  const paymentStatusStyle = status => {
    if (status === 'Paid') return { color: '#15803D', background: '#DCFCE7' }
    if (status === 'Declined') return { color: '#B91C1C', background: '#FEE2E2' }
    if (status === 'Awaiting confirmation' || status === 'Correction requested') return { color: '#B45309', background: '#FEF3C7' }
    if (status === 'Awaiting acceptance') return { color: '#475569', background: '#F1F5F9' }
    return { color: '#64748B', background: '#F1F5F9' }
  }

  return <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    {chatInviteWarning && <div role="alert" style={{ padding: 12, border: '1px solid #FCD34D', background: '#FFFBEB', color: '#92400E', borderRadius: 10, fontSize: 12 }}>{chatInviteWarning}</div>}
    <div className={styles.card} style={{ padding: '17px 20px' }}>
      <div style={groupPanelCss.row}>
        <div>
          <div className={styles.cardTitle} style={{ marginBottom: 4 }}>Group Expenses</div>
          <div style={groupPanelCss.small}>Share costs, reuse players and track reimbursements.</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className={styles.btnOutline}
            onClick={() => { setPlayers([]); setEditingGroupId(null); setGroupName(''); setGroupModal(true) }}>
            Manage Saved Groups
          </button>
          <button type="button" className={styles.btnPrimary}
            onClick={() => { resetForm(); setCreating(true) }}>
            <span aria-hidden="true" style={{ color: 'var(--coach-add-plus, currentColor)', fontSize: 19, fontWeight: 500, lineHeight: 1 }}>+</span>
            Create Group Expense
          </button>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        {['active', 'history'].map(value => <button key={value} type="button"
          className={section === value ? styles.btnPrimary : styles.btnOutline}
          onClick={() => setSection(value)}
          style={{ padding: '7px 14px', borderRadius: 9, fontSize: 12 }}>
          {value === 'active' ? `Active (${active.length})` : `History (${history.length})`}
        </button>)}
      </div>
    </div>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 14, alignItems: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
    {loadingGroups ? <div className={styles.card}>Loading group expenses...</div> : listed.length === 0 ?
      <div className={styles.card} style={{ textAlign: 'center', padding: 28, color: C.muted }}>
        {section === 'active'
          ? 'No active group expenses. Create one to start tracking shared costs.'
          : 'No completed or cancelled group expenses yet.'}
      </div> : listed.map(item => {
        const owned = item.created_by === currentUserId
        const participants = item.group_expense_participants || []
        const paidParticipants = participants.filter(p => p.payment_status === 'paid')
        const received = paidParticipants.reduce((sum, p) => sum + Number(p.amount_owed), 0)
        const due = owned ? Number(item.total_amount) - Number(item.creator_share) :
          participants.reduce((sum, p) => sum + Number(p.amount_owed), 0)
        const myPayment = participants.find(p => p.user_id === currentUserId)
        // The creator sees every participant. For invited users, RLS may expose
        // only their own row, so infer the equal-split count from the creator's
        // share rather than incorrectly showing '2 players'.
        const totalAmount = Number(item.total_amount)
        const creatorShare = Number(item.creator_share)
        const playerCount = owned
          ? participants.length + 1
          : creatorShare > 0
            ? Math.max(2, Math.round(totalAmount / creatorShare))
            : 0
        const outstanding = Math.max(0, due - received)
        const progress = due > 0 ? Math.min(100, Math.max(0, (received / due) * 100)) : 100
        const expanded = expandedId === item.id
        const statusText = item.status === 'cancelled' ? 'Cancelled'
          : item.status === 'completed' || (!owned && myPayment?.payment_status === 'paid') ? 'Completed'
          : !owned && myPayment?.archived_by_player_at ? 'Closed' : 'Active'
        const statusColor = statusText === 'Completed' || statusText === 'Closed'
          ? { background: '#DCFCE7', color: '#15803D' }
          : item.status === 'cancelled'
            ? { background: '#FEE2E2', color: '#B91C1C' }
            : { background: '#EEF2FF', color: '#1D4ED8' }

        return <div key={item.id} className={styles.card} style={{ padding: '16px 20px' }}>
          <button type="button" aria-expanded={expanded}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} payment tracking for ${item.title}`}
            onClick={() => setExpandedId(expanded ? null : item.id)}
            style={{ width: '100%', border: 0, background: 'transparent', padding: 0,
              textAlign: 'left', color: C.text, cursor: 'pointer' }}>
            <div style={groupPanelCss.row}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 3 }}>{item.title}</div>
                <div style={{ ...groupPanelCss.small, lineHeight: 1.4 }}>
                  {item.expense_date} · {item.category} · {owned ? 'You paid upfront' : 'Someone else paid'}
                </div>
              </div>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9, flexShrink: 0 }}>
                <span style={{ ...statusColor, padding: '5px 11px', borderRadius: 20,
                  fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', lineHeight: 1.4 }}>
                  {statusText}
                </span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
                  aria-hidden="true"
                  style={{ color: C.muted, transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 0.2s ease', flexShrink: 0 }}>
                  <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2"
                    strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: owned ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))',
              gap: 12, marginTop: 14 }}>
              <div>
                <div style={{ ...groupPanelCss.small, fontSize: 10, fontWeight: 700, letterSpacing: '.04em' }}>TOTAL</div>
                <strong style={{ fontSize: 16, fontWeight: 700 }}>{formatRM(item.total_amount)}</strong>
              </div>
              <div>
                <div style={{ ...groupPanelCss.small, fontSize: 10, fontWeight: 700, letterSpacing: '.04em' }}>
                  {owned ? 'YOUR SHARE' : 'YOU OWE'}
                </div>
                <strong style={{ fontSize: 16, fontWeight: 700, color: '#1A5FFF' }}>
                  {formatRM(owned ? item.creator_share : myPayment?.amount_owed || 0)}
                </strong>
                {playerCount > 0 && (
                  <div style={{ marginTop: 4, fontSize: 11, fontWeight: 400, color: C.muted, lineHeight: 1.45 }}>
                    {formatRM(totalAmount)} ÷ {playerCount} players
                  </div>
                )}
              </div>
              {owned && <div style={{ textAlign: 'right' }}>
                <div style={{ ...groupPanelCss.small, fontSize: 10, fontWeight: 700, letterSpacing: '.04em' }}>STILL OWED</div>
                <strong style={{ fontSize: 16, fontWeight: 700, color: outstanding === 0 ? '#15803D' : C.text }}>
                  {formatRM(outstanding)}
                </strong>
              </div>}
            </div>
          </button>

          {owned && expanded && canEditExpense(item) && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <button type="button" className={styles.btnOutline}
                style={{ fontSize: 11, padding: '6px 12px', borderRadius: 8 }}
                onClick={() => beginEditExpense(item)}>
                Edit Expense
              </button>
            </div>
          )}
          {owned && <div style={{ marginTop: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8,
              fontSize: 11, color: C.muted, marginBottom: 6 }}>
              <span>{paidParticipants.length} of {participants.length} payments received</span>
              <span>{Math.round(progress)}%</span>
            </div>
            <div role="progressbar" aria-label="Reimbursement progress" aria-valuemin={0}
              aria-valuemax={100} aria-valuenow={Math.round(progress)}
              style={{ height: 5, borderRadius: 999, overflow: 'hidden', background: '#E8EDF5' }}>
              <div style={{ height: '100%', width: `${progress}%`, borderRadius: 999,
                background: '#16A34A', transition: 'width 180ms ease' }} />
            </div>
          </div>}

          {expanded && <div style={{ marginTop: 14, paddingTop: 13, borderTop: `1px solid ${C.line}` }}>
            {item.notes?.trim() && (
              <div style={{ padding: '12px 14px', marginBottom: 14, background: C.soft,
                borderRadius: 10, border: `1px solid ${C.line}` }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 5 }}>
                  Notes
                </div>
                <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.6,
                  whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {item.notes}
                </div>
              </div>
            )}
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 7 }}>Payment Tracking</div>
            {participants.map(p => {
              const status = displayStatus(p)
              const statusStyle = paymentStatusStyle(status)
              return <div key={p.id} style={{ display: 'flex', alignItems: 'center',
                justifyContent: 'space-between', flexWrap: 'wrap', gap: 10,
                padding: '10px 0', borderBottom: `1px solid ${C.line}` }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 5 }}>{p.player_name}</div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ ...statusStyle, fontSize: 10, padding: '3px 8px',
                      borderRadius: 20, fontWeight: 700 }}>{status}</span>
                    {p.payment_confirmed_at && <span style={{ fontSize: 10, color: C.muted }}>
                      {new Date(p.payment_confirmed_at).toLocaleDateString()}
                    </span>}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{formatRM(p.amount_owed)}</strong>
                  {buttons(p, owned, item.status === 'active')}
                  {(p.user_id && (groupProofs[p.id] || p.payment_status === 'paid')) &&
                    <button type="button" className={styles.btnOutline} style={{ fontSize:11, padding:'5px 9px' }}
                      onClick={() => openGroupPaymentDetail(p, item, owned)}>View Details</button>}
                </div>
              </div>
            })}
            {owned && <div style={{ ...groupPanelCss.row, marginTop: 13, fontSize: 12 }}>
              <span>Received: <strong style={{ color: '#15803D' }}>{formatRM(received)}</strong>
                <span style={{ color: C.muted }}> · Outstanding: {formatRM(outstanding)}</span>
              </span>
              {item.status === 'active' && received === 0 && <button type="button"
                className={styles.btnOutline} disabled={busyId === item.id}
                onClick={() => cancelExpense(item)}
                style={{ fontSize: 11, color: '#DC2626' }}>Cancel Expense</button>}
            </div>}
            {!owned && <div style={{ ...groupPanelCss.row, marginTop: 12 }}>
              <span style={groupPanelCss.small}>
                {myPayment?.payment_status === 'paid'
                  ? 'Payment confirmed. This record is saved in your History.'
                  : 'Only your payment request is visible to you. The payer confirms receipt.'}
              </span>
              {myPayment && item.status === 'active' && myPayment.payment_status !== 'paid' && (
                <button type="button" className={styles.btnOutline}
                  disabled={busyId === myPayment.id}
                  onClick={() => changeMyExpenseHistory(myPayment, !myPayment.archived_by_player_at)}
                  style={{ fontSize: 11, borderRadius: 8, padding: '7px 12px' }}>
                  {myPayment.archived_by_player_at ? 'Move to Active' : 'Close for Me'}
                </button>
              )}
            </div>}
            {item.status === 'completed' && <p style={{ ...groupPanelCss.small, marginTop: 10 }}>
              Completed expenses are saved in History and cannot be edited.
            </p>}
          </div>}
        </div>
      })}

      </div>
      <div style={{ minWidth: 0 }}>
    <div className={styles.card} style={{ padding: '16px 20px' }}>
      <div className={styles.cardTitle} style={{ marginBottom: 10 }}>Saved Player Groups</div>
      {savedGroups.length === 0 && <div style={{ ...groupPanelCss.small, padding: '10px 0' }}>No saved groups yet. Create one to reuse players for future expenses.</div>}
      {savedGroups.map(group => <div key={group.id}
        style={{ ...groupPanelCss.row, padding: '10px 0', borderBottom: `1px solid ${C.line}` }}>
        <div>
          <strong style={{ fontSize: 13 }}>{group.group_name}</strong>
          <div style={groupPanelCss.small}>
            {(group.expense_saved_group_members || []).length + 1} players including you
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className={styles.btnOutline} style={{ fontSize: 11 }} onClick={() => {
            setGroupName(group.group_name); setEditingGroupId(group.id)
            setPlayers((group.expense_saved_group_members || []).map(p => ({ user_id: p.user_id, player_name: p.player_name })))
            setGroupModal(true)
          }}>Edit</button>
          <button type="button" className={styles.btnOutline} style={{ fontSize: 11 }}
            onClick={() => deleteSavedGroup(group)}>Delete</button>
        </div>
      </div>)}
    </div>
      </div>
    </div>
    {groupPaymentDetail && (() => {
      const { participant, item, owned } = groupPaymentDetail
      const proof = groupProofs[participant.id]
      const confirmed = participant.payment_status === 'paid'
      const canSubmit = !owned && !confirmed && (participant.payment_status === 'unpaid' || participant.payment_status === 'awaiting_confirmation')
      return <div className={styles.modalOverlay} onClick={e => { if (e.target === e.currentTarget && !busyId) setGroupPaymentDetail(null) }}>
        <div className={styles.modal} style={{ width:'min(95vw, 620px)', maxHeight:'88vh', overflowY:'auto' }}>
          <div className={styles.modalHead}>
            <div className={styles.modalTitle}>Group Payment Details</div>
            <button type="button" className={styles.modalClose} disabled={!!busyId} onClick={() => setGroupPaymentDetail(null)}>✕</button>
          </div>
          <div style={{ display:'grid', gap:9, fontSize:13, color:C.text }}>
            <div><strong>Expense:</strong> {item.title}</div>
            <div><strong>Player:</strong> {participant.player_name}</div>
            <div><strong>Share:</strong> {formatRM(participant.amount_owed)}</div>
            <div><strong>Status:</strong> {displayStatus(participant)}</div>
            {proof?.correction_reason && <div style={{ color:'#B45309', overflowWrap:'anywhere' }}><strong>Correction requested:</strong> {proof.correction_reason}</div>}
            {proof?.payment_note && <div style={{ overflowWrap:'anywhere' }}><strong>Payment note:</strong> {proof.payment_note}</div>}
            {proof?.confirmed_at && <div><strong>Confirmed:</strong> {new Date(proof.confirmed_at).toLocaleString('en-MY')}</div>}
          </div>
          <div style={{ marginTop:15, paddingTop:14, borderTop:`1px solid ${C.line}` }}>
            <div style={{ fontWeight:700, fontSize:13, marginBottom:8 }}>Payment receipt (optional)</div>
            {proof?.receipt_path
              ? <button type="button" className={styles.btnOutline}
                  onClick={async () => { try { await viewPaymentReceipt(proof.receipt_path) } catch (e) { setGroupProofError(e.message) } }}>
                  View {proof.receipt_type === 'application/pdf' ? 'PDF' : 'Image'} Receipt
                </button>
              : <div style={{ fontSize:12, color:C.muted }}>No receipt uploaded yet.</div>}
            {canSubmit && <>
              <div className={styles.formRow} style={{ marginTop:12 }}>
                <label className={styles.formLabel}>Upload / replace proof</label>
                <input className={styles.formInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={e => { setGroupProofFile(e.target.files?.[0] || null); setGroupProofError('') }} />
                <span style={{ fontSize:11, color:C.muted }}>Private JPG, PNG, WebP or PDF · Maximum 5 MB</span>
              </div>
              <div className={styles.formRow}>
                <label className={styles.formLabel}>Payment note (optional)</label>
                <textarea className={styles.formInput} rows={2} maxLength={500}
                  value={groupProofNote} onChange={e => setGroupProofNote(e.target.value)}
                  placeholder="e.g. Bank transfer reference or payment date" />
              </div>
              <button type="button" className={styles.btnPrimary} disabled={!!busyId} onClick={submitGroupPaymentProof}>
                {busyId ? 'Saving...' : proof?.status === 'correction_requested' ? 'Save & Resubmit for Review'
                  : participant.payment_status === 'unpaid' ? 'Submit Payment for Confirmation' : 'Update Payment Proof'}
              </button>
            </>}
            {owned && !confirmed && participant.payment_status === 'awaiting_confirmation' && <>
              {!groupCorrectionOpen ? (
                <div style={{ display:'flex', flexWrap:'wrap', gap:9, marginTop:12 }}>
                  <button type="button" className={styles.btnPrimary} disabled={!!busyId || proof?.status === 'correction_requested'}
                    onClick={confirmGroupPayment}>Confirm Received</button>
                  <button type="button" className={styles.btnOutline} disabled={!!busyId || proof?.status === 'correction_requested'}
                    onClick={() => { setGroupCorrectionReason(''); setGroupProofError(''); setGroupCorrectionOpen(true) }}>
                    Request Correction
                  </button>
                </div>
              ) : (
                <div style={{ marginTop:14, padding:14, border:`1px solid ${C.line}`, borderRadius:12 }}>
                  <label className={styles.formLabel} htmlFor="group-correction-reason" style={{ display:'block', marginBottom:8 }}>
                    What should the player correct? <span style={{ color:'#DC2626' }}>*</span>
                  </label>
                  <textarea id="group-correction-reason" className={styles.formInput} rows={3} maxLength={500}
                    value={groupCorrectionReason} onChange={e => { setGroupCorrectionReason(e.target.value); setGroupProofError('') }}
                    placeholder="e.g. Please upload the bank transfer receipt or correct the payment reference."
                    style={{ width:'100%', boxSizing:'border-box', resize:'vertical' }} />
                  <div style={{ fontSize:11, color:C.muted, textAlign:'right', marginTop:5 }}>
                    {groupCorrectionReason.length}/500 characters
                  </div>
                  <div style={{ display:'flex', justifyContent:'flex-end', flexWrap:'wrap', gap:9, marginTop:12 }}>
                    <button type="button" className={styles.btnOutline} disabled={!!busyId}
                      onClick={() => { setGroupCorrectionOpen(false); setGroupCorrectionReason(''); setGroupProofError('') }}>
                      Cancel
                    </button>
                    <button type="button" className={styles.btnPrimary}
                      disabled={!!busyId || !groupCorrectionReason.trim() || groupCorrectionReason.trim().length > 500}
                      onClick={requestGroupPaymentCorrection}>
                      {busyId ? 'Sending...' : 'Send Correction Request'}
                    </button>
                  </div>
                </div>
              )}
            </>}
            {groupProofError && <div role="alert" style={{ color:'#DC2626', fontSize:12, marginTop:10 }}>{groupProofError}</div>}
          </div>
        </div>
      </div>
    })()}
    {creating && modal(editingExpenseId ? 'Edit Group Expense' : 'Create Group Expense', editingExpenseId ? updateExpense : createExpense, resetForm)}
    {groupModal && modal(editingGroupId ? 'Edit Saved Group' : 'Create Saved Group', saveGroup,
      () => { setGroupModal(false); setEditingGroupId(null); setGroupName(''); setPlayers([]) })}
  </div>
}


// Coaching payments are independent of current spending until the player marks them paid.
// SQL migration: ShuttleTrack_Coaching_Fees_Upcoming_Payments.sql
function CoachingFeesPanel({ userId, onPaymentRecorded, upcomingExpenses = [], onOpenExpense, onMarkExpensePaid, paymentBusyId }) {
  const [coaches, setCoaches] = useState([])
  const [plans, setPlans] = useState([])
  const [payments, setPayments] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editingCoach, setEditingCoach] = useState(null)
  const [feeForm, setFeeForm] = useState({ billing_type: 'monthly', amount: '', monthly_due_day: '1', active: true, reminder_days: '3' })
  const [payingItem, setPayingItem] = useState(null)
  const [paymentMethod, setPaymentMethod] = useState('Cash')
  const [paymentNote, setPaymentNote] = useState('')
  const [paymentReceipt, setPaymentReceipt] = useState(null)
  const [historyDetail, setHistoryDetail] = useState(null)
  const [historyReceipt, setHistoryReceipt] = useState(null)
  const [correctionForm, setCorrectionForm] = useState({ amount: '', payment_method: 'Cash', payment_note: '' })
  const [showHistory, setShowHistory] = useState(false)
  const [saving, setSaving] = useState(false)

  const reload = useCallback(async () => {
    if (!userId) return
    setBusy(true)
    setError('')
    try {
      const relationships = await supabase.from('coach_player_relationships')
        .select('coach_user_id,status').eq('player_user_id', userId).eq('status', 'accepted')
      if (relationships.error) throw relationships.error
      const ids = [...new Set((relationships.data || []).map(r => r.coach_user_id).filter(Boolean))]
      let names = []
      if (ids.length) {
        const lookup = await supabase.from('coach_profiles').select('user_id,display_name').in('user_id', ids)
        if (lookup.error) console.warn('Coach name lookup:', lookup.error)
        else names = lookup.data || []
      }
      const nameMap = new Map(names.map(c => [c.user_id, c.display_name]))
      setCoaches(ids.map(id => ({ id, name: nameMap.get(id) || 'My coach' })))
      if (!ids.length) {
        setPlans([])
        setPayments([])
        return
      }
      const sync = await supabase.rpc('sync_coaching_fee_payments')
      if (sync.error) throw sync.error
      const [plansResult, paymentsResult] = await Promise.all([
        supabase.from('coaching_fee_plans').select('*').eq('player_user_id', userId),
        supabase.from('coaching_fee_payments').select('*').eq('player_user_id', userId)
          .order('due_date', { ascending: true }).limit(200),
      ])
      if (plansResult.error) throw plansResult.error
      if (paymentsResult.error) throw paymentsResult.error
      setPlans(plansResult.data || [])
      setPayments(paymentsResult.data || [])
    } catch (e) {
      console.error('Coaching fees:', e)
      setError(e?.message || 'Unable to load coaching fees. Run the coaching fee SQL migration first.')
    } finally { setBusy(false) }
  }, [userId])
  useEffect(() => { reload() }, [reload])
  useEffect(() => {
    if (!historyDetail) return
    setCorrectionForm({
      amount: String(historyDetail.amount ?? ''),
      payment_method: historyDetail.payment_method || 'Cash',
      payment_note: historyDetail.payment_note || '',
    })
  }, [historyDetail])

  const openSettings = coach => {
    const managedPlan = plans.find(p => p.coach_user_id === coach.id)
    if (managedPlan?.managed_by_coach) { setError('Your coach manages this monthly fee. Please ask the coach to update it.'); return }
    const existing = plans.find(p => p.coach_user_id === coach.id)
    setFeeForm({
      billing_type: existing?.billing_type || 'monthly',
      amount: existing?.amount == null ? '' : String(existing.amount),
      monthly_due_day: String(existing?.monthly_due_day || 1),
      active: existing?.active !== false,
      reminder_days: String(existing?.reminder_days ?? 3),
    })
    setEditingCoach(coach)
    setError('')
  }
  const saveSettings = async () => {
    const amount = Number(feeForm.amount)
    if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) !== amount * 100) {
      setError('Enter a valid coaching fee with up to two decimal places.'); return
    }
    if (feeForm.billing_type === 'monthly' && !(Number(feeForm.monthly_due_day) >= 1 && Number(feeForm.monthly_due_day) <= 31)) {
      setError('Choose a monthly due day between 1 and 31.'); return
    }
    setSaving(true); setError('')
    const { error: saveError } = await supabase.rpc('save_my_coaching_fee_plan', {
      p_coach_user_id: editingCoach.id,
      p_coach_name: editingCoach.name,
      p_billing_type: feeForm.billing_type,
      p_amount: amount,
      p_monthly_due_day: feeForm.billing_type === 'monthly' ? Number(feeForm.monthly_due_day) : null,
      p_active: feeForm.active,
    })
    if (!saveError) {
      const { error: reminderError } = await supabase.rpc('set_my_coaching_fee_reminder_days', {
        p_coach_user_id: editingCoach.id,
        p_reminder_days: Number(feeForm.reminder_days),
      })
      if (reminderError) {
        setSaving(false)
        setError(reminderError.message || 'Coaching fee saved, but the reminder preference could not be saved.')
        return
      }
    }
    setSaving(false)
    if (saveError) { setError(saveError.message); return }
    setEditingCoach(null)
    await reload()
  }
  const markPaid = item => {
    setPayingItem(item)
    setPaymentMethod('Cash')
    setPaymentNote('')
    setPaymentReceipt(null)
    setError('')
  }
  const confirmPaid = async () => {
    if (!payingItem || saving) return
    setSaving(true); setError('')
    const { error: paymentError } = await supabase.rpc('mark_my_coaching_fee_paid_details', {
      p_payment_id: payingItem.id,
      p_payment_method: paymentMethod,
      p_payment_note: paymentNote.trim() || null,
    })
    setSaving(false)
    if (paymentError) { setError(paymentError.message || 'Unable to record the payment.'); return }
    // Payment is recorded first. A receipt is optional; a Storage failure must not undo the paid status.
    if (paymentReceipt) {
      try {
        const path = await uploadPaymentReceipt(userId, 'coaching', payingItem.id, paymentReceipt)
        const { error: attachError } = await supabase.rpc('save_my_coaching_payment_receipt', {
          p_payment_id: payingItem.id, p_receipt_path: path,
          p_receipt_name: paymentReceipt.name, p_receipt_type: paymentReceipt.type,
        })
        if (attachError) {
          await supabase.storage.from(RECEIPT_BUCKET).remove([path])
          throw attachError
        }
      } catch (receiptError) {
        window.alert(`Payment recorded, but the receipt could not be attached: ${receiptError.message}. You can upload it later from Payment History.`)
      }
    }
    setPayingItem(null)
    setPaymentReceipt(null)
    await reload()
    await onPaymentRecorded?.()
  }
  const attachHistoryReceipt = async () => {
    if (!historyDetail?.id || !historyReceipt || saving) return
    setSaving(true); setError('')
    try {
      const path = await uploadPaymentReceipt(userId, 'coaching', historyDetail.id, historyReceipt)
      const { error: updateError } = await supabase.rpc('save_my_coaching_payment_receipt', {
        p_payment_id: historyDetail.id, p_receipt_path: path,
        p_receipt_name: historyReceipt.name, p_receipt_type: historyReceipt.type,
      })
      if (updateError) {
        await supabase.storage.from(RECEIPT_BUCKET).remove([path])
        throw updateError
      }
      setHistoryDetail(prev => ({ ...prev, receipt_path: path, receipt_name: historyReceipt.name, receipt_type: historyReceipt.type }))
      setHistoryReceipt(null)
      await reload()
    } catch (receiptError) { setError(receiptError.message || 'Could not save receipt.') }
    finally { setSaving(false) }
  }
  const submitPaymentCorrection = async () => {
    if (!historyDetail || historyDetail.verification_status !== 'correction_requested' || saving) return
    const amount = Number(correctionForm.amount)
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000 || Math.round(amount * 100) !== amount * 100) {
      setError('Enter a valid payment amount in RM (up to two decimal places).')
      return
    }
    if (!['Cash','DuitNow','Bank Transfer','E-wallet','Other'].includes(correctionForm.payment_method)) {
      setError('Choose a valid payment method.')
      return
    }
    if (correctionForm.payment_note.length > 500) {
      setError('Payment note must not exceed 500 characters.')
      return
    }
    setSaving(true)
    setError('')
    try {
      // Upload proof before submitting, so the coach sees the revised details and file together.
      if (historyReceipt) {
        const path = await uploadPaymentReceipt(userId, 'coaching', historyDetail.id, historyReceipt)
        const { error: receiptError } = await supabase.rpc('save_my_coaching_payment_receipt', {
          p_payment_id: historyDetail.id,
          p_receipt_path: path,
          p_receipt_name: historyReceipt.name,
          p_receipt_type: historyReceipt.type,
        })
        if (receiptError) {
          await supabase.storage.from(RECEIPT_BUCKET).remove([path])
          throw receiptError
        }
      }
      const { error: correctionError } = await supabase.rpc('resubmit_my_coaching_payment_correction', {
        p_payment_id: historyDetail.id,
        p_amount: amount,
        p_payment_method: correctionForm.payment_method,
        p_payment_note: correctionForm.payment_note,
      })
      if (correctionError) throw correctionError
      setHistoryReceipt(null)
      setHistoryDetail(null)
      await reload()
      await onPaymentRecorded?.()
    } catch (e) {
      setError(e?.message || 'Unable to resubmit the corrected payment.')
    } finally { setSaving(false) }
  }
  if (!userId) return null
  const names = new Map([...coaches.map(c => [c.id, c.name]), ...plans.map(p => [p.coach_user_id, p.coach_name])])
  const todayIso = getTodayISO()
  const currentBillingMonth = todayIso.slice(0, 7)
  // Monthly coaching charges are shown only from the first day of their billing month.
  // Older unpaid months stay visible as outstanding; future months are hidden.
  // Per-session fees keep their existing behavior because they belong to scheduled sessions.
  const unpaid = payments
    .filter(p => p.status !== 'paid')
    .filter(p => p.period_key?.startsWith('session:') ||
      (p.period_key && p.period_key <= currentBillingMonth))
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
  const paidHistory = payments.filter(p => p.status === 'paid').sort((a,b) => String(b.paid_at).localeCompare(String(a.paid_at)))
  const upcomingTotal = unpaid.reduce((total,p) => total + Number(p.amount || 0), 0)
    + upcomingExpenses.reduce((total, p) => total + Number(p.amount || 0), 0)
  return <>
    {coaches.length > 0 && <>
    <div className={styles.card} id="coaching-fees">
    <div style={{ display:'flex', justifyContent:'space-between', gap:12, alignItems:'flex-start', flexWrap:'wrap' }}>
      <div>
        <div className={styles.cardTitle} style={{ marginBottom: 4 }}>Coaching Fees</div>
        <div style={{ color:C.muted, fontSize:12 }}>Manage fees and payment records for your coach.</div>
      </div>
    </div>
    {!!error && <div role="alert" style={{ marginTop:12, padding:10, color:'#B91C1C', background:'#FEF2F2', borderRadius:8, fontSize:12 }}>{error}</div>}
    {busy && <div style={{ padding:'12px 0', color:C.muted, fontSize:12 }}>Refreshing coaching payments...</div>}
    <div style={{ display:'flex', gap:9, flexWrap:'wrap', margin:'14px 0' }}>
      {coaches.map(coach => {
        const plan = plans.find(p => p.coach_user_id === coach.id)
        return <div key={coach.id} style={{ border:`1px solid ${C.line}`, borderRadius:12, padding:'10px 12px', flex:'1 1 230px', minWidth:0 }}>
          <div style={{ fontSize:13, fontWeight:700, color:C.text }}>{coach.name}</div>
          <div style={{ color:C.muted, fontSize:12, margin:'5px 0 10px' }}>
            {plan ? `${formatRM(plan.amount)} / ${plan.billing_type === 'monthly' ? 'month' : 'session'} · ${plan.active ? 'Active' : 'Paused'}` : 'No fee set yet'}
          </div>
          <button type="button" className={styles.btnOutline} disabled={plan?.managed_by_coach === true} onClick={() => openSettings(coach)} style={{ fontSize:12 }}>
            {plan?.managed_by_coach ? 'Managed by Coach' : plan ? 'Edit Coaching Fee' : 'Set Coaching Fee'}
          </button>
        </div>
      })}
    </div>
    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', margin:'14px 0 5px', gap:10 }}>
      <strong style={{ fontSize:13, color:C.text }}>Coaching Payment History ({paidHistory.length})</strong>
      <button type="button" className={styles.btnOutline} style={{ fontSize:11, padding:'6px 10px' }}
        onClick={() => setShowHistory(value => !value)}>{showHistory ? 'Hide History' : 'View History'}</button>
    </div>
    {showHistory && (paidHistory.length ? paidHistory.map(item => (
      <div key={item.id} style={{ borderTop:`1px solid ${C.line}`, display:'flex', justifyContent:'space-between', flexWrap:'wrap', gap:10, padding:'10px 0' }}>
        <div style={{ fontSize:12, color:C.text }}>
          <strong>{names.get(item.coach_user_id) || 'Coach'}</strong>
          <div style={{ color:C.muted, marginTop:3 }}>Due {item.due_date} · Paid {item.paid_at ? new Date(item.paid_at).toLocaleDateString('en-MY') : 'Date unknown'}</div>
          {(item.payment_method || item.payment_note) && <div style={{ color:C.muted, marginTop:3, overflowWrap:'anywhere' }}>
            {[item.payment_method, item.payment_note].filter(Boolean).join(' · ')}
          </div>}
        </div>
        <div style={{ textAlign:'right', fontSize:12 }}>
          <strong style={{ color: item.verification_status === 'confirmed' ? '#15803D' : '#B45309' }}>{item.verification_status === 'confirmed' ? 'Confirmed' : item.verification_status === 'correction_requested' ? 'Correction requested' : 'Awaiting coach review'} · {formatRM(item.amount)}</strong>
          <div style={{ marginTop:6 }}><button type="button" className={styles.btnOutline}
            onClick={() => { setHistoryDetail(item); setHistoryReceipt(null); setError('') }}
            style={{ fontSize:11, padding:'6px 10px' }}>View Details{item.receipt_path ? ' / Receipt' : ''}</button></div>
        </div>
      </div>
    )) : <div style={{ color:C.muted, fontSize:12 }}>No completed coaching payments yet.</div>)}
    </div>
    </>}
    {(unpaid.length > 0 || upcomingExpenses.length > 0) && <div className={styles.card} id="upcoming-payments">
      <div style={{ display:'flex', justifyContent:'space-between', gap:12, alignItems:'flex-start', flexWrap:'wrap' }}>
        <div>
          <div className={styles.cardTitle} style={{ marginBottom:4 }}>Upcoming Payments</div>
          <div style={{ color:C.muted, fontSize:12 }}>Track unpaid payments until marked paid.</div>
        </div>
        <div style={{ textAlign:'right' }}>
          <div style={{ color:C.muted, fontSize:11, fontWeight:700 }}>OUTSTANDING</div>
          <strong style={{ fontSize:20, color:C.text }}>{formatRM(upcomingTotal)}</strong>
          <div style={{ fontSize:10, color:C.muted }}>Not included in spending</div>
        </div>
      </div>
    <div style={{ fontSize:13, fontWeight:800, marginBottom:8, color:C.text }}>Payments ({unpaid.length + upcomingExpenses.length})</div>
    {upcomingExpenses.slice(0, 15).map(item => (
      <div key={`future-expense-${item.id}`}
        role="button" tabIndex={0} aria-label={`Edit ${item.desc}`}
        onClick={() => onOpenExpense?.(item)}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onOpenExpense?.(item)
          }
        }}
        style={{ display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:10, borderTop:`1px solid ${C.line}`, padding:'12px 0', cursor:'pointer', borderRadius:8 }}>
        <div style={{ minWidth:130, flex:'1 1 170px' }}>
          <div style={{ fontWeight:700, color:C.text, fontSize:13 }}>{item.desc}</div>
          <div style={{ color:C.muted, fontSize:11, marginTop:3 }}>Due {item.dueDate || item.isoDate} · {item.category}</div>
        </div>
        <span style={{ color:item.isoDate < todayIso ? '#B45309' : '#2563EB', background:item.isoDate < todayIso ? '#FEF3C7' : '#EFF6FF', borderRadius:999, fontSize:11, fontWeight:700, padding:'4px 9px' }}>
          {item.isoDate < todayIso ? 'Overdue' : item.isoDate === todayIso ? 'Due today' : 'Upcoming'}
        </span>
        <strong style={{ color:C.text, fontSize:13 }}>{formatRM(item.amount)}</strong>
        {item.source === 'personal' && <button type="button" className={styles.btnPrimary} disabled={paymentBusyId === item.id} onClick={event => { event.stopPropagation(); onMarkExpensePaid?.(item) }} style={{ fontSize:12 }}>
          {paymentBusyId === item.id ? 'Saving...' : 'Mark as Paid'}
        </button>}
      </div>
    ))}
    {upcomingExpenses.length > 15 && <div style={{ color:C.muted, fontSize:11 }}>Showing the earliest 15 scheduled expenses.</div>}
    {unpaid.slice(0, 15).map(item => {
      const overdue = item.due_date < todayIso
      return <div key={item.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:10, borderTop:`1px solid ${C.line}`, padding:'12px 0' }}>
        <div style={{ minWidth:130, flex:'1 1 170px' }}>
          <div style={{ fontWeight:700, color:C.text, fontSize:13 }}>{names.get(item.coach_user_id) || 'Coaching fee'}</div>
          <div style={{ color:C.muted, fontSize:11, marginTop:3 }}>Due {item.due_date} · {item.period_key.startsWith('session:') ? 'Session' : 'Monthly'}</div>
        </div>
        <span style={{ color:overdue ? '#B45309' : '#2563EB', background:overdue ? '#FEF3C7' : '#EFF6FF', borderRadius:999, fontSize:11, fontWeight:700, padding:'4px 9px' }}>
          {overdue ? 'Overdue' : item.due_date === todayIso ? 'Due today' : 'Upcoming'}
        </span>
        <strong style={{ color:C.text, fontSize:13 }}>{formatRM(item.amount)}</strong>
        <button type="button" className={styles.btnPrimary} disabled={saving} onClick={() => markPaid(item)} style={{ fontSize:12 }}>Mark as Paid</button>
      </div>
    })}
    {unpaid.length > 15 && <div style={{ color:C.muted, fontSize:11 }}>Showing the earliest 15 payments.</div>}
      <div style={{ color:C.muted, fontSize:11, lineHeight:1.5, marginTop:10 }}>
        Unpaid payments stay here until paid. Paid amounts appear in Expense Log.
      </div>
    </div>}
    {editingCoach && <div className={styles.modalOverlay} onClick={e => { if (e.target === e.currentTarget && !saving) setEditingCoach(null) }}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Set coaching fee" style={{ width:'min(94vw,460px)' }}>
        <div className={styles.modalHead}>
          <div className={styles.modalTitle}>Coaching Fee — {editingCoach.name}</div>
          <button type="button" className={styles.modalClose} onClick={() => setEditingCoach(null)} aria-label="Close">✕</button>
        </div>
        <div className={styles.formRow}><label className={styles.formLabel}>Billing frequency</label>
          <select className={styles.formSelect} value={feeForm.billing_type} onChange={e => setFeeForm(f => ({...f,billing_type:e.target.value}))}>
            <option value="monthly">Every month</option><option value="session">Every coaching session</option>
          </select>
        </div>
        <div className={styles.formRow}><label className={styles.formLabel}>Amount (RM)</label>
          <input className={styles.formInput} type="number" min="0.01" step="0.01" value={feeForm.amount} onChange={e => setFeeForm(f => ({...f,amount:e.target.value}))} />
        </div>
        {feeForm.billing_type === 'monthly' && <div className={styles.formRow}><label className={styles.formLabel}>Payment day of month</label>
          <input className={styles.formInput} type="number" min="1" max="31" value={feeForm.monthly_due_day} onChange={e => setFeeForm(f => ({...f,monthly_due_day:e.target.value}))} />
          <div style={{ fontSize:11, color:C.muted, marginTop:4 }}>For short months, the due date is the last day of that month.</div>
        </div>}
        <div className={styles.formRow}>
          <label className={styles.formLabel}>Payment reminder</label>
          <select className={styles.formSelect} value={feeForm.reminder_days} onChange={e => setFeeForm(f => ({...f, reminder_days:e.target.value}))}>
            <option value="0">On due date only</option>
            <option value="1">1 day before</option>
            <option value="3">3 days before</option>
            <option value="7">7 days before</option>
          </select>
          <div style={{ fontSize:11, color:C.muted, marginTop:4 }}>Reminders stop for charges marked paid; monthly charges do not notify before the billing month begins.</div>
        </div>
        <label style={{ display:'flex', alignItems:'center', gap:9, fontSize:12, color:C.text, margin:'12px 0' }}>
          <input type="checkbox" checked={feeForm.active} onChange={e => setFeeForm(f => ({...f, active:e.target.checked}))} /> Active plan (turn off to pause new charges and reminders)
        </label>
        {error && <p style={{ color:'#B91C1C', fontSize:12 }}>{error}</p>}
        <div style={{ display:'flex', justifyContent:'flex-end', gap:8 }}>
          <button type="button" className={styles.btnOutline} onClick={() => setEditingCoach(null)}>Cancel</button>
          <button type="button" className={styles.btnPrimary} disabled={saving} onClick={saveSettings}>{saving ? 'Saving...' : 'Save Coaching Fee'}</button>
        </div>
      </div>
    </div>}
    {payingItem && <div className={styles.modalOverlay} onClick={e => { if (e.target === e.currentTarget && !saving) setPayingItem(null) }}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Record coaching payment" style={{ width:'min(94vw,460px)' }}>
        <div className={styles.modalHead}>
          <div className={styles.modalTitle}>Record Coaching Payment</div>
          <button type="button" className={styles.modalClose} disabled={saving} onClick={() => setPayingItem(null)} aria-label="Close">✕</button>
        </div>
        <p style={{ color:C.muted, fontSize:12, margin:'0 0 12px' }}>
          {formatRM(payingItem.amount)} · Due {payingItem.due_date}. This records your payment and submits it for coach review; it does not transfer money.
        </p>
        <div className={styles.formRow}><label className={styles.formLabel}>Payment method</label>
          <select className={styles.formSelect} value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
            <option>Cash</option><option>DuitNow</option><option>Bank Transfer</option><option>E-wallet</option><option>Other</option>
          </select>
        </div>
        <div className={styles.formRow}><label className={styles.formLabel}>Payment note (optional)</label>
          <textarea className={styles.formInput} rows={3} maxLength={500} placeholder="Reference number or notes" value={paymentNote} onChange={e => setPaymentNote(e.target.value)} />
        </div>
        <div className={styles.formRow}>
          <label className={styles.formLabel}>Payment proof / receipt (optional)</label>
          <input className={styles.formInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={e => setPaymentReceipt(e.target.files?.[0] || null)} />
          <div style={{ color:C.muted, fontSize:11, marginTop:4 }}>JPG, PNG, WebP or PDF · Up to 5 MB · Private to your account</div>
        </div>
        {error && <div role="alert" style={{ color:'#B91C1C', fontSize:12, marginBottom:10 }}>{error}</div>}
        <div style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
          <button type="button" className={styles.btnOutline} disabled={saving} onClick={() => setPayingItem(null)}>Cancel</button>
          <button type="button" className={styles.btnPrimary} disabled={saving} onClick={confirmPaid}>{saving ? 'Saving...' : 'Confirm Paid'}</button>
        </div>
      </div>
    </div>}
    {historyDetail && <div className={styles.modalOverlay} onClick={e => { if (e.target === e.currentTarget && !saving) setHistoryDetail(null) }}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Coaching payment details" style={{ width:'min(94vw,620px)', maxWidth:'620px', maxHeight:'90vh', overflowY:'auto' }}>
        <div className={styles.modalHead}>
          <div className={styles.modalTitle}>Coaching Payment Details</div>
          <button type="button" className={styles.modalClose} disabled={saving} onClick={() => setHistoryDetail(null)}>✕</button>
        </div>
        <div style={{ fontSize:13, lineHeight:1.9, color:C.text }}>
          <div><strong>Coach:</strong> {names.get(historyDetail.coach_user_id) || 'Coach'}</div>
          <div><strong>Amount:</strong> {formatRM(historyDetail.amount)}</div>
          <div><strong>Due:</strong> {historyDetail.due_date}</div>
          <div><strong>Paid:</strong> {historyDetail.paid_at ? new Date(historyDetail.paid_at).toLocaleString('en-MY') : 'Unknown'}</div>
          <div><strong>Method:</strong> {historyDetail.payment_method || 'Not specified'}</div>
          <div><strong>Coach verification:</strong> {historyDetail.verification_status === 'confirmed' ? 'Confirmed by coach' : historyDetail.verification_status === 'correction_requested' ? 'Correction requested' : 'Awaiting coach confirmation'}</div>
          {historyDetail.verification_note && <div><strong>Coach note:</strong> {historyDetail.verification_note}</div>}
          {historyDetail.verified_at && <div><strong>Confirmed at:</strong> {new Date(historyDetail.verified_at).toLocaleString('en-MY')}</div>}
          {historyDetail.payment_note && <div style={{ overflowWrap:'anywhere' }}><strong>Note:</strong> {historyDetail.payment_note}</div>}
        </div>
        {historyDetail.verification_status === 'correction_requested' && <div style={{ marginTop:14, paddingTop:14, borderTop:`1px solid ${C.line}` }}>
          <div style={{ fontWeight:700, fontSize:13, marginBottom:8 }}>Edit payment before resubmitting</div>
          <div style={{ fontSize:12, color:C.muted, marginBottom:10 }}>Update the details requested by your coach. Changes are sent for a new review.</div>
          <div className={styles.formRow}>
            <label className={styles.formLabel}>Corrected amount (RM)</label>
            <input className={styles.formInput} type="number" min="0.01" max="1000000" step="0.01"
              value={correctionForm.amount} disabled={saving}
              onChange={e => setCorrectionForm(prev => ({ ...prev, amount: e.target.value }))} />
          </div>
          <div className={styles.formRow}>
            <label className={styles.formLabel}>Payment method</label>
            <select className={styles.formSelect} value={correctionForm.payment_method} disabled={saving}
              onChange={e => setCorrectionForm(prev => ({ ...prev, payment_method: e.target.value }))}>
              <option>Cash</option><option>DuitNow</option><option>Bank Transfer</option><option>E-wallet</option><option>Other</option>
            </select>
          </div>
          <div className={styles.formRow}>
            <label className={styles.formLabel}>Payment note (optional)</label>
            <textarea className={styles.formInput} rows={2} maxLength={500} value={correctionForm.payment_note}
              disabled={saving} onChange={e => setCorrectionForm(prev => ({ ...prev, payment_note: e.target.value }))} />
          </div>
        </div>}
        <div style={{ marginTop:14, borderTop:`1px solid ${C.line}`, paddingTop:14 }}>
          <div style={{ fontWeight:700, marginBottom:8, fontSize:13 }}>Payment proof / receipt</div>
          {historyDetail.receipt_path ? <button type="button" className={styles.btnOutline}
            onClick={async () => { try { await viewPaymentReceipt(historyDetail.receipt_path) } catch (e) { setError(e.message) } }}>
            View {historyDetail.receipt_type === 'application/pdf' ? 'PDF' : 'Image'} Receipt
          </button> : <div style={{ color:C.muted, fontSize:12, marginBottom:10 }}>No receipt uploaded yet.</div>}
          {historyDetail.verification_status !== 'confirmed' && <div className={styles.formRow} style={{ marginTop:12 }}>
            <label className={styles.formLabel}>{historyDetail.receipt_path ? 'Replace receipt' : 'Add receipt'}</label>
            <input className={styles.formInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={e => setHistoryReceipt(e.target.files?.[0] || null)} />
          </div>}
          {historyReceipt && historyDetail.verification_status === 'pending' && <button type="button" className={styles.btnPrimary} disabled={saving} onClick={attachHistoryReceipt}>
            {saving ? 'Uploading...' : 'Save Receipt'}
          </button>}
          {historyDetail.verification_status === 'correction_requested' &&
            <button type="button" className={styles.btnPrimary} disabled={saving} style={{ marginTop:10 }} onClick={submitPaymentCorrection}>
              {saving ? 'Resubmitting...' : 'Save Changes & Resubmit for Coach Review'}
            </button>}
          <div style={{ marginTop:8, fontSize:11, color:C.muted }}>Private · Images or PDF · Maximum 5 MB</div>
        </div>
        {error && <p role="alert" style={{ fontSize:12, color:'#B91C1C' }}>{error}</p>}
      </div>
    </div>}
  </>
}

// Only group-expense events are shown alongside local budget alerts on the Expenses page.
// Stable reference prevents notification subscriptions from repeatedly reloading.
const GROUP_EXPENSE_NOTIFICATION_TYPES = [
  'group_expense_request',
  'group_expense_accepted',
  'group_expense_declined',
  'group_expense_sent',
  'group_expense_confirmed',
  'coaching_fee_upcoming',
  'coaching_fee_due',
  'coaching_fee_overdue',
]

export default function Expenses() {
  const [expenses, setExpenses] = useState([])
  const [currentDateISO, setCurrentDateISO] = useState(getTodayISO)
  useEffect(() => {
    const checkDate = () => setCurrentDateISO(getTodayISO())
    const timer = window.setInterval(checkDate, 60000)
    window.addEventListener('focus', checkDate)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', checkDate)
    }
  }, [])
  const [expenseTab, setExpenseTab] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('tab') === 'group' ? 'group' : 'personal'
  })
  const [currentUserId, setCurrentUserId] = useState(null)
  const [savedExpenseCategories, setSavedExpenseCategories] = useState([])
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey)
  const [loading, setLoading] = useState(true)
  const showLoader = useLoadingDelay(loading, 350)
  const [showAddExpense, setShowAddExpense] = useState(false)
  const [editingExpense, setEditingExpense] = useState(null)
  const [expenseForm, setExpenseForm] = useState(createEmptyExpenseForm)
  const [expenseReceipt, setExpenseReceipt] = useState(null)
  const [payingExpenseId, setPayingExpenseId] = useState(null)
  const [monthlyBudget, setMonthlyBudget] = useState(0)
  const [hasMonthlyBudget, setHasMonthlyBudget] = useState(false)
  const [showBudgetModal, setShowBudgetModal] = useState(false)
  const [showBudgetAlert, setShowBudgetAlert] = useState(false)
  const [showCalculator, setShowCalculator] = useState(false)
  const [showAllExpenses, setShowAllExpenses] = useState(false)
  // Expense-page notification bell.
  // These notifications are calculated from the selected month's budget,
  // so this page only shows expense-related alerts.
  const [readExpenseNotificationKeys, setReadExpenseNotificationKeys] = useState([])
  const [clearedExpenseNotificationKeys, setClearedExpenseNotificationKeys] = useState([])

  const loadSavedExpenseCategories = useCallback(async () => {
    if (!currentUserId) {
      setSavedExpenseCategories([])
      return
    }
    const { data, error } = await supabase.from('expense_custom_categories')
      .select('id,name').eq('user_id', currentUserId).order('name', { ascending: true })
    if (error) {
      console.warn('Custom categories load failed. Run the categories SQL migration:', error)
      return
    }
    setSavedExpenseCategories(data || [])
  }, [currentUserId])
  useEffect(() => { loadSavedExpenseCategories() }, [loadSavedExpenseCategories])

  const saveExpenseCategory = async rawName => {
    const name = String(rawName || '').trim().replace(/\s+/g, ' ')
    if (!name || name.length > 60) throw new Error('Enter a category name up to 60 characters.')
    if (PERSONAL_EXPENSE_CATEGORIES.some(value => value.toLowerCase() === name.toLowerCase())) {
      throw new Error('This category already exists in the standard list.')
    }
    const { data: authData } = await supabase.auth.getUser()
    const uid = authData?.user?.id
    if (!uid) throw new Error('Please sign in to save a category.')
    const existing = savedExpenseCategories.find(item => item.name.toLowerCase() === name.toLowerCase())
    if (existing) return existing.name
    const { error } = await supabase.from('expense_custom_categories').insert({ user_id: uid, name })
    if (error) throw error
    const { data, error: reloadError } = await supabase.from('expense_custom_categories')
      .select('id,name').eq('user_id', uid).order('name', { ascending: true })
    if (!reloadError) setSavedExpenseCategories(data || [])
    return name
  }
  const removeExpenseCategory = async item => {
    const { data: authData } = await supabase.auth.getUser()
    const uid = authData?.user?.id
    if (!uid) throw new Error('Please sign in to remove a category.')
    const { error } = await supabase.from('expense_custom_categories')
      .delete().eq('id', item.id).eq('user_id', uid)
    if (error) throw error
    setSavedExpenseCategories(previous => previous.filter(category => category.id !== item.id))
  }

  const fetchExpenses = useCallback(async () => {
    setLoading(true)
    const { data: userData } = await supabase.auth.getUser()
    const user = userData?.user
    if (!user) {
      setLoading(false)
      return
    }
    setCurrentUserId(user.id)
    // Materialize any outstanding recurring monthly charges before reading expenses.
    // SQL uses a unique index and UPSERT prevention, so refreshes cannot duplicate rows.
    const { error: recurringError } = await supabase.rpc('generate_my_recurring_expenses')
    if (recurringError) console.warn('Recurring expenses could not be generated:', recurringError.message)
    // Personal spending includes each accepted group share ONCE. Group shares
    // are read-only projections; they are NOT inserted into public.expenses.
    const [normalResult, groupResult] = await Promise.all([
      supabase.from('expenses').select('*').eq('user_id', user.id).order('date', { ascending: false }),
      supabase.from('group_expenses').select('id,created_by,expense_date,category,title,creator_share,status,group_expense_participants(id,user_id,amount_owed,request_status)')
    ])
    if (normalResult.error) console.error('Personal expense fetch:', normalResult.error)
    if (groupResult.error) console.error('Group share fetch:', groupResult.error)
    const formatted = (normalResult.data || []).map(item => {
      const paymentStatus = item.payment_status === 'unpaid' ? 'unpaid' : 'paid'
      // The expense date is the planned due date; paid_at records when it was paid.
      // Legacy paid rows may not have paid_at, so preserve their historical date.
      const spentDate = paymentStatus === 'paid' && item.paid_at
        ? getLocalDateISO(item.paid_at) : item.date
      const { dateStr, monthKey } = isoToDisplay(spentDate)
      const descriptionText = String(item.description || '')
      const coachServiceType = descriptionText.startsWith('Coach service · ') ? descriptionText.split(' · ')[1] : null
      const actualCategory = descriptionText.startsWith('Coaching fee · ') ? 'Coaching Fees' : (coachServiceType && categoryInfo[coachServiceType] ? coachServiceType : item.category)
      const cat = categoryInfo[actualCategory] || categoryInfo.Other
      return {
        id: item.id, isoDate: paymentStatus === 'paid' ? spentDate : item.date,
        dueDate: item.date, paid_at: item.paid_at, payment_status: paymentStatus,
        month: monthKey, date: dateStr,
        category: actualCategory, desc: item.description || 'No description',
        amount: Number(item.amount), color: cat.badge, source: 'personal',
        receipt_path: item.receipt_path || null,
      }
    })
    for (const group of (groupResult.data || [])) {
      if (group.status === 'cancelled') continue
      const own = group.created_by === user.id
      const share = own ? Number(group.creator_share) :
        (group.group_expense_participants || [])
          .filter(p => p.user_id === user.id && p.request_status === 'accepted')
          .reduce((sum, p) => sum + Number(p.amount_owed), 0)
      if (share <= 0) continue
      const { dateStr, monthKey } = isoToDisplay(group.expense_date)
      const cat = categoryInfo[group.category] || categoryInfo.Other
      formatted.push({
        id: `group-${group.id}`, isoDate: group.expense_date,
        month: monthKey, date: dateStr, category: group.category,
        desc: `${group.title} · Group share`, amount: share,
        color: cat.badge, source: 'group',
      })
    }
    setExpenses(formatted)
    setLoading(false)
  }, [])

  const fetchBudget = useCallback(async () => {
    const { data: userData } = await supabase.auth.getUser()
    const user = userData?.user
    if (!user) {
      setMonthlyBudget(0)
      setHasMonthlyBudget(false)
      return
    }
    const { data, error } = await supabase
      .from('expense_budgets')
      .select('budget')
      .eq('user_id', user.id)
      .eq('month', selectedMonth)
      .maybeSingle()
    if (error) {
      console.log(error)
      return
    }
    const budgetExists =
      data?.budget !== undefined &&
      data?.budget !== null &&
      Number(data.budget) > 0
    setHasMonthlyBudget(budgetExists)
    setMonthlyBudget(budgetExists ? Number(data.budget) : 0)
  }, [selectedMonth])

  useEffect(() => {
    fetchExpenses()
  }, [fetchExpenses])

  useEffect(() => {
    fetchBudget()
  }, [fetchBudget])

  const saveBudget = async () => {
    const nextBudget = Number(monthlyBudget)
    if (!Number.isFinite(nextBudget) || nextBudget <= 0) {
      alert('Please enter a monthly budget greater than RM 0.')
      return
    }
    const { data: userData } = await supabase.auth.getUser()
    const user = userData?.user
    if (!user) return
    const { error } = await supabase.from('expense_budgets').upsert(
      {
        user_id: user.id,
        month: selectedMonth,
        budget: nextBudget,
      },
      {
        onConflict: 'user_id,month',
      }
    )
    if (error) {
      console.log(error)
      alert('Failed to save budget.')
      return
    }
    setHasMonthlyBudget(true)
    setMonthlyBudget(nextBudget)
    setShowBudgetModal(false)
  }

  const handleExpenseChange = (key, value) => {
    setExpenseForm(f => ({ ...f, [key]: value }))
  }

  const availableMonths = sortMonths(
    Array.from(new Set([...baseMonthOptions, ...expenses.map(e => e.month), selectedMonth]))
  )

  const selectedMonthParts = parseMonth(selectedMonth)

  const selectedMonthName = MONTH_NAMES_LONG[selectedMonthParts.monthIdx]

  const selectedYear = selectedMonthParts.year

  const availableYears = Array.from(
    new Set([
      currentYear,
      ...expenses.map(expense => parseMonth(expense.month).year),
      selectedYear,
    ])
  ).sort((a, b) => b - a)

  const handleMonthSelect = monthName => {
    setSelectedMonth(`${monthName} ${selectedYear}`)
  }

  const handleYearSelect = year => {
    setSelectedMonth(`${selectedMonthName} ${Number(year)}`)
  }

  // Payment status, not the calendar date, determines whether a personal
  // expense belongs in the log. Group shares follow their existing flow.
  const recordedExpenses = expenses.filter(e =>
    e.source === 'personal' ? e.payment_status === 'paid'
      : e.isoDate <= currentDateISO
  )
  const upcomingExpenseItems = expenses
    .filter(e => e.source === 'personal' ? e.payment_status === 'unpaid'
      : e.isoDate > currentDateISO)
    .sort((a, b) => a.isoDate.localeCompare(b.isoDate))

  // Show possible duplicates, but never silently remove spending records.
  // Auto-generated coaching entries have a stable 'Coaching fee · ' prefix;
  // a separately entered personal Coaching Fees expense may represent the same transfer.
  const possibleDuplicateCoaching = recordedExpenses.filter(e =>
    e.source === 'personal' && e.desc.startsWith('Coaching fee · ')).flatMap(auto =>
    recordedExpenses.filter(other => other.source === 'personal' && other.id !== auto.id &&
      !other.desc.startsWith('Coaching fee · ') &&
      /coach/i.test(other.category + ' ' + other.desc) &&
      Math.abs(other.amount - auto.amount) < 0.005 &&
      other.isoDate === auto.isoDate).map(other => ({ auto, other })))

  const filteredExpenses = recordedExpenses
    .filter(e => e.month === selectedMonth)
    .sort((a, b) => b.isoDate.localeCompare(a.isoDate))
  const dashboardExpenses = filteredExpenses.slice(0, 5)

  const selectedMonthTotal = filteredExpenses.reduce((s, e) => s + Number(e.amount), 0)
  const monthly = availableMonths.map(month => ({
    month,
    amt: recordedExpenses.filter(e => e.month === month).reduce((s, e) => s + Number(e.amount), 0),
    current: month === selectedMonth,
  }))

  // Compare against the immediately preceding calendar month, including across years.
  // Months without records must not be treated as proof that spending improved.
  const previousMonthDate = new Date(selectedYear, selectedMonthParts.monthIdx - 1, 1)
  const previousMonthName = `${MONTH_NAMES_LONG[previousMonthDate.getMonth()]} ${previousMonthDate.getFullYear()}`
  const previousMonthExpenses = recordedExpenses.filter(expense => expense.month === previousMonthName)
  const previousMonthTotal = previousMonthExpenses.reduce((sum, expense) => sum + Number(expense.amount), 0)
  const hasPreviousMonthData = previousMonthExpenses.length > 0
  const hasSelectedMonthData = filteredExpenses.length > 0
  const savedAmount = previousMonthTotal - selectedMonthTotal
  const savedPercent = previousMonthTotal > 0
    ? Math.abs((savedAmount / previousMonthTotal) * 100).toFixed(1)
    : 0
  const thisYearTotal = monthly
    .filter(m => {
      const parsed = parseMonth(m.month)
      return parsed.year === currentYear && parsed.monthIdx <= currentMonthIndex
    })
    .reduce((s, m) => s + m.amt, 0)
  const monthsPassed = currentMonthIndex + 1
  const avgMonth = monthsPassed > 0 ? thisYearTotal / monthsPassed : 0

  const budgetUsedPercent =
    hasMonthlyBudget && monthlyBudget > 0
      ? Math.round((selectedMonthTotal / monthlyBudget) * 100)
      : null
  const remainingBudget =
    hasMonthlyBudget ? monthlyBudget - selectedMonthTotal : null

  let budgetStatus = 'Not Set'
  if (hasMonthlyBudget && selectedMonthTotal > monthlyBudget) budgetStatus = 'Exceeded'
  else if (hasMonthlyBudget && selectedMonthTotal >= monthlyBudget) budgetStatus = 'Reached'
  else if (hasMonthlyBudget && budgetUsedPercent >= 80) budgetStatus = 'Near Limit'
  else if (hasMonthlyBudget) budgetStatus = 'Safe'

  const expenseNotifications = []
  if (hasMonthlyBudget && budgetStatus === 'Exceeded') {
    expenseNotifications.push({
      key: `budget-exceeded-${selectedMonth}`,
      title: 'Monthly budget exceeded',
      message: `You have spent ${formatRM(selectedMonthTotal)}, which is ${formatRM(
        Math.abs(remainingBudget)
      )} over your ${formatRM(monthlyBudget)} budget for ${selectedMonth}.`,
      type: 'danger',
    })
  } else if (hasMonthlyBudget && ['Near Limit', 'Reached'].includes(budgetStatus)) {
    expenseNotifications.push({
      key: `budget-near-limit-${selectedMonth}`,
      title: budgetStatus === 'Reached' ? 'Monthly budget reached' : 'Monthly budget almost reached',
      message: `You have used ${budgetUsedPercent}% of your budget for ${selectedMonth}. ${formatRM(
        Math.max(remainingBudget, 0)
      )} remains.`,
      type: 'warning',
    })
  }

  const visibleExpenseNotifications = expenseNotifications
    .filter(
      notification =>
        !clearedExpenseNotificationKeys.includes(notification.key)
    )
    .map(notification => ({
      ...notification,
      id: notification.key,
      created_at: new Date().toISOString(),
      is_read: readExpenseNotificationKeys.includes(
        notification.key
      ),
      action_url: '/expenses',
    }))
  const markAllExpenseNotificationsRead = () => {
    setReadExpenseNotificationKeys(previous =>
      Array.from(
        new Set([
          ...previous,
          ...visibleExpenseNotifications.map(
            notification => notification.key
          ),
        ])
      )
    )
  }
  const clearExpenseNotifications = id => {
    const keys = id
      ? [id]
      : visibleExpenseNotifications.map(
          notification => notification.key
        )
    setClearedExpenseNotificationKeys(previous =>
      Array.from(new Set([...previous, ...keys]))
    )
  }

  const openExpenseNotification = notification => {
    setReadExpenseNotificationKeys(previous =>
      previous.includes(notification.key)
        ? previous
        : [...previous, notification.key]
    )
  }

  const byCategory = [...new Set(filteredExpenses.map(e => e.category).filter(Boolean))]
    .map(category => {
      const val = filteredExpenses
        .filter(e => e.category === category)
        .reduce((sum, e) => sum + Number(e.amount), 0)
      return {
        category,
        label: categoryInfo[category]?.label || category,
        val,
        pct: selectedMonthTotal > 0 ? Math.round((val / selectedMonthTotal) * 100) : 0,
        color: categoryInfo[category]?.color || '#64748B',
      }
    })
    .filter(e => e.val > 0)

  const highestCategory =
    byCategory.length > 0
      ? byCategory.reduce((max, e) => (e.val > max.val ? e : max), byCategory[0])
      : null

  // Classic Suggestions panel: straightforward budget and category guidance.
  // All figures come from this month's actual personal + group share records.
  const classicSuggestions = []
  if (!hasSelectedMonthData) {
    classicSuggestions.push({
      type: 'info',
      title: 'Start tracking your spending',
      text: 'Record your badminton expenses to receive spending suggestions.',
    })
  } else {
    if (hasMonthlyBudget) {
      if (budgetStatus === 'Exceeded') {
        classicSuggestions.push({
          type: 'warning',
          title: 'Monthly budget exceeded',
          text: `You are ${formatRM(Math.abs(remainingBudget))} over your ${formatRM(monthlyBudget)} budget. Review upcoming expenses before spending more.`,
        })
      } else if (budgetStatus === 'Reached' || budgetStatus === 'Near Limit') {
        classicSuggestions.push({
          type: 'warning',
          title: 'Keep an eye on your budget',
          text: `You have ${formatRM(Math.max(0, remainingBudget))} remaining from your ${formatRM(monthlyBudget)} monthly budget.`,
        })
      } else {
        classicSuggestions.push({
          type: 'success',
          title: 'Spending under control',
          text: 'Your current spending is still within the monthly budget. Continue monitoring expenses regularly.',
        })
      }
    } else {
      classicSuggestions.push({
        type: 'info',
        title: 'Set a monthly budget',
        text: 'Set a spending target to monitor court, shuttlecock and other badminton costs.',
      })
    }
    if (highestCategory) {
      classicSuggestions.push({
        type: 'warning',
        title: `${highestCategory.label} is the highest cost`,
        text: `${highestCategory.label} takes up ${highestCategory.pct}% of this month’s spending (${formatRM(highestCategory.val)}). Review this category if you want to reduce costs.`,
      })
    }
  }
  const visibleClassicSuggestions = classicSuggestions.slice(0, 2)

  const budgetAlertMessage = (() => {
    if (!hasMonthlyBudget) {
      return `No monthly budget has been set for ${selectedMonth}. Set a budget to receive expense notifications.`
    }
    if (selectedMonthTotal <= 0) {
      return `No expenses recorded for ${selectedMonth}. Add expenses to monitor budget usage.`
    }
    if (budgetStatus === 'Exceeded') {
      return `You have spent ${formatRM(selectedMonthTotal)}, which is over your monthly budget of ${formatRM(monthlyBudget)}.`
    }
    if (budgetStatus === 'Near Limit' || budgetStatus === 'Reached') {
      return `You have used ${budgetUsedPercent}% of your monthly budget. Remaining budget is ${formatRM(remainingBudget)}.`
    }
    return `You are within budget. Remaining budget for ${selectedMonth} is ${formatRM(remainingBudget)}.`
  })()
  const openAddExpense = () => {
    setExpenseForm(createEmptyExpenseForm())
    setExpenseReceipt(null)
    setShowAddExpense(true)
  }

  const openEditExpense = expense => {
    if (String(expense.desc || '').startsWith('Coaching fee · ') || String(expense.desc || '').startsWith('Coach service · ')) {
      // Linked coaching payments are read-only in Expense Log.
      // Payment details open only from Coaching Payment History > View Details.
      return
    }
    if (expense.source === 'group') {
      setExpenseTab('group')
      return
    }
    setEditingExpense(expense)
    setExpenseReceipt(null)
    setExpenseForm({
      date: expense.dueDate || expense.isoDate,
      category: expense.category,
      desc: expense.desc === 'No description' ? '' : expense.desc,
      amount: String(expense.amount),
      payment_status: expense.payment_status || 'paid',
    })
  }

  const closeExpenseModal = () => {
    setShowAddExpense(false)
    setEditingExpense(null)
    setExpenseReceipt(null)
    setExpenseForm(createEmptyExpenseForm())
  }

  const validateExpense = () => {
    const amount = Number(expenseForm.amount)
    if (!expenseForm.date || !expenseForm.amount || Number.isNaN(amount) || amount <= 0) {
      alert('Please enter a valid date and amount.')
      return false
    }
    if (!expenseForm.category.trim() || expenseForm.category.trim().length > 60) {
      alert('Choose a category or enter a custom category (maximum 60 characters).')
      return false
    }
    return true
  }

  const attachExpenseReceipt = async (expenseId, userId, file) => {
    if (!file) return
    const path = await uploadPaymentReceipt(userId, 'expense', expenseId, file)
    const { error } = await supabase.from('expenses')
      .update({ receipt_path: path, receipt_name: file.name, receipt_type: file.type })
      .eq('id', expenseId).eq('user_id', userId)
    if (error) {
      await supabase.storage.from(RECEIPT_BUCKET).remove([path])
      throw error
    }
  }
  const handleAddExpense = async () => {
    if (!validateExpense()) return
    const { data: userData } = await supabase.auth.getUser()
    const user = userData?.user
    if (!user) {
      alert('Please login first.')
      return
    }
    if (expenseForm.recurrence === 'monthly') {
      const { error: planError } = await supabase.from('expense_recurring_plans').insert({
        user_id: user.id,
        category: expenseForm.category.trim(),
        description: expenseForm.desc.trim() || expenseForm.category.trim(),
        amount: Number(expenseForm.amount),
        start_month: `${expenseForm.date.slice(0, 7)}-01`,
        due_day: Number(expenseForm.date.slice(8, 10)),
        is_active: true,
      })
      if (planError) {
        window.alert(`Could not save monthly expense: ${planError.message}`)
        return
      }
      await fetchExpenses()
      closeExpenseModal()
      return
    }
    const { data: createdExpense, error } = await supabase.from('expenses').insert({
      user_id: user.id,
      date: expenseForm.date,
      category: expenseForm.category.trim(),
      description: expenseForm.desc.trim() || null,
      amount: Number(expenseForm.amount),
      payment_status: expenseForm.payment_status,
      paid_at: expenseForm.payment_status === 'paid' ? new Date().toISOString() : null,
    }).select('id').single()
    if (error) {
      console.log(error)
      alert('Failed to add expense.')
      return
    }
    if (expenseReceipt) {
      try { await attachExpenseReceipt(createdExpense.id, user.id, expenseReceipt) }
      catch (receiptError) { window.alert(`Expense saved, but receipt upload failed: ${receiptError.message}. You can add it later by editing the expense.`) }
    }
    const { monthKey } = isoToDisplay(expenseForm.payment_status === 'paid' ? getTodayISO() : expenseForm.date)
    setSelectedMonth(monthKey)
    await fetchExpenses()
    closeExpenseModal()
  }

  const handleSaveEditExpense = async () => {
    if (!validateExpense()) return
    const { error } = await supabase
      .from('expenses')
      .update({
        date: expenseForm.date,
        category: expenseForm.category.trim(),
        description: expenseForm.desc.trim() || null,
        amount: Number(expenseForm.amount),
        payment_status: expenseForm.payment_status,
        paid_at: expenseForm.payment_status === 'paid'
          ? (editingExpense.payment_status === 'paid' ? editingExpense.paid_at || null : new Date().toISOString())
          : null,
      })
      .eq('id', editingExpense.id)
    if (error) {
      console.log(error)
      alert('Failed to update expense.')
      return
    }
    if (expenseReceipt) {
      try {
        const { data: authResult } = await supabase.auth.getUser()
        await attachExpenseReceipt(editingExpense.id, authResult?.user?.id, expenseReceipt)
      } catch (receiptError) { window.alert(`Expense updated, but receipt upload failed: ${receiptError.message}`) }
    }
    const { monthKey } = isoToDisplay(expenseForm.payment_status === 'paid' && editingExpense.payment_status === 'unpaid' ? getTodayISO() : expenseForm.date)
    setSelectedMonth(monthKey)
    await fetchExpenses()
    closeExpenseModal()
  }

  const handleDeleteExpense = async () => {
    const { error } = await supabase
      .from('expenses')
      .delete()
      .eq('id', editingExpense.id)
    if (error) {
      console.log(error)
      alert('Failed to delete expense.')
      return
    }
    await fetchExpenses()
    closeExpenseModal()
  }
  const markUpcomingExpensePaid = async item => {
    if (item?.source !== 'personal' || item.payment_status !== 'unpaid' || payingExpenseId) return
    setPayingExpenseId(item.id)
    try {
      const { data: userData } = await supabase.auth.getUser()
      if (!userData?.user?.id) throw new Error('Please sign in again.')
      const { error } = await supabase.from('expenses')
        .update({ payment_status: 'paid', paid_at: new Date().toISOString() })
        .eq('id', item.id)
        .eq('user_id', userData.user.id)
        .eq('payment_status', 'unpaid')
      if (error) throw error
      setSelectedMonth(isoToDisplay(getTodayISO()).monthKey)
      await fetchExpenses()
    } catch (error) {
      console.error('Mark expense paid:', error)
      alert(error?.message || 'Could not mark this expense as paid.')
    } finally { setPayingExpenseId(null) }
  }

  if (loading && !showLoader) {
    return null
  }
  if (showLoader) {
    return (
      <div className={styles.card}>
        <Loader text="Loading expenses..." />
      </div>
    )
  }

  return (
    <div className={styles.playerReadablePage}>
      <div className={styles.pageHead}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className={styles.pageTitle}>Expense Tracker</div>
            <div className={styles.pageSub}>Record and monitor all badminton-related spending</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className={styles.btnOutline}
              onClick={() => setShowCalculator(true)} title="Open calculator" aria-label="Open expense calculator"
              style={{ minHeight: 38, padding: '0 12px', borderRadius: 9, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="5" y="2" width="14" height="20" rx="3" stroke="currentColor" strokeWidth="1.8" />
                <rect x="8" y="5" width="8" height="4" rx="1" stroke="currentColor" strokeWidth="1.5" />
                <path d="M9 13h1M14 13h1M9 17h1M14 17h1" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </button>
            <button
              className={styles.btnPrimary}
              onClick={openAddExpense}
              style={{ minHeight: 38, padding: '0 14px', borderRadius: 9 }}
            >
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none"
                aria-hidden="true"
                style={{ color: 'var(--coach-add-plus, currentColor)', flexShrink: 0 }}>
                <path d="M7 1v12M1 7h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              Add Expense
            </button>
            <NotificationBell
              supabase={supabase}
              title="Expense notifications"
              sourceTypes={GROUP_EXPENSE_NOTIFICATION_TYPES}
              includeLocalItems
              localItems={visibleExpenseNotifications}
              onLocalMarkAllRead={markAllExpenseNotificationsRead}
              onLocalClear={clearExpenseNotifications}
              onLocalItemClick={openExpenseNotification}
            />
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button type="button" className={expenseTab === 'personal' ? styles.btnPrimary : styles.btnOutline}
          onClick={() => setExpenseTab('personal')} style={{ borderRadius: 9 }}>Personal Expenses</button>
        <button type="button" className={expenseTab === 'group' ? styles.btnPrimary : styles.btnOutline}
          onClick={() => setExpenseTab('group')} style={{ borderRadius: 9 }}>Group Expenses</button>
      </div>
      {expenseTab === 'group' && <GroupExpenseManager currentUserId={currentUserId} onGroupChanged={fetchExpenses} />}
      {expenseTab === 'personal' && <>
      <div className={styles.g4} style={{ marginBottom: 16 }}>
        <div className={styles.metricHighlight}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#FEF3C7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 10,
              flexShrink: 0,
            }}
          >
            <ExpenseIcon type="wallet" color="#F59E0B" size={18} />
          </div>
          <div
            className={styles.metricVal}
            style={{
              color: '#FFFFFF',
              WebkitTextFillColor: '#FFFFFF',
            }}
          >
            {formatRM(selectedMonthTotal)}
          </div>
          <div className={styles.metricLbl} style={{ color: 'rgba(255,255,255,0.6)' }}>
            {selectedMonth}
          </div>
        </div>
        <div className={styles.metric}
          role="button"
          tabIndex={0}
          aria-label="Open monthly budget alert"
          onClick={() => setShowBudgetAlert(true)}
          onKeyDown={event => {
            if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault()
              setShowBudgetAlert(true)
            }
          }}
          style={{ cursor: 'pointer' }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#E8EFFE',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 10,
              flexShrink: 0,
            }}
          >
            <ExpenseIcon type="budget" color="#1A5FFF" size={18} />
          </div>
          <div
            className={styles.metricVal}
            style={{
              color: !hasMonthlyBudget ? '#1A5FFF' : budgetStatus === 'Exceeded' ? '#DC2626' : ['Near Limit', 'Reached'].includes(budgetStatus) ? '#D97706' : '#059669',
              WebkitTextFillColor: !hasMonthlyBudget ? '#1A5FFF' : budgetStatus === 'Exceeded' ? '#DC2626' : ['Near Limit', 'Reached'].includes(budgetStatus) ? '#D97706' : '#059669',
            }}
          >
            {hasMonthlyBudget
              ? formatRMNoDecimal(Math.abs(remainingBudget))
              : 'Not set'}
          </div>
          <div className={styles.metricLbl}>
            {hasMonthlyBudget && remainingBudget < 0 ? 'Over budget' : 'Remaining budget'}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7, marginTop: 10 }}>
            <button
              type="button"
              className={styles.btnOutline}
              style={{ fontSize: 11, padding: '6px 10px', borderRadius: 8, color: '#1A5FFF', borderColor: '#B9CAFD', fontWeight: 700 }}
              onClick={event => { event.stopPropagation(); setShowBudgetModal(true) }}
            >
              {hasMonthlyBudget ? 'Edit Budget' : 'Set Budget'}
            </button>
          </div>
        </div>
        <div className={styles.metric}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#FEF3C7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 10,
              flexShrink: 0,
            }}
          >
            <ExpenseIcon type="trend" color="#F59E0B" size={18} />
          </div>
          <div
            className={styles.metricVal}
            style={{
              color: '#F59E0B',
              WebkitTextFillColor: '#F59E0B',
            }}
          >
            {formatRMNoDecimal(thisYearTotal)}
          </div>
          <div className={styles.metricLbl}>This year</div>
        </div>
        <div className={styles.metric}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#DDF8EF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 10,
              flexShrink: 0,
            }}
          >
            <ExpenseIcon type="average" color="#00C48C" size={18} />
          </div>
          <div
            className={styles.metricVal}
            style={{
              color: '#00C48C',
              WebkitTextFillColor: '#00C48C',
            }}
          >
            {formatRMNoDecimal(avgMonth)}
          </div>
          <div className={styles.metricLbl}>Monthly Average</div>
        </div>
      </div>
      <div
        className={styles.g2}
        style={{
          width: '100%',
          maxWidth: '100%',
          minWidth: 0,
        }}
      >
        <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          minWidth: 0,
          width: '100%',
        }}
      >
          <div className={styles.card}>
            <div className={styles.cardTitle}>By category — {selectedMonth}</div>
            {byCategory.length === 0 ? (
              <div style={{ textAlign: 'center', color: C.muted, padding: 20, fontSize: 13 }}>
                No category breakdown for this month.
              </div>
            ) : (
              byCategory.map((e, i) => (
                <div
                  key={i}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '110px minmax(0, 1fr) 92px',
                    gap: 12,
                    alignItems: 'center',
                    marginBottom: 14,
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      color: C.muted,
                    }}
                  >
                    {e.label}
                  </div>
                  <div
                    style={{
                      height: 8,
                      borderRadius: 999,
                      background:
                        'color-mix(in srgb, var(--line, #EEF1F8) 88%, var(--card, #FFFFFF))',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${e.pct}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: `linear-gradient(
                          90deg,
                          color-mix(in srgb, ${e.color} 38%, var(--card, #FFFFFF)) 0%,
                          color-mix(in srgb, ${e.color} 68%, var(--card, #FFFFFF)) 55%,
                          ${e.color} 100%
                        )`,
                      }}
                    />
                  </div>
                  <div
                    style={{
                      width: 92,
                      textAlign: 'center',
                      fontSize: 12,
                      fontWeight: 700,
                      color: e.color,
                      WebkitTextFillColor: e.color,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatRM(e.val)}
                  </div>
                </div>
              ))
            )}
          </div>
          <CoachServicePayments userId={currentUserId} onPaymentRecorded={fetchExpenses} />
          <RecurringExpenses userId={currentUserId} onChanged={fetchExpenses} />
          <CoachingFeesPanel userId={currentUserId} onPaymentRecorded={fetchExpenses}
            upcomingExpenses={upcomingExpenseItems} onOpenExpense={openEditExpense}
            onMarkExpensePaid={markUpcomingExpensePaid} paymentBusyId={payingExpenseId} />
          <div className={styles.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 12 }}>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    if (filteredExpenses.length > 0) {
                      setShowAllExpenses(true)
                    }
                  }}
                  disabled={filteredExpenses.length === 0}
                  style={{
                    margin: 0,
                    padding: 0,
                    border: 'none',
                    background: 'transparent',
                    textAlign: 'left',
                    cursor: filteredExpenses.length > 0 ? 'pointer' : 'default',
                  }}
                  title={
                    filteredExpenses.length > 0
                      ? `View all expenses for ${selectedMonth}`
                      : 'No expenses to view'
                  }
                >
                  <div
                    className={styles.cardTitle}
                    style={{
                      marginBottom: 0,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                    }}
                  >
                    Expense log — {selectedMonth}
                  </div>
                </button>
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  justifyContent: 'flex-end',
                }}
              >
                <select
                  className={styles.formSelect}
                  value={selectedMonthName}
                  onChange={e => handleMonthSelect(e.target.value)}
                  aria-label="Select expense month"
                  style={{ width: 128 }}
                >
                  {MONTH_NAMES_LONG.map(month => (
                    <option key={month} value={month}>
                      {month}
                    </option>
                  ))}
                </select>
                <select
                  className={styles.formSelect}
                  value={selectedYear}
                  onChange={e => handleYearSelect(e.target.value)}
                  aria-label="Select expense year"
                  style={{ width: 96 }}
                >
                  {availableYears.map(year => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {possibleDuplicateCoaching.some(pair => pair.auto.month === selectedMonth) &&
              <div style={{ padding:'10px 12px', marginBottom:10, borderRadius:8, background:'#FFF7ED', color:'#9A3412', fontSize:12 }}>
                Possible duplicate coaching payment: you have both an automatically recorded fee and a separate expense with the same amount and date. Review these entries before deleting one.
              </div>}
            {filteredExpenses.length === 0 ? (
              <div style={{ textAlign: 'center', color: C.muted, padding: 20, fontSize: 13 }}>
                No expenses recorded for this month.
              </div>
            ) : (
              dashboardExpenses.map(expense => (
                <div
                  key={expense.id}
                  className={styles.listRow}
                  onClick={() => openEditExpense(expense)}
                  style={{ cursor: 'pointer', borderRadius: 8, transition: 'background 0.15s' }}
                  onMouseEnter={e => { e.currentTarget.style.background = C.soft }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
                >
                  <div style={{ width: 56, fontSize: 11, fontWeight: 700, color: C.muted }}>
                    {expense.date}
                  </div>
                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                      <span className={getCategoryBadgeClass(expense.color)}>
                        {expense.category}
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>
                        {expense.desc}
                      </span>
                    </div>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flexShrink: 0,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>
                      {formatRM(expense.amount)}
                    </span>
                  </div>
                </div>
              ))
            )}
            <div style={{ borderTop: `2px solid ${C.line}`, marginTop: 12, paddingTop: 12, display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, color: C.muted, fontWeight: 600 }}>Total</span>
              <span style={{ fontSize: 18, fontWeight: 700, color: C.text }}>
                {formatRM(selectedMonthTotal)}
              </span>
            </div>
          </div>
        </div>
        <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          minWidth: 0,
          width: '100%',
        }}
      >
          <div className={styles.card}>
            <div className={styles.cardTitle}>Monthly trend</div>
            <div
              style={{
                width: '100%',
                maxWidth: '100%',
                minWidth: 0,
                overflow: 'hidden',
              }}
            >
              <MonthlyTrendLineChart monthly={monthly} />
            </div>
            <div
              style={{
                marginTop: 12,
                padding: 10,
                background: hasSelectedMonthData && hasPreviousMonthData
                  ? savedAmount > 0 ? '#E0FAF3' : savedAmount < 0 ? '#FEF3C7' : C.soft
                  : C.soft,
                borderRadius: 10,
                fontSize: 12,
                color: hasSelectedMonthData && hasPreviousMonthData
                  ? savedAmount > 0 ? '#00976C' : savedAmount < 0 ? '#92400E' : C.muted
                  : C.muted,
                fontWeight: 600,
              }}
            >
              {!hasSelectedMonthData
                ? `No expenses recorded for ${selectedMonth}. A spending reduction cannot be confirmed.`
                : !hasPreviousMonthData
                  ? `No recorded expenses for ${previousMonthName} to compare against.`
                  : savedAmount > 0
                    ? `↓ ${savedPercent}% lower recorded spending than ${previousMonthName} (${formatRM(savedAmount)} less).`
                    : savedAmount < 0
                      ? `↑ ${savedPercent}% higher recorded spending than ${previousMonthName} (${formatRM(Math.abs(savedAmount))} more).`
                      : `Recorded spending is unchanged from ${previousMonthName}.`}
            </div>
          </div>
          {/* Original, always-visible Budget Alert card. */}
          <div className={styles.card} style={{
            border: `1.5px solid ${budgetStatus === 'Exceeded' ? '#EF4444' :
              ['Near Limit', 'Reached'].includes(budgetStatus) ? '#F59E0B' :
              budgetStatus === 'Safe' ? '#00C48C' : C.line}`,
          }}>
            <div className={styles.cardTitle} style={{
              color: budgetStatus === 'Exceeded' ? '#EF4444' :
                ['Near Limit', 'Reached'].includes(budgetStatus) ? '#D97706' :
                budgetStatus === 'Safe' ? '#00C48C' : C.muted,
            }}>Budget Alert</div>
            <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.6, color: C.text, marginBottom: 14 }}>
              {budgetAlertMessage}
            </div>
            {hasMonthlyBudget && (
              <>
                <div className={styles.statRow}>
                  <span className={styles.statLabel}>Budget used</span>
                  <span className={styles.statVal} style={{ color: budgetStatus === 'Exceeded' ? '#EF4444' : '#00C48C' }}>
                    {budgetUsedPercent}%
                  </span>
                </div>
                <div className={styles.statRow}>
                  <span className={styles.statLabel}>{remainingBudget < 0 ? 'Over budget' : 'Remaining'}</span>
                  <span className={styles.statVal} style={{ color: remainingBudget < 0 ? '#EF4444' : '#00C48C' }}>
                    {formatRM(Math.abs(remainingBudget))}
                  </span>
                </div>
              </>
            )}
            <div className={styles.statRow}>
              <span className={styles.statLabel}>Status</span>
              <span className={styles.statVal}>
                <span className={budgetStatus === 'Exceeded' ? styles.badgeRed :
                  ['Near Limit', 'Reached'].includes(budgetStatus) ? styles.badgeAmber :
                    budgetStatus === 'Safe' ? styles.badgeGreen : styles.badgeGray}>
                  {budgetStatus}
                </span>
              </span>
            </div>
            {highestCategory && (
              <div style={{ marginTop: 13, color: C.muted, fontWeight: 700, fontSize: 12 }}>
                Highest category: {highestCategory.label} — {formatRM(highestCategory.val)} ({highestCategory.pct}%)
              </div>
            )}
          </div>
          <div className={styles.card}>
            <div className={styles.cardTitle}>Suggestions</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {visibleClassicSuggestions.map((suggestion, index) => {
                const success = suggestion.type === 'success'
                const warning = suggestion.type === 'warning'
                const color = success ? '#059669' : warning ? '#D97706' : '#2563EB'
                const bg = success ? '#DDF8EF' : warning ? '#FFF4DE' : '#EFF6FF'
                const border = success ? '#00C48C' : warning ? '#F59E0B' : '#BFDBFE'
                const meta = getSuggestionMeta(suggestion.type)
                return (
                  <div key={`${suggestion.title}-${index}`} style={{
                    display: 'flex', gap: 11, padding: '12px 14px',
                    background: bg, border: `1px solid ${border}`, borderRadius: 10,
                  }}>
                    <span style={{ width: 25, height: 25, flexShrink: 0, display: 'grid',
                      placeItems: 'center', background: meta.background, borderRadius: 8 }}>
                      <ExpenseIcon type={meta.icon} color={color} size={15} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color, marginBottom: 4 }}>
                        {suggestion.title}
                      </div>
                      <div style={{ fontSize: 12, color: C.text, lineHeight: 1.55 }}>
                        {suggestion.text}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

        </div>
      </div>
      </>}
      {showAllExpenses && (
        <div
          className={styles.modalOverlay}
          onClick={event =>
            event.target === event.currentTarget &&
            setShowAllExpenses(false)
          }
        >
          <div
            className={styles.modal}
            style={{
              maxWidth: 720,
              width: 'min(92vw, 720px)',
              maxHeight: '84vh',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div className={styles.modalHead}>
              <div>
                <div className={styles.modalTitle}>
                  All Expenses — {selectedMonth}
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontSize: 11,
                    color: C.muted,
                  }}
                >
                  {filteredExpenses.length} expense
                  {filteredExpenses.length === 1 ? '' : 's'} ·{' '}
                  {formatRM(selectedMonthTotal)}
                </div>
              </div>
              <button
                className={styles.modalClose}
                onClick={() => setShowAllExpenses(false)}
              >
                ✕
              </button>
            </div>
            <div style={{ overflowY: 'auto', paddingRight: 2 }}>
              {filteredExpenses.length === 0 ? (
                <div
                  style={{
                    padding: 24,
                    textAlign: 'center',
                    color: C.muted,
                    fontSize: 13,
                  }}
                >
                  No expenses recorded for this month.
                </div>
              ) : (
                filteredExpenses.map(expense => (
                  <button
                    key={expense.id}
                    type="button"
                    onClick={() => {
                      setShowAllExpenses(false)
                      openEditExpense(expense)
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '12px 4px',
                      border: 'none',
                      borderBottom: `1px solid ${C.line}`,
                      background: 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div
                      style={{
                        width: 56,
                        flexShrink: 0,
                        fontSize: 11,
                        fontWeight: 700,
                        color: C.muted,
                      }}
                    >
                      {expense.date}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span className={getCategoryBadgeClass(expense.color)}>
                          {expense.category}
                        </span>
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: C.text,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {expense.desc}
                        </span>
                      </div>
                    </div>
                    <div
                      style={{
                        flexShrink: 0,
                        fontSize: 13,
                        fontWeight: 700,
                        color: C.text,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatRM(expense.amount)}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {showBudgetAlert && (
        <div className={styles.modalOverlay}
          onClick={event => event.target === event.currentTarget && setShowBudgetAlert(false)}>
          <div className={styles.modal} role="dialog" aria-modal="true" aria-label={`Budget Alert for ${selectedMonth}`}
            style={{ width: 'min(94vw, 780px)', maxWidth: 780, maxHeight: '86vh', overflowY: 'auto' }}>
            <div className={styles.modalHead}>
              <div className={styles.modalTitle}>Monthly Budget — {selectedMonth}</div>
              <button type="button" className={styles.modalClose} aria-label="Close budget alert"
                onClick={() => setShowBudgetAlert(false)}>✕</button>
            </div>
          <div
            className={styles.card}
            style={{
              background: C.card,
              border:
                budgetStatus === 'Exceeded'
                  ? '1.5px solid #EF4444'
                  : (budgetStatus === 'Near Limit' || budgetStatus === 'Reached')
                  ? '1.5px solid #F59E0B'
                  : budgetStatus === 'Safe'
                  ? '1.5px solid #00C48C'
                  : `1.5px solid ${C.line}`,
            }}
          >
            <div
              className={styles.cardTitle}
              style={{
                color:
                  budgetStatus === 'Exceeded'
                    ? '#EF4444'
                    : (budgetStatus === 'Near Limit' || budgetStatus === 'Reached')
                    ? '#F59E0B'
                    : budgetStatus === 'Safe'
                    ? '#00C48C'
                    : C.muted,
              }}
            >
              Budget Alert
            </div>
            <div style={{ fontSize: 13, color: C.text, lineHeight: 1.6, fontWeight: 600 }}>
              {budgetAlertMessage}
            </div>
            {hasMonthlyBudget && (
              <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 11, background: 'color-mix(in srgb, #E8EEF8 70%, var(--card, #FFFFFF))', border: `1px solid ${C.line}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>Monthly budget progress</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: budgetStatus === 'Exceeded' ? '#EF4444' : (budgetStatus === 'Near Limit' || budgetStatus === 'Reached') ? '#D97706' : '#059669' }}>
                    {budgetUsedPercent}% used
                  </span>
                </div>
                <div role="progressbar" aria-label="Monthly budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, budgetUsedPercent)} style={{ height: 9, background: '#DDE5F2', borderRadius: 999, overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(100, Math.max(0, budgetUsedPercent))}%`, height: '100%', borderRadius: 999, background: budgetStatus === 'Exceeded' ? '#EF4444' : (budgetStatus === 'Near Limit' || budgetStatus === 'Reached') ? '#F59E0B' : '#10B981', transition: 'width 0.2s ease' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 8, color: C.muted, fontSize: 12 }}>
                  <span>{formatRM(selectedMonthTotal)} spent</span>
                  <span>{remainingBudget >= 0 ? `${formatRM(remainingBudget)} remaining` : `${formatRM(Math.abs(remainingBudget))} over budget`}</span>
                </div>
              </div>
            )}
            <div style={{ marginTop: 12 }}>
              <div className={styles.statRow}>
                <span className={styles.statLabel}>Status</span>
                <span className={styles.statVal}>
                  <span
                    className={
                      budgetStatus === 'Exceeded'
                        ? styles.badgeRed
                        : (budgetStatus === 'Near Limit' || budgetStatus === 'Reached')
                        ? styles.badgeAmber
                        : budgetStatus === 'Safe'
                        ? styles.badgeGreen
                        : styles.badgeGray
                    }
                  >
                    {budgetStatus}
                  </span>
                </span>
              </div>
            </div>
          </div>
          </div>
        </div>
      )}
      {showCalculator && <ExpenseCalculator onClose={() => setShowCalculator(false)} />}
      {showAddExpense && (
        <ExpenseModal
          title="Add Expense"
          form={expenseForm}
          onChange={handleExpenseChange}
          onSave={handleAddExpense}
          onClose={closeExpenseModal}
          savedCategories={savedExpenseCategories}
          onReceiptSelected={setExpenseReceipt}
          receiptPath={null}
          onSaveCategory={saveExpenseCategory}
          onRemoveCategory={removeExpenseCategory}
        />
      )}
      {editingExpense && (
        <ExpenseModal
          title="Edit Expense"
          form={expenseForm}
          onChange={handleExpenseChange}
          onSave={handleSaveEditExpense}
          onClose={closeExpenseModal}
          onDelete={handleDeleteExpense}
          savedCategories={savedExpenseCategories}
          onReceiptSelected={setExpenseReceipt}
          receiptPath={editingExpense?.receipt_path}
          onSaveCategory={saveExpenseCategory}
          onRemoveCategory={removeExpenseCategory}
        />
      )}
      {showBudgetModal && (
        <BudgetModal
          monthlyBudget={monthlyBudget}
          setMonthlyBudget={setMonthlyBudget}
          selectedMonthTotal={selectedMonthTotal}
          budgetUsedPercent={budgetUsedPercent}
          onClose={() => setShowBudgetModal(false)}
          onSave={saveBudget}
        />
      )}
    </div>
  )
}