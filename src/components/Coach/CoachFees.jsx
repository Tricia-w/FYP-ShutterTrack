import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import styles from '../Layout/Pages.module.css'
import CoachNotificationBell from '../Notifications/CoachNotificationBell'
import CoachBillingManager from './CoachBillingManager'

const money = value => `RM ${Number(value || 0).toFixed(2)}`
const readableDate = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
const reviewLabel = item => item.status !== 'paid' ? 'Unpaid' :
  item.verification_status === 'confirmed' ? 'Confirmed' :
  item.verification_status === 'correction_requested' ? 'Correction requested' : 'Awaiting verification'

export default function CoachFees() {
  const [searchParams, setSearchParams] = useSearchParams()
  const targetPaymentId = searchParams.get('payment')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [filter, setFilter] = useState('all')

  const reload = useCallback(async () => {
    setLoading(true)
    setError('')
    const { data, error: loadError } = await supabase.rpc('get_my_coach_payment_overview')
    if (loadError) setError(loadError.message || 'Could not load coaching payments.')
    else setItems(data || [])
    setLoading(false)
  }, [])

  useEffect(() => { reload() }, [reload])
  useEffect(() => {
    if (!targetPaymentId || !items.length) return
    const target = items.find(item => String(item.id) === String(targetPaymentId))
    if (!target) return
    // Consume deep links once. Otherwise clicking Refresh reloads `items` and
    // reopens Payment Details even if the coach already closed the popup.
    setSelected(target)
    setNote('')
    setSearchParams(previous => {
      const next = new URLSearchParams(previous)
      next.delete('payment')
      return next
    }, { replace: true })
  }, [targetPaymentId, items, setSearchParams])

  const stats = useMemo(() => ({
    received: items.filter(item => item.verification_status === 'confirmed').reduce((sum, item) => sum + Number(item.amount), 0),
    toVerify: items.filter(item => item.status === 'paid' && item.verification_status !== 'confirmed').length,
    outstanding: items.filter(item => item.status === 'unpaid').reduce((sum, item) => sum + Number(item.amount), 0),
  }), [items])

  const visible = useMemo(() => items.filter(item => filter === 'all' ||
    (filter === 'unpaid' && item.status === 'unpaid') ||
    (filter === 'pending' && item.status === 'paid' && item.verification_status === 'pending') ||
    (filter === 'correction' && item.verification_status === 'correction_requested') ||
    (filter === 'confirmed' && item.verification_status === 'confirmed')),
  [items, filter])

  const review = async decision => {
    if (!selected || saving) return
    if (decision === 'correction_requested' && !note.trim()) {
      setError('Enter a reason before requesting a correction.')
      return
    }
    setSaving(true)
    setError('')
    const { error: reviewError } = await supabase.rpc('review_player_coaching_payment', {
      p_payment_id: selected.id, p_decision: decision, p_note: note.trim() || null,
    })
    setSaving(false)
    if (reviewError) { setError(reviewError.message || 'Could not review payment.'); return }
    setSelected(null)
    setNote('')
    await reload()
  }

  const openReceipt = async receiptPath => {
    if (!receiptPath) return
    // Open the tab synchronously to avoid popup blockers after the async signed-URL request.
    const tab = window.open('about:blank', '_blank')
    if (tab) tab.opener = null
    const { data, error: receiptError } = await supabase.storage.from('shuttletrack-payment-receipts')
      .createSignedUrl(receiptPath, 120)
    if (receiptError || !data?.signedUrl) {
      tab?.close()
      setError(receiptError?.message || 'Could not open the receipt.')
      return
    }
    if (tab) tab.location.replace(data.signedUrl)
    else window.location.assign(data.signedUrl)
  }

  const openDetails = item => { setSelected(item); setNote(''); setError('') }
  return <div className={styles.playerReadablePage} style={{ paddingBottom: 30 }}>
    <div className={styles.pageHead} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 230px' }}>
        <div className={styles.pageTitle}>Coaching Fees</div>
        <div className={styles.pageSub}>Review payments from your assigned players and confirm receipts.</div>
      </div>
      <div style={{ flexShrink: 0 }}>
        <CoachNotificationBell supabase={supabase} mode="fees" title="Payment notifications" usePortal />
      </div>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14, marginBottom: 16 }}>
      {[
        ['Confirmed received', money(stats.received)],
        ['Awaiting review / correction', stats.toVerify],
        ['Outstanding unpaid', money(stats.outstanding)],
      ].map(([label, value]) => <div key={label} className={styles.card} style={{ padding: 20 }}>
        <div style={{ color: 'var(--text-muted, #8892A4)', fontSize: 12, fontWeight: 700 }}>{label}</div>
        <div style={{ fontSize: 23, fontWeight: 800, marginTop: 9 }}>{value}</div>
      </div>)}
    </div>
    <CoachBillingManager onChanged={reload} />
    <div className={styles.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <strong>Player Payments</strong>
        <div style={{ display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8, width: 'min(100%, 340px)', maxWidth: '100%', minWidth: 0 }}>
          <select className={styles.formSelect} style={{ flex: '1 1 0', width: 'auto', minWidth: 0, maxWidth: '100%', margin: 0 }} aria-label="Filter coaching payments" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="all">All payments</option>
            <option value="pending">Awaiting verification</option>
            <option value="correction">Correction requested</option>
            <option value="confirmed">Confirmed</option>
            <option value="unpaid">Unpaid</option>
          </select>
          <button type="button" className={styles.btnOutline} style={{ flex: '0 0 auto', width: 'auto', minWidth: 'fit-content', whiteSpace: 'nowrap', margin: 0 }} onClick={reload}>Refresh</button>
        </div>
      </div>
      {loading && <p style={{ color: 'var(--text-muted, #8892A4)' }}>Loading coaching payments...</p>}
      {error && <p role="alert" style={{ color: '#DC2626' }}>{error}</p>}
      {!loading && !visible.length && <p style={{ color: 'var(--text-muted, #8892A4)' }}>No coaching payments found for this filter.</p>}
      {!loading && visible.map(item => <button type="button" key={item.id} onClick={() => openDetails(item)}
        style={{ width: '100%', display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', flexWrap: 'wrap', padding: '13px 2px', background: 'transparent', border: 0, borderTop: '1px solid var(--line, #DDE3EF)', color: 'var(--text, #0D1B3E)', cursor: 'pointer' }}>
        <span style={{ minWidth: 150, flex: 1 }}>
          <strong>{item.player_name}</strong>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted, #8892A4)', marginTop: 4 }}>{readableDate(item.due_date)} · {item.period_key?.startsWith('session:') ? 'Session' : item.period_key}</span>
        </span>
        <span style={{ fontSize: 12, fontWeight: 700, color: item.verification_status === 'confirmed' ? '#15803D' : '#64748B' }}>{reviewLabel(item)}</span>
        <strong style={{ whiteSpace: 'nowrap' }}>{money(item.amount)}</strong>
        <span className={styles.btnOutline} style={{ padding: '6px 10px', fontSize: 12 }}>View</span>
      </button>)}
    </div>
    {selected && <div className={styles.modalOverlay} onClick={e => { if (e.target === e.currentTarget && !saving) setSelected(null) }}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Review coaching payment" style={{ width: 'min(94vw, 540px)', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className={styles.modalHead}>
          <div className={styles.modalTitle}>Payment Details</div>
          <button type="button" className={styles.modalClose} disabled={saving} onClick={() => setSelected(null)}>✕</button>
        </div>
        <div style={{ fontSize: 13, lineHeight: 1.9, color: 'var(--text, #0D1B3E)' }}>
          <div><strong>Player:</strong> {selected.player_name}</div>
          <div><strong>Amount:</strong> {money(selected.amount)}</div>
          <div><strong>Due date:</strong> {readableDate(selected.due_date)}</div>
          <div><strong>Player reported payment:</strong> {selected.paid_at ? new Date(selected.paid_at).toLocaleString('en-MY') : 'Not paid'}</div>
          <div><strong>Method:</strong> {selected.payment_method || 'Not specified'}</div>
          <div><strong>Status:</strong> {reviewLabel(selected)}</div>
          {selected.payment_note && <div><strong>Payment note:</strong> {selected.payment_note}</div>}
          {selected.verification_note && <div><strong>Review note:</strong> {selected.verification_note}</div>}
          {selected.verified_at && <div><strong>Confirmed:</strong> {new Date(selected.verified_at).toLocaleString('en-MY')}</div>}
        </div>
        <div style={{ borderTop: '1px solid var(--line, #DDE3EF)', paddingTop: 13, marginTop: 13 }}>
          <strong style={{ fontSize: 13 }}>Payment receipt</strong>
          <div style={{ marginTop: 10 }}>
            {selected.receipt_path ? <button type="button" className={styles.btnOutline} onClick={() => openReceipt(selected.receipt_path)}>
              View {selected.receipt_type === 'application/pdf' ? 'PDF' : 'Image'} Receipt
            </button> : <span style={{ fontSize: 12, color: 'var(--text-muted, #8892A4)' }}>No receipt attached.</span>}
          </div>
        </div>
        {selected.status === 'paid' && selected.verification_status !== 'confirmed' && <>
          <div className={styles.formRow} style={{ marginTop: 13 }}>
            <label className={styles.formLabel}>Review note (required for correction)</label>
            <textarea className={styles.formInput} rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="What needs to be corrected?" />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 9, flexWrap: 'wrap', marginTop: 16 }}>
            <button type="button" className={styles.btnOutline} disabled={saving} onClick={() => review('correction_requested')}>Request Correction</button>
            <button type="button" className={styles.btnPrimary} disabled={saving} onClick={() => review('confirmed')}>{saving ? 'Saving...' : 'Confirm Received'}</button>
          </div>
        </>}
        {error && <p role="alert" style={{ color: '#DC2626', fontSize: 12 }}>{error}</p>}
      </div>
    </div>}
  </div>
}