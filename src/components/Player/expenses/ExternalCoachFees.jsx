import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import styles from '../../Layout/Pages.module.css'

const colors = { text:'var(--text, #0D1B3E)', muted:'var(--text-muted, #8892A4)', line:'var(--line, #E4E9F1)' }
const bucket = 'shuttletrack-payment-receipts'
const money = n => `RM ${Number(n || 0).toFixed(2)}`
const today = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(new Date())
  const value = type => parts.find(p=>p.type===type)?.value || ''
  return `${value('year')}-${value('month')}-${value('day')}`
}
const allowedTypes = ['image/jpeg','image/png','image/webp','application/pdf']

export default function ExternalCoachFees({ userId, onPaymentRecorded, addRequest = 0 }) {
  const [plans,setPlans] = useState([])
  const [payments,setPayments] = useState([])
  const [showForm,setShowForm] = useState(false)
  const [editingId,setEditingId] = useState(null)
  const [form,setForm] = useState({ coach_name:'',amount:'',monthly_due_day:'1',active:true })
  const [paying,setPaying] = useState(null)
  const [method,setMethod] = useState('Bank Transfer')
  const [note,setNote] = useState('')
  const [receipt,setReceipt] = useState(null)
  const [details,setDetails] = useState(null)
  const [detailsReceipt,setDetailsReceipt] = useState(null)
  const [showHistory,setShowHistory] = useState(false)
  const [busy,setBusy] = useState(false)
  const [loading,setLoading] = useState(false)
  const [error,setError] = useState('')

  const refresh = useCallback(async () => {
    if (!userId) return
    setLoading(true)
    try {
      const sync = await supabase.rpc('sync_my_external_coaching_fees')
      if (sync.error) throw sync.error
      const [a,b] = await Promise.all([
        supabase.from('external_coaching_fee_plans').select('*').eq('user_id',userId).order('created_at'),
        supabase.from('external_coaching_fee_payments').select('*').eq('user_id',userId).order('due_date',{ascending:false}).limit(250)
      ])
      if (a.error) throw a.error
      if (b.error) throw b.error
      setPlans(a.data || [])
      setPayments(b.data || [])
    } catch (e) { setError(e.message || 'Cannot load external coaching fees. Run the new SQL migration.') }
    finally { setLoading(false) }
  },[userId])
  useEffect(() => { refresh() },[refresh])

  const edit = plan => {
    setEditingId(plan?.id || null)
    setForm({coach_name:plan?.coach_name || '',amount:plan?.amount == null ? '' : String(plan.amount),
      monthly_due_day:String(plan?.monthly_due_day || 1),active:plan?.active !== false})
    setError('')
    setShowForm(true)
  }
  // The header action opens the form even while the empty card is hidden.
  useEffect(() => {
    if (addRequest > 0) {
      setEditingId(null)
      setForm({ coach_name:'', amount:'', monthly_due_day:'1', active:true })
      setError('')
      setShowForm(true)
    }
  }, [addRequest])

  const save = async () => {
    if (busy) return
    const amount = Number(form.amount)
    if (!form.coach_name.trim() || form.coach_name.trim().length > 120 ||
        !Number.isFinite(amount) || amount<=0 || amount>1000000 || Math.round(amount*100)!==amount*100 ||
        !Number.isInteger(Number(form.monthly_due_day)) || Number(form.monthly_due_day)<1 || Number(form.monthly_due_day)>31) {
      setError('Enter a coach name, valid monthly amount and due day (1–31).')
      return
    }
    setBusy(true);setError('')
    const res = await supabase.rpc('save_my_external_coaching_plan',{
      p_plan_id:editingId,p_coach_name:form.coach_name.trim(),p_amount:amount,
      p_due_day:Number(form.monthly_due_day),p_active:form.active
    })
    setBusy(false)
    if (res.error) {setError(res.error.message);return}
    setShowForm(false)
    await refresh()
  }
  const upload = async (payment, file) => {
    if (!file) return null
    if (!allowedTypes.includes(file.type) || file.size > 5*1024*1024) throw new Error('Receipt must be JPG, PNG, WebP or PDF, up to 5 MB.')
    const ext = file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg'
    const path = `${userId}/external-coaching/${payment.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
    const put = await supabase.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false})
    if (put.error) throw put.error
    const result = await supabase.rpc('save_my_external_coaching_receipt',{
      p_payment_id:payment.id,p_receipt_path:path,p_receipt_name:file.name,p_receipt_type:file.type
    })
    if (result.error) {await supabase.storage.from(bucket).remove([path]);throw result.error}
    return path
  }
  const pay = async () => {
    if (!paying || busy) return
    setBusy(true);setError('')
    try {
      const res = await supabase.rpc('mark_my_external_coaching_fee_paid',{
        p_payment_id:paying.id,p_payment_method:method,p_payment_note:note.trim() || null
      })
      if (res.error) throw res.error
      if (receipt) {
        try {await upload(paying,receipt)}
        catch(e) {setError(`Payment saved but receipt failed: ${e.message}. Add it through history.`)}
      }
      setPaying(null);setReceipt(null)
      await refresh()
      await onPaymentRecorded?.()
    } catch(e) {setError(e.message || 'Payment could not be saved.')}
    finally {setBusy(false)}
  }
  const saveDetailsReceipt = async () => {
    if (!detailsReceipt || !details || busy) return
    setBusy(true);setError('')
    try {
      const path = await upload(details,detailsReceipt)
      setDetails({...details,receipt_path:path,receipt_name:detailsReceipt.name,receipt_type:detailsReceipt.type})
      setDetailsReceipt(null)
      await refresh()
    } catch(e) {setError(e.message)}
    finally {setBusy(false)}
  }
  const viewReceipt = async path => {
    const tab=window.open('about:blank','_blank')
    if (tab) tab.opener=null
    try {
      const r=await supabase.storage.from(bucket).createSignedUrl(path,120)
      if (r.error || !r.data?.signedUrl) throw r.error || new Error('Receipt unavailable')
      if (tab) tab.location.replace(r.data.signedUrl)
      else window.location.assign(r.data.signedUrl)
    } catch(e) {if(tab)tab.close();setError(e.message)}
  }
  const names = new Map(plans.map(p=>[p.id,p.coach_name]))
  const unpaid = payments.filter(p=>p.status==='unpaid' && p.period_key<=today().slice(0,7))
    .sort((a,b)=>a.due_date.localeCompare(b.due_date))
  const paid = payments.filter(p=>p.status==='paid').sort((a,b)=>String(b.paid_at).localeCompare(String(a.paid_at)))
  const close = () => {setShowForm(false);setPaying(null);setDetails(null);setError('')}
  return <>
    {plans.length > 0 && <div className={styles.card} id="external-coaching-fees">
      <div style={{display:'flex',alignItems:'start',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}>
        <div>
          <div className={styles.cardTitle}>External Coach Fees</div>
          <div style={{fontSize:12,color:colors.muted}}>For coaches outside ShuttleTrack · Self-recorded, no coach verification.</div>
        </div>

      </div>
      {loading && <p style={{fontSize:12,color:colors.muted}}>Loading external coaching fees...</p>}
      {error && <p role="alert" style={{fontSize:12,color:'#B91C1C'}}>{error}</p>}
      {plans.length>0 && <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:12}}>
        {plans.map(p=><div key={p.id} style={{border:`1px solid ${colors.line}`,borderRadius:10,padding:12,flex:'1 1 200px'}}>
          <div style={{fontWeight:700,fontSize:13,color:colors.text}}>{p.coach_name}</div>
          <div style={{fontSize:12,color:colors.muted,margin:'5px 0'}}>{money(p.amount)} / month · Day {p.monthly_due_day} · {p.active?'Active':'Paused'}</div>
          <button type="button" className={styles.btnOutline} onClick={()=>edit(p)}>Edit / Pause</button>
        </div>)}
      </div>}
      {unpaid.length>0 && <div style={{marginTop:14}}>
        <strong style={{fontSize:13}}>External Coaching Payments ({unpaid.length}) · {money(unpaid.reduce((a,p)=>a+Number(p.amount),0))} outstanding</strong>
        {unpaid.map(p=><div key={p.id} style={{borderTop:`1px solid ${colors.line}`,padding:'10px 0',display:'flex',gap:10,alignItems:'center',justifyContent:'space-between',flexWrap:'wrap'}}>
          <div style={{fontSize:12}}><strong>{names.get(p.plan_id)||'External coach'}</strong><div style={{color:colors.muted}}>Due {p.due_date} · {p.period_key} {p.due_date<today()?'· Overdue':''}</div></div>
          <strong style={{fontSize:13}}>{money(p.amount)}</strong>
          <button type="button" className={styles.btnPrimary} onClick={()=>{setPaying(p);setMethod('Bank Transfer');setNote('');setReceipt(null);setError('')}}>Mark as Paid</button>
        </div>)}
      </div>}
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,marginTop:14}}>
        <strong style={{fontSize:13}}>External Coach Payment History ({paid.length})</strong>
        <button type="button" className={styles.btnOutline} onClick={()=>setShowHistory(s=>!s)}>{showHistory?'Hide History':'View History'}</button>
      </div>
      {showHistory && <div style={{marginTop:8}}>{paid.length===0?<p style={{fontSize:12,color:colors.muted}}>No paid records yet.</p>:paid.map(p=><div key={p.id} style={{padding:'10px 0',borderTop:`1px solid ${colors.line}`,display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
        <div style={{fontSize:12}}><strong>{names.get(p.plan_id)||'External coach'}</strong><div style={{color:colors.muted}}>Paid {p.paid_at?new Date(p.paid_at).toLocaleDateString('en-MY'):'—'} · {p.period_key}</div></div>
        <div style={{display:'flex',alignItems:'center',gap:8}}><strong style={{fontSize:13}}>{money(p.amount)}</strong><button type="button" className={styles.btnOutline} onClick={()=>{setDetails(p);setDetailsReceipt(null);setError('')}}>View Details</button></div>
      </div>)}</div>}
      <div style={{fontSize:11,color:colors.muted,marginTop:8}}>One monthly record per external coach. Changes to a fee apply to future months; existing charges and paid history remain unchanged.</div>
    </div>}
    {showForm && <div className={styles.modalOverlay} onClick={e=>{if(e.target===e.currentTarget&&!busy)close()}}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="External coaching fee" style={{width:'min(94vw,520px)',maxHeight:'90vh',overflowY:'auto'}}>
        <div className={styles.modalHead}><div className={styles.modalTitle}>{editingId?'Edit':'Add'} External Coach</div><button type="button" className={styles.modalClose} onClick={close}>✕</button></div>
        <p style={{fontSize:12,color:colors.muted}}>For personal tracking only. This coach will not receive any notification or verification request.</p>
        <div className={styles.formRow}><label className={styles.formLabel}>Coach name</label><input className={styles.formInput} maxLength={120} value={form.coach_name} onChange={e=>setForm(f=>({...f,coach_name:e.target.value}))} placeholder="External coach name" /></div>
        <div className={styles.formRow}><label className={styles.formLabel}>Monthly amount (RM)</label><input className={styles.formInput} type="number" step="0.01" min="0.01" value={form.amount} onChange={e=>setForm(f=>({...f,amount:e.target.value}))}/></div>
        <div className={styles.formRow}><label className={styles.formLabel}>Payment day of month</label><input className={styles.formInput} type="number" min="1" max="31" value={form.monthly_due_day} onChange={e=>setForm(f=>({...f,monthly_due_day:e.target.value}))}/><small>Months with fewer days use the last day.</small></div>
        <label style={{display:'flex',gap:8,alignItems:'center',fontSize:13,margin:'10px 0'}}><input type="checkbox" checked={form.active} onChange={e=>setForm(f=>({...f,active:e.target.checked}))}/> Active monthly plan</label>
        {error && <p role="alert" style={{color:'#B91C1C',fontSize:12}}>{error}</p>}
        <div style={{display:'flex',justifyContent:'end',gap:8}}><button type="button" className={styles.btnOutline} onClick={close}>Cancel</button><button type="button" className={styles.btnPrimary} disabled={busy} onClick={save}>{busy?'Saving...':'Save Plan'}</button></div>
      </div>
    </div>}
    {paying && <div className={styles.modalOverlay} onClick={e=>{if(e.target===e.currentTarget&&!busy)close()}}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Pay external coach" style={{width:'min(94vw,520px)'}}>
        <div className={styles.modalHead}><div className={styles.modalTitle}>Record External Coaching Payment</div><button type="button" className={styles.modalClose} onClick={close}>✕</button></div>
        <p style={{fontSize:13}}>{names.get(paying.plan_id)} · {money(paying.amount)} · Due {paying.due_date}</p>
        <p style={{fontSize:12,color:colors.muted}}>This is a personal record. It does not transfer money or verify receipt with the external coach.</p>
        <div className={styles.formRow}><label className={styles.formLabel}>Payment method</label><select className={styles.formSelect} value={method} onChange={e=>setMethod(e.target.value)}>{['Cash','DuitNow','Bank Transfer','E-wallet','Other'].map(x=><option key={x}>{x}</option>)}</select></div>
        <div className={styles.formRow}><label className={styles.formLabel}>Payment note (optional)</label><textarea className={styles.formInput} rows={2} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} /></div>
        <div className={styles.formRow}><label className={styles.formLabel}>Receipt (optional, max 5 MB, image/PDF)</label><input className={styles.formInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setReceipt(e.target.files?.[0]||null)}/></div>
        {error && <p role="alert" style={{color:'#B91C1C',fontSize:12}}>{error}</p>}
        <div style={{display:'flex',justifyContent:'end',gap:8}}><button type="button" className={styles.btnOutline} onClick={close}>Cancel</button><button type="button" className={styles.btnPrimary} disabled={busy} onClick={pay}>{busy?'Saving...':'Mark as Paid'}</button></div>
      </div>
    </div>}
    {details && <div className={styles.modalOverlay} onClick={e=>{if(e.target===e.currentTarget&&!busy)close()}}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="External coaching payment history" style={{width:'min(94vw,620px)',maxHeight:'90vh',overflowY:'auto'}}>
        <div className={styles.modalHead}><div className={styles.modalTitle}>External Coach Payment Details</div><button type="button" className={styles.modalClose} onClick={close}>✕</button></div>
        <div style={{fontSize:13,lineHeight:1.9}}><div><strong>Coach:</strong> {names.get(details.plan_id)}</div><div><strong>Amount:</strong> {money(details.amount)}</div><div><strong>Billing month:</strong> {details.period_key}</div><div><strong>Due:</strong> {details.due_date}</div><div><strong>Paid:</strong> {details.paid_at?new Date(details.paid_at).toLocaleString('en-MY'):'—'}</div><div><strong>Method:</strong> {details.payment_method}</div><div><strong>Status:</strong> Self-recorded (not coach-verified)</div>{details.payment_note && <div><strong>Note:</strong> {details.payment_note}</div>}</div>
        <div style={{borderTop:`1px solid ${colors.line}`,paddingTop:12,marginTop:12}}><strong style={{fontSize:13}}>Payment receipt</strong>
          <div style={{margin:'10px 0'}}>{details.receipt_path?<button type="button" className={styles.btnOutline} onClick={()=>viewReceipt(details.receipt_path)}>View Receipt</button>:<span style={{fontSize:12,color:colors.muted}}>No receipt uploaded yet.</span>}</div>
          <input className={styles.formInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setDetailsReceipt(e.target.files?.[0]||null)}/>
          {detailsReceipt && <button type="button" style={{marginTop:10}} className={styles.btnPrimary} disabled={busy} onClick={saveDetailsReceipt}>{busy?'Uploading...':'Save Receipt'}</button>}
        </div>
        {error && <p role="alert" style={{fontSize:12,color:'#B91C1C'}}>{error}</p>}
      </div>
    </div>}
  </>
}