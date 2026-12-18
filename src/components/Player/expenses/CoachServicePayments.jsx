import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import styles from '../../Layout/Pages.module.css'

const fmt = amount => `RM ${Number(amount || 0).toFixed(2)}`
const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
const muted = { color: 'var(--text-muted, #8892A4)', fontSize: 12 }

// Separate from recurring coaching fees: each row is one coach-issued service charge.
export default function CoachServicePayments({ userId, onPaymentRecorded }) {
  const [charges, setCharges] = useState([])
  const [names, setNames] = useState({})
  const [detail, setDetail] = useState(null)
  const [method, setMethod] = useState('Bank Transfer')
  const [note, setNote] = useState('')
  const [receipt, setReceipt] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showHistory, setShowHistory] = useState(false)

  const reload = useCallback(async () => {
    if (!userId) return
    const { data, error: loadError } = await supabase.from('coach_service_charges').select('*')
      .eq('player_user_id', userId).order('created_at', { ascending: false }).limit(200)
    if (loadError) { setError(loadError.message); return }
    setCharges(data || [])
    const ids = [...new Set((data || []).map(c => c.coach_user_id))]
    if (ids.length) {
      const result = await supabase.from('coach_profiles').select('user_id,display_name').in('user_id', ids)
      if (!result.error) setNames(Object.fromEntries((result.data || []).map(p => [p.user_id, p.display_name])))
    }
  }, [userId])
  useEffect(() => { reload() }, [reload])

  const open = charge => { setDetail(charge); setMethod(charge.payment_method || 'Bank Transfer'); setNote(charge.payment_note || ''); setReceipt(null); setError('') }
  const upload = async charge => {
    if (!receipt) return
    if (!allowed.includes(receipt.type) || receipt.size > 5 * 1024 * 1024) throw new Error('Use JPG, PNG, WebP or PDF up to 5 MB.')
    const suffix = receipt.name.split('.').pop().replace(/[^a-z0-9]/gi, '').toLowerCase() || 'file'
    const path = `${userId}/coach-service/${charge.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${suffix}`
    const { error: uploadError } = await supabase.storage.from('shuttletrack-payment-receipts').upload(path, receipt, { contentType: receipt.type })
    if (uploadError) throw uploadError
    const { error: attachError } = await supabase.rpc('player_save_coach_service_receipt', {
      p_charge_id: charge.id, p_path: path, p_name: receipt.name, p_type: receipt.type,
    })
    if (attachError) throw attachError
  }
  const submit = async () => {
    if (!detail || busy) return
    setBusy(true); setError('')
    try {
      if (detail.status === 'unpaid') {
        const { error: saveError } = await supabase.rpc('player_submit_coach_service_payment', {
          p_charge_id: detail.id, p_method: method, p_note: note.trim() || null,
        })
        if (saveError) throw saveError
      } else if (detail.verification_status === 'correction_requested') {
        const { error: saveError } = await supabase.rpc('player_resubmit_coach_service_payment', {
          p_charge_id: detail.id, p_note: note.trim() || null,
        })
        if (saveError) throw saveError
      }
      try { await upload(detail) } catch (uploadError) {
        setError(`Payment saved, but receipt upload failed: ${uploadError.message}. Open this payment again to retry.`)
        await reload(); await onPaymentRecorded?.(); return
      }
      setDetail(null); await reload(); await onPaymentRecorded?.()
    } catch (e) { setError(e.message || 'Could not update payment') } finally { setBusy(false) }
  }
  const addReceipt = async () => {
    if (!detail || !receipt || busy) return
    setBusy(true); setError('')
    try { await upload(detail); setDetail(null); await reload() }
    catch (e) { setError(e.message || 'Receipt upload failed') }
    finally { setBusy(false) }
  }
  const viewReceipt = async charge => {
    const tab = window.open('about:blank', '_blank')
    if (tab) tab.opener = null
    const { data, error: urlError } = await supabase.storage.from('shuttletrack-payment-receipts').createSignedUrl(charge.receipt_path, 120)
    if (urlError || !data?.signedUrl) { tab?.close(); setError(urlError?.message || 'Could not open receipt'); return }
    if (tab) tab.location.replace(data.signedUrl)
    else window.location.assign(data.signedUrl)
  }
  if (!userId || charges.length === 0) return null
  const unpaid = charges.filter(c => c.status === 'unpaid')
  const history = charges.filter(c => c.status === 'paid')
  return <div className={styles.card}>
    <div className={styles.cardTitle}>Coach Service Payments</div>
    <p style={muted}>One-time charges from your coach, separate from monthly coaching fees.</p>
    {!!error && !detail && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
    {unpaid.length === 0 && <p style={muted}>No outstanding coach service charges.</p>}
    {unpaid.map(c => <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', borderTop: '1px solid var(--line, #DDE3EF)', padding: '12px 0' }}>
      <div style={{ flex: 1, minWidth: 170 }}><strong>{c.description}</strong><div style={muted}>{names[c.coach_user_id] || 'Coach'} · {c.category} · Due {c.due_date}</div></div>
      <strong>{fmt(c.amount)}</strong><button className={styles.btnPrimary} type="button" onClick={() => open(c)}>Mark as Paid</button>
    </div>)}
    <button type="button" className={styles.btnOutline} onClick={() => setShowHistory(v => !v)} style={{ marginTop: 8 }}>{showHistory ? 'Hide' : 'View'} Service Payment History ({history.length})</button>
    {showHistory && history.map(c => <div key={c.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--line, #DDE3EF)', padding: '12px 0' }}>
      <div><strong>{c.description} · {fmt(c.amount)}</strong><div style={muted}>{c.verification_status === 'confirmed' ? 'Confirmed by coach' : c.verification_status === 'correction_requested' ? 'Correction requested' : 'Awaiting coach verification'}</div></div>
      <button type="button" className={styles.btnOutline} onClick={() => open(c)}>View Details</button>
    </div>)}
    {detail && <div className={styles.modalOverlay} onClick={e => { if (e.target === e.currentTarget && !busy) setDetail(null) }}>
      <div className={styles.modal} style={{ width: 'min(94vw, 620px)', maxHeight: '90vh', overflowY: 'auto' }} role="dialog" aria-modal="true" aria-label="Coach service payment">
        <div className={styles.modalHead}><div className={styles.modalTitle}>Coach Service Payment</div><button className={styles.modalClose} type="button" disabled={busy} onClick={() => setDetail(null)}>✕</button></div>
        <p><strong>{detail.category}:</strong> {detail.description} · {fmt(detail.amount)}</p>
        <p style={muted}>Due {detail.due_date} · {detail.status === 'paid' ? 'Payment submitted' : 'Unpaid'}</p>
        {detail.verification_status === 'correction_requested' && <p role="alert" style={{ color: '#b45309' }}><strong>Coach requested correction:</strong> {detail.verification_note}</p>}
        {detail.status === 'unpaid' && <div className={styles.formRow}><label className={styles.formLabel}>Payment method</label><select className={styles.formSelect} value={method} onChange={e => setMethod(e.target.value)}>{['Cash','DuitNow','Bank Transfer','E-wallet','Other'].map(value => <option key={value}>{value}</option>)}</select></div>}
        {(detail.status === 'unpaid' || detail.verification_status === 'correction_requested') && <div className={styles.formRow}><label className={styles.formLabel}>Payment note (optional)</label><textarea className={styles.formInput} rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></div>}
        {detail.receipt_path && <button type="button" className={styles.btnOutline} onClick={() => viewReceipt(detail)}>View Receipt</button>}
        {detail.verification_status !== 'confirmed' && <div className={styles.formRow} style={{ marginTop: 12 }}><label className={styles.formLabel}>Receipt (optional, JPG/PNG/WebP/PDF, max 5 MB)</label><input type="file" className={styles.formInput} accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => setReceipt(e.target.files?.[0] || null)} /></div>}
        {!!error && <p role="alert" style={{ color: '#b91c1c', fontSize: 12 }}>{error}</p>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className={styles.btnOutline} disabled={busy} onClick={() => setDetail(null)}>Close</button>
          {(detail.status === 'unpaid' || detail.verification_status === 'correction_requested') && <button type="button" className={styles.btnPrimary} disabled={busy} onClick={submit}>{busy ? 'Saving…' : detail.status === 'unpaid' ? 'Submit Payment' : 'Resubmit for Review'}</button>}
          {detail.status === 'paid' && detail.verification_status === 'pending' && receipt && <button type="button" className={styles.btnPrimary} disabled={busy} onClick={addReceipt}>Save Receipt</button>}
        </div>
      </div>
    </div>}
  </div>
}