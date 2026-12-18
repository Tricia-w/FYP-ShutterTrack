import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import styles from '../../Layout/Pages.module.css'

const formatRM = value => `RM ${Number(value || 0).toFixed(2)}`

export default function RecurringExpenses({ userId, onChanged }) {
  const [plans, setPlans] = useState([])
  const [loading, setLoading] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [errorText, setErrorText] = useState('')

  const loadPlans = useCallback(async () => {
    if (!userId) { setPlans([]); return }
    setLoading(true)
    const { data, error } = await supabase.from('expense_recurring_plans')
      .select('id,category,description,amount,due_day,start_month,is_active,email_reminders_enabled,email_reminder_days,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    if (error) setErrorText(error.message)
    else { setPlans(data || []); setErrorText('') }
    setLoading(false)
  }, [userId])

  useEffect(() => { loadPlans() }, [loadPlans])

  const modify = async (plan, changes) => {
    if (!userId || busyId) return
    setBusyId(plan.id)
    setErrorText('')
    const { error } = await supabase.from('expense_recurring_plans')
      .update(changes).eq('id', plan.id).eq('user_id', userId)
    if (error) setErrorText(error.message)
    else {
      setEditingId(null)
      await loadPlans()
      if (onChanged) await onChanged()
    }
    setBusyId(null)
  }

  const saveEdit = async plan => {
    const amount = Number(draft.amount)
    const day = Number(draft.due_day)
    const description = String(draft.description || '').trim()
    if (!description || description.length > 160 || !Number.isFinite(amount) || amount <= 0 || !Number.isInteger(day) || day < 1 || day > 31) {
      setErrorText('Enter a description, amount above RM 0, and due day from 1 to 31.')
      return
    }
    await modify(plan, { description, amount, due_day: day, category: draft.category })
  }

  if (!loading && plans.length === 0 && !errorText) return null

  return <div className={styles.card} style={{ marginBottom: 0 }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
      <div>
        <div className={styles.cardTitle}>Recurring Expenses</div>
        <div style={{ fontSize: 12, opacity: 0.7 }}>Personal monthly payments · Optional email reminders</div>
      </div>
      <button type="button" className={styles.btnOutline} onClick={loadPlans} disabled={loading || Boolean(busyId)}>Refresh</button>
    </div>
    {errorText && <div role="alert" style={{ color: '#DC2626', fontSize: 12, marginBottom: 10 }}>{errorText}</div>}
    {loading && <div style={{ fontSize: 12 }}>Loading recurring expenses...</div>}
    {plans.map(plan => <div key={plan.id} style={{ padding: '12px 0', borderTop: '1px solid var(--line, #E5E7EB)' }}>
      {editingId === plan.id ? <div style={{ display: 'grid', gap: 9 }}>
        <label style={{ fontSize: 12 }}>Description
          <input className={styles.formInput} maxLength={160} value={draft.description} onChange={e => setDraft(previous => ({ ...previous, description: e.target.value }))}/>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10 }}>
          <label style={{ fontSize: 12 }}>Amount (RM)
            <input className={styles.formInput} type="number" min="0.01" step="0.01" value={draft.amount} onChange={e => setDraft(previous => ({ ...previous, amount: e.target.value }))}/>
          </label>
          <label style={{ fontSize: 12 }}>Due day
            <input className={styles.formInput} type="number" min="1" max="31" value={draft.due_day} onChange={e => setDraft(previous => ({ ...previous, due_day: e.target.value }))}/>
          </label>
        </div>
        <label style={{ fontSize: 12 }}>Category
          <input className={styles.formInput} maxLength={60} value={draft.category} onChange={e => setDraft(previous => ({ ...previous, category: e.target.value }))}/>
        </label>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className={styles.btnPrimary} disabled={Boolean(busyId)} onClick={() => saveEdit(plan)}>Save future months</button>
          <button type="button" className={styles.btnOutline} onClick={() => setEditingId(null)}>Cancel</button>
        </div>
      </div> : <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ minWidth: 160, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.4 }}>{plan.description}</div>
          <div style={{ fontSize: 13, opacity: 0.75, lineHeight: 1.4 }}>{plan.category} · {formatRM(plan.amount)}/month · Due day {plan.due_day}</div>
          <div style={{ fontSize: 13, opacity: 0.75, lineHeight: 1.4 }}>{plan.is_active ? 'Active' : 'Paused'} · From {plan.start_month}</div>
          <div style={{ fontSize: 13, opacity: 0.75, lineHeight: 1.4 }}>
            Email: {plan.email_reminders_enabled ? '3 days before, 1 day before, due today, 1 day overdue' : 'Off'}
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          <button type="button" className={styles.btnOutline} disabled={Boolean(busyId)} onClick={() => {
            setEditingId(plan.id)
            setDraft({ description: plan.description, amount: String(plan.amount), due_day: String(plan.due_day), category: plan.category })
            setErrorText('')
          }}>Edit</button>
          <button type="button" className={styles.btnOutline} disabled={Boolean(busyId)} onClick={() => modify(plan, plan.is_active ? { is_active: false } : { is_active: true, start_month: (new Date()).getFullYear() + '-' + String((new Date()).getMonth() + 1).padStart(2, '0') + '-01' })}>
            {plan.is_active ? 'Pause' : 'Resume'}
          </button>
          <button type="button" className={styles.btnOutline} disabled={Boolean(busyId)}
            onClick={() => modify(plan, { email_reminders_enabled: !plan.email_reminders_enabled })}>
            Email reminders: {plan.email_reminders_enabled ? 'On' : 'Off'}
          </button>
        </div>
      </div>}
    </div>)}
    <div style={{ fontSize: 11, opacity: 0.7, marginTop: 8 }}>
      Email reminders are sent for unpaid charges only. Turn them off for any plan. Editing or pausing a plan does not change existing payment history.
    </div>
  </div>
}