import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import styles from '../Layout/Pages.module.css'

const fmt = amount => `RM ${Number(amount || 0).toFixed(2)}`
const categoryOptions = ['Stringing', 'Equipment', 'Shuttlecocks', 'Extra Training', 'Other']
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }
const muted = { color: 'var(--text-muted, #8892A4)', fontSize: 12 }

export default function CoachBillingManager({ onChanged }) {
  const [players, setPlayers] = useState([])
  const [services, setServices] = useState([])
  const [mode, setMode] = useState(null)
  const [playerId, setPlayerId] = useState('')
  const [amount, setAmount] = useState('')
  const [dueDay, setDueDay] = useState('1')
  const [active, setActive] = useState(true)
  const [category, setCategory] = useState('Stringing')
  const [description, setDescription] = useState('')
  const [dueDate, setDueDate] = useState(todayISO())
  const [selectedService, setSelectedService] = useState(null)
  const [reviewNote, setReviewNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    const [roster, charges] = await Promise.all([
      supabase.rpc('get_my_coach_billing_players'),
      supabase.from('coach_service_charges').select('*').order('created_at', { ascending: false }).limit(200),
    ])
    if (roster.error) { setError(roster.error.message); return }
    if (charges.error) { setError(charges.error.message); return }
    setPlayers(roster.data || [])
    setServices(charges.data || [])
  }, [])
  useEffect(() => { reload() }, [reload])

  const openMonthly = player => {
    setMode('monthly'); setPlayerId(player?.player_user_id || players[0]?.player_user_id || '')
    setAmount(player?.amount == null ? '' : String(player.amount)); setDueDay(String(player?.monthly_due_day || 1))
    setActive(player?.active !== false); setError('')
  }
  const openService = () => {
    setMode('service'); setPlayerId(players[0]?.player_user_id || ''); setAmount(''); setDescription('')
    setCategory('Stringing'); setDueDate(todayISO()); setError('')
  }
  const save = async () => {
    if (busy) return
    const value = Number(amount)
    if (!playerId || !Number.isFinite(value) || value <= 0 || value > 1000000 || Math.round(value*100) !== value*100) {
      setError('Select a player and enter a valid amount.'); return
    }
    if (mode === 'monthly' && !(Number(dueDay) >= 1 && Number(dueDay) <= 31)) { setError('Due day must be between 1 and 31.'); return }
    if (mode === 'service' && (!description.trim() || description.trim().length > 160 || !dueDate)) { setError('Enter the service description and due date.'); return }
    setBusy(true); setError('')
    const result = mode === 'monthly'
      ? await supabase.rpc('coach_save_shared_fee_plan', { p_player_id: playerId, p_amount: value, p_due_day: Number(dueDay), p_active: active })
      : await supabase.rpc('coach_create_service_charge', { p_player_id: playerId, p_category: category, p_description: description.trim(), p_amount: value, p_due_date: dueDate })
    setBusy(false)
    if (result.error) { setError(result.error.message); return }
    setMode(null); await reload(); await onChanged?.()
  }
  const review = async decision => {
    if (!selectedService || busy) return
    if (decision === 'correction_requested' && !reviewNote.trim()) { setError('Enter a correction reason.'); return }
    setBusy(true); setError('')
    const { error: reviewError } = await supabase.rpc('coach_review_service_payment', {
      p_charge_id: selectedService.id, p_decision: decision, p_note: reviewNote.trim() || null,
    })
    setBusy(false)
    if (reviewError) { setError(reviewError.message); return }
    setSelectedService(null); setReviewNote(''); await reload(); await onChanged?.()
  }
  const cancel = async service => {
    if (!window.confirm(`Cancel unpaid ${service.description} (${fmt(service.amount)})?`)) return
    setBusy(true); setError('')
    const { error: cancelError } = await supabase.rpc('coach_cancel_unpaid_service', { p_charge_id: service.id })
    setBusy(false)
    if (cancelError) { setError(cancelError.message); return }
    await reload(); await onChanged?.()
  }
  const viewReceipt = async service => {
    const tab = window.open('about:blank', '_blank')
    if (tab) tab.opener = null
    const { data, error: loadError } = await supabase.storage.from('shuttletrack-payment-receipts').createSignedUrl(service.receipt_path, 120)
    if (loadError || !data?.signedUrl) { tab?.close(); setError(loadError?.message || 'Cannot open receipt'); return }
    if (tab) tab.location.replace(data.signedUrl)
    else window.location.assign(data.signedUrl)
  }
  const playerName = id => players.find(player => player.player_user_id === id)?.player_name || 'Player'
  return <>
    <div className={styles.card} style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div><strong>Manage Player Charges</strong><p style={muted}>Monthly coaching fees share one plan with the player. One-time services are billed separately.</p></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className={styles.btnOutline} onClick={() => openMonthly(null)} disabled={!players.length}>Set Monthly Fee</button>
          <button type="button" className={styles.btnPrimary} onClick={openService} disabled={!players.length}>+ One-Time Service</button>
        </div>
      </div>
      {players.length === 0 && <p style={muted}>No accepted players found. Connect with a player first.</p>}
      {players.map(player => <div key={player.player_user_id} style={{ borderTop: '1px solid var(--line, #DDE3EF)', padding: '12px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div><strong>{player.player_name}</strong><div style={muted}>{player.plan_id ? `${fmt(player.amount)} / ${player.billing_type === 'monthly' ? 'month' : 'session'} · ${player.active ? 'Active' : 'Paused'}` : 'No coaching fee configured'}</div></div>
        <button className={styles.btnOutline} type="button" onClick={() => openMonthly(player)}>{player.plan_id ? 'Edit Monthly Fee' : 'Create Monthly Fee'}</button>
      </div>)}
    </div>
    <div className={styles.card} style={{ marginBottom: 16 }}>
      <strong>One-Time Service Charges ({services.length})</strong>
      <p style={muted}>Stringing, equipment, shuttlecocks, extra training and other services.</p>
      {services.length === 0 && <p style={muted}>No service charges yet.</p>}
      {services.map(service => <div key={service.id} style={{ borderTop: '1px solid var(--line, #DDE3EF)', padding: '12px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 170 }}><strong>{service.description}</strong><div style={muted}>{playerName(service.player_user_id)} · {service.category} · Due {service.due_date}</div><div style={muted}>{service.status === 'unpaid' ? 'Unpaid' : service.verification_status === 'confirmed' ? 'Confirmed' : service.verification_status === 'correction_requested' ? 'Correction requested' : 'Awaiting review'}</div></div>
        <strong>{fmt(service.amount)}</strong>
        {service.status === 'unpaid' ? <button type="button" disabled={busy} className={styles.btnOutline} onClick={() => cancel(service)}>Cancel Charge</button>
          : <button type="button" className={styles.btnOutline} onClick={() => { setSelectedService(service); setReviewNote(''); setError('') }}>View / Review</button>}
      </div>)}
    </div>
    {!!error && !mode && !selectedService && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
    {mode && <div className={styles.modalOverlay} onClick={e => { if (e.target === e.currentTarget && !busy) setMode(null) }}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Create coach charge" style={{ width: 'min(94vw, 620px)', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className={styles.modalHead}><div className={styles.modalTitle}>{mode === 'monthly' ? 'Monthly Coaching Fee' : 'Create One-Time Service Charge'}</div><button type="button" className={styles.modalClose} onClick={() => setMode(null)}>✕</button></div>
        <div className={styles.formRow}><label className={styles.formLabel}>Assigned player</label><select className={styles.formSelect} value={playerId} onChange={e => { const id=e.target.value; setPlayerId(id); if (mode==='monthly') { const p=players.find(x=>x.player_user_id===id); setAmount(p?.amount == null ? '' : String(p.amount)); setDueDay(String(p?.monthly_due_day||1)); setActive(p?.active!==false) } }}>
          {players.map(player => <option value={player.player_user_id} key={player.player_user_id}>{player.player_name}</option>)}
        </select></div>
        {mode === 'service' && <><div className={styles.formRow}><label className={styles.formLabel}>Service type</label><select className={styles.formSelect} value={category} onChange={e => setCategory(e.target.value)}>{categoryOptions.map(option => <option key={option}>{option}</option>)}</select></div><div className={styles.formRow}><label className={styles.formLabel}>Description</label><input className={styles.formInput} maxLength={160} value={description} onChange={e => setDescription(e.target.value)} placeholder="e.g. Exbolt 66 racket stringing" /></div></>}
        <div className={styles.formRow}><label className={styles.formLabel}>Amount (RM)</label><input type="number" min="0.01" max="1000000" step="0.01" className={styles.formInput} value={amount} onChange={e => setAmount(e.target.value)} /></div>
        {mode === 'monthly' ? <><div className={styles.formRow}><label className={styles.formLabel}>Due day of each month</label><input type="number" min="1" max="31" className={styles.formInput} value={dueDay} onChange={e => setDueDay(e.target.value)} /></div><label style={{ display: 'flex', gap: 9, alignItems: 'center' }}><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} /> Active plan</label><p style={muted}>One plan per coach and player. Existing paid or already-issued current-month charges are preserved. Changes apply to newly generated charges.</p></>
        : <div className={styles.formRow}><label className={styles.formLabel}>Due date</label><input type="date" className={styles.formInput} value={dueDate} onChange={e => setDueDate(e.target.value)} /></div>}
        {!!error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 9, marginTop: 14 }}><button type="button" className={styles.btnOutline} disabled={busy} onClick={() => setMode(null)}>Cancel</button><button type="button" className={styles.btnPrimary} disabled={busy} onClick={save}>{busy ? 'Saving…' : mode === 'monthly' ? 'Save Shared Monthly Fee' : 'Send Payment Request'}</button></div>
      </div>
    </div>}
    {selectedService && <div className={styles.modalOverlay} onClick={e => { if (e.target === e.currentTarget && !busy) setSelectedService(null) }}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Service payment details" style={{ width: 'min(94vw, 620px)', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className={styles.modalHead}><div className={styles.modalTitle}>Service Payment Details</div><button type="button" className={styles.modalClose} onClick={() => setSelectedService(null)}>✕</button></div>
        <p><strong>Player:</strong> {playerName(selectedService.player_user_id)}</p><p><strong>Service:</strong> {selectedService.description} ({selectedService.category})</p>
        <p><strong>Amount:</strong> {fmt(selectedService.amount)} · <strong>Paid:</strong> {selectedService.paid_at ? new Date(selectedService.paid_at).toLocaleString('en-MY') : 'No'}</p>
        <p><strong>Method:</strong> {selectedService.payment_method || '—'} · <strong>Note:</strong> {selectedService.payment_note || '—'}</p>
        <p style={muted}>Status: {selectedService.verification_status || 'Unpaid'}</p>
        {selectedService.receipt_path ? <button className={styles.btnOutline} type="button" onClick={() => viewReceipt(selectedService)}>View Receipt / PDF</button> : <p style={muted}>No receipt uploaded.</p>}
        {selectedService.verification_status === 'pending' && <><div className={styles.formRow} style={{ marginTop: 15 }}><label className={styles.formLabel}>Correction reason (required only for corrections)</label><textarea className={styles.formInput} maxLength={500} rows={3} value={reviewNote} onChange={e => setReviewNote(e.target.value)} placeholder="Tell the player what to correct" /></div><div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}><button type="button" className={styles.btnOutline} disabled={busy} onClick={() => review('correction_requested')}>Request Correction</button><button type="button" className={styles.btnPrimary} disabled={busy} onClick={() => review('confirmed')}>Confirm Received</button></div></>}
        {!!error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
      </div>
    </div>}
  </>
}