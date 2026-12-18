import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import NotificationBell from '../Notifications/NotificationBell'


const ui = {panel:{background:'var(--card-bg, #fff)',border:'1px solid var(--border-color,#e1e7f0)',borderRadius:16,padding:16},button:{border:'1px solid #cdd6e8',borderRadius:9,padding:'9px 13px',background:'transparent',color:'inherit',cursor:'pointer'},input:{width:'100%',padding:'11px 12px',borderRadius:10,border:'1px solid #cdd6e8',background:'var(--card-bg,#fff)',color:'inherit',boxSizing:'border-box'}}
const inviting = {partner:'Player / partner invitation',coach:'Coach connection invitation',club:'Club invitation',group_expense:'Group expense invitation'}
const routeFor = (kind,mode) => kind==='group_expense'?'/expenses':kind==='coach'?(mode==='coach'?'/coach/players':'/players'):'/players'
const moneyDate = value => value ? new Date(value).toLocaleString('en-MY',{dateStyle:'medium',timeStyle:'short'}) : ''
const groupExpenseMarker = text => {
 const found=String(text||'').match(/\[\[st-group-expense:([0-9a-f-]{36}):([0-9a-f-]{36})\]\]/i)
 return found?{expenseId:found[1],participantId:found[2]}:null
}
const groupExpenseBody = text => String(text||'').replace(/\n?\[\[st-group-expense:[0-9a-f-]{36}:[0-9a-f-]{36}\]\]/ig,'').trim()
const groupUpdateMarker = text => /\[\[st-group-update:[0-9a-f-]{36}:[0-9a-f-]{36}:(?:accept|decline|paid|confirmed|correction):[a-z0-9-]+\]\]/i.test(String(text||''))
const groupUpdateBody = text => String(text||'').replace(/\n?\[\[st-group-update:[0-9a-f-]{36}:[0-9a-f-]{36}:(?:accept|decline|paid|confirmed|correction):[a-z0-9-]+\]\]/ig,'').trim()
const clubInviteMarker = text => {
 const found=String(text||'').match(/\[\[st-club-invite:([0-9a-f-]{36}):([0-9a-f-]{36})\]\]/i)
 return found?{clubId:found[1],membershipId:found[2]}:null
}
const clubUpdateMarker = text => /\[\[st-club-update:[0-9a-f-]{36}:[0-9a-f-]{36}:(?:accept|decline)\]\]/i.test(String(text||''))
const clubChatBody = text => String(text||'').replace(/\n?\[\[st-club-(?:invite:[0-9a-f-]{36}:[0-9a-f-]{36}|update:[0-9a-f-]{36}:[0-9a-f-]{36}:(?:accept|decline))\]\]/ig,'').trim()




export default function Messages() {
 const {user,profile} = useAuth()
 const navigate=useNavigate(), location=useLocation()
 const mode=location.pathname.startsWith('/coach')?'coach':'player'
 const [conversations,setConversations]=useState([])
 const [unreadCounts,setUnreadCounts]=useState({})
 const [userProfiles,setUserProfiles]=useState({})
 const [profileOpen,setProfileOpen]=useState(null)
 const [profileDetails,setProfileDetails]=useState(null)
 const [profileLoading,setProfileLoading]=useState(false)
 const [profileError,setProfileError]=useState('')
 const [profileTab,setProfileTab]=useState('player')
 const [selected,setSelected]=useState(null)
 const [partnerRequests,setPartnerRequests]=useState([])
 const [respondingPartnerId,setRespondingPartnerId]=useState(null)
 const [clubInvitations,setClubInvitations]=useState([])
 const [respondingClubId,setRespondingClubId]=useState(null)
 const [groupExpenseRequests,setGroupExpenseRequests]=useState([])
 const [respondingGroupId,setRespondingGroupId]=useState(null)
 const [messages,setMessages]=useState([])
 const [search,setSearch]=useState('')
 const [searchResults,setSearchResults]=useState([])
 const [roleFilter,setRoleFilter]=useState('all')
 const [directoryLoading,setDirectoryLoading]=useState(false)
 const [directoryOffset,setDirectoryOffset]=useState(0)
 const [directoryHasMore,setDirectoryHasMore]=useState(false)
 const [directoryRefresh,setDirectoryRefresh]=useState(0)
 const [myChatCode,setMyChatCode]=useState('')
 const [chatIdCopied,setChatIdCopied]=useState(false)
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState(false)
 const [body,setBody]=useState('')
 const [error,setError]=useState('')
 const [inviteKind,setInviteKind]=useState('')
 const [managedClubs,setManagedClubs]=useState([])
 const [inviteClubId,setInviteClubId]=useState('')
 const [selectedCoachEligible,setSelectedCoachEligible]=useState(false)
 const [checkingCoachEligibility,setCheckingCoachEligibility]=useState(false)
 // An account may have a Coach role without an approved public coach profile.
 // Only offer a coach connection to a selected, verified public coach.
 useEffect(()=>{
  let active=true
  setInviteKind('')
  setSelectedCoachEligible(false)
  const otherId=selected?.otherId
  if(!otherId || mode!=='player'){
   setCheckingCoachEligibility(false)
   return ()=>{active=false}
  }
  setCheckingCoachEligibility(true)
  ;(async()=>{
   const {data,error:e}=await supabase.from('coach_profiles')
    .select('user_id,verification_status,profile_public')
    .eq('user_id',otherId).maybeSingle()
   if(!active)return
   if(e)console.warn('Could not verify selected coach role:',e)
   setSelectedCoachEligible(!e && data?.verification_status==='verified' && data?.profile_public!==false)
   setCheckingCoachEligibility(false)
  })().catch(e=>{
   if(active){console.warn('Coach eligibility lookup failed:',e);setSelectedCoachEligible(false);setCheckingCoachEligibility(false)}
  })
  return ()=>{active=false}
 },[selected?.otherId,mode])
 const endRef=useRef(null)
 const userId=user?.id
 const refreshManagedClubs=useCallback(async()=>{
  if(!userId){setManagedClubs([]);return []}
  const [owned,managed]=await Promise.all([
   supabase.from('clubs').select('id,name,short_name,owner_id').eq('owner_id',userId),
   supabase.from('club_members').select('club_id').eq('user_id',userId).eq('status','accepted').eq('member_role','manager')
  ])
  if(owned.error)throw owned.error
  if(managed.error)throw managed.error
  const ownedRows=owned.data||[]
  const otherIds=[...new Set((managed.data||[]).map(m=>m.club_id))].filter(id=>!ownedRows.some(c=>c.id===id))
  let otherRows=[]
  if(otherIds.length){
   const {data,error:e}=await supabase.from('clubs').select('id,name,short_name,owner_id').in('id',otherIds)
   if(e)throw e
   otherRows=data||[]
  }
  const list=[...ownedRows,...otherRows]
  setManagedClubs(list)
  setInviteClubId(current=>list.some(c=>c.id===current)?current:(list[0]?.id||''))
  return list
 },[userId])
 useEffect(()=>{if(!userId)return;refreshManagedClubs().catch(e=>console.warn('Could not load clubs for invitations:',e))},[userId,refreshManagedClubs])
 const displayName=profile?.display_name||user?.user_metadata?.display_name||'You'
 const avatarFor=id=>userProfiles[id]?.avatar_url||''
 const initials=name=>(name||'?').split(/\s+/).slice(0,2).map(p=>p[0]||'').join('').toUpperCase()
 const avatar=(id,name,size=36)=> <span aria-hidden="true" style={{width:size,height:size,borderRadius:'50%',background:'#e6edfb',color:'#234783',display:'inline-flex',position:'relative',alignItems:'center',justifyContent:'center',flexShrink:0,overflow:'hidden',fontSize:size*.33,fontWeight:700}}><span>{initials(name)}</span>{avatarFor(id)&&<img src={avatarFor(id)} alt="" style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover'}} onError={e=>{e.currentTarget.style.display='none'}}/>}</span>
 const fetchUnread=useCallback(async()=>{
  if(!userId)return
  const {data,error:e}=await supabase.rpc('st_dm_unread_counts')
  if(e)throw e
  setUnreadCounts(Object.fromEntries((data||[]).map(x=>[x.conversation_id,Number(x.unread_count)||0])))
 },[userId])
 const fetchedProfilesRef=useRef(new Set())
 const userProfilesRef=useRef({})
 const fetchProfiles=useCallback(async(ids)=>{
  const unique=[...new Set((ids||[]).filter(Boolean))].filter(id=>!fetchedProfilesRef.current.has(id))
  if(!unique.length)return
  const {data,error:e}=await supabase.rpc('st_chat_public_profiles',{p_user_ids:unique})
  if(e)throw e
  unique.forEach(id=>fetchedProfilesRef.current.add(id))
  const incomingProfiles=Object.fromEntries((data||[]).map(x=>[x.user_id,x]))
  userProfilesRef.current={...userProfilesRef.current,...incomingProfiles}
  setUserProfiles(prev=>({...prev,...incomingProfiles}))
 },[])
 const profileFor=(id,fallbackName='',fallbackRole='',fallbackCode='')=>({user_id:id,display_name:userProfiles[id]?.display_name||fallbackName||'ShuttleTrack user',user_role:userProfiles[id]?.user_role||fallbackRole||'User',chat_code:userProfiles[id]?.chat_code||fallbackCode||'',avatar_url:avatarFor(id)})

 // Same public player/coach tabs and information structure used in Clubs > View profile.
 // Public-profile flags are checked before any role-specific information is displayed.
 useEffect(()=>{
  const otherId=profileOpen?.user_id
  if(!otherId){setProfileDetails(null);setProfileError('');setProfileLoading(false);return undefined}
  let active=true
  setProfileDetails(null);setProfileError('');setProfileLoading(true)
  const load=async()=>{
   const [playerResult,coachResult,publicResult,setupResult]=await Promise.all([
    supabase.from('player_profiles').select('*').eq('user_id',otherId).maybeSingle(),
    supabase.from('coach_profiles').select('*').eq('user_id',otherId).maybeSingle(),
    supabase.from('public_players').select('*').eq('user_id',otherId).maybeSingle(),
    supabase.rpc('get_public_player_setup_directory')
   ])
   if(!active)return
   const player=playerResult.data?.profile_public===false?null:playerResult.data||null
   const coach=coachResult.data?.profile_public!==false && coachResult.data?.verification_status==='verified'?coachResult.data:null
   const publicPlayer=player?publicResult.data||null:null
   const playerSetup=player?(setupResult.data||[]).find(x=>String(x?.user_id||x?.player_user_id||'')===String(otherId))||null:null
      setProfileDetails({player,coach,publicPlayer,playerSetup})
   setProfileTab(player?'player':coach?'coach':'player')
   if(!player&&!coach&&(playerResult.error||coachResult.error))setProfileError('Unable to load the public profile. You can still send a message.')
   if(setupResult.error)console.warn('Public player setup not available in Messages:',setupResult.error)
   setProfileLoading(false)
  }
  load().catch(e=>{if(active){console.error('Failed to load chat profile:',e);setProfileError('Could not load the public profile.');setProfileLoading(false)}})
  return()=>{active=false}
 },[profileOpen?.user_id,profileOpen?.user_role])
 const publicTags=value=>Array.isArray(value)?value.filter(Boolean):String(value||'').split(',').map(x=>x.trim()).filter(Boolean)
 const firstSet=(...values)=>{const value=values.find(v=>v!==undefined&&v!==null&&String(v).trim()!==''&&String(v).trim()!=='—');return value===undefined?'Not set':value}
 const profileInfo=(label,value)=><div key={label} style={{minWidth:0}}><div style={{fontSize:11,color:'var(--text-muted,#8892A4)',marginBottom:3}}>{label}</div><div style={{fontSize:13,fontWeight:700,color:'var(--text,#0D1B3E)',overflowWrap:'anywhere'}}>{String(value)}</div></div>
 const visibleProfileRoles=[profileDetails?.player?'Player':null,profileDetails?.coach?'Coach':null].filter(Boolean).join(' · ')
 const experienceYears=(player,publicPlayer)=>{
  const fallback=Number(player?.experience_years??player?.years_experience??publicPlayer?.experience_years??publicPlayer?.years_experience??0)
  const dob=player?.date_of_birth||publicPlayer?.date_of_birth
  const started=player?.started_playing_age??publicPlayer?.started_playing_age
  if(dob&&started!==undefined&&started!==null&&String(started).trim()!==''){
   const d=new Date(dob), now=new Date()
   if(!Number.isNaN(d.getTime())){
    let age=now.getFullYear()-d.getFullYear()-(now.getMonth()<d.getMonth()||(now.getMonth()===d.getMonth()&&now.getDate()<d.getDate())?1:0)
    const startAge=Number(started)
    if(age>=0&&Number.isFinite(startAge)&&startAge>=0&&startAge<=age)return `${age-startAge} year(s)`
   }
  }
  return fallback>0?`${fallback} year(s)`:'Not set'
 }

 const fetchConversations=useCallback(async()=>{
  if(!userId)return
  const {data,error:e}=await supabase.from('st_direct_conversations').select('*').or(`user_low.eq.${userId},user_high.eq.${userId}`).order('last_message_at',{ascending:false}).limit(100)
  if(e)throw e
  const rows=data||[]
  // Each account can hide a conversation from Recent without deleting shared messages.
  // A message arriving after the hide timestamp makes it visible again automatically.
  const {data:hiddenRows,error:hiddenError}=await supabase.from('st_dm_recent_hidden')
   .select('conversation_id,hidden_at').eq('user_id',userId)
  if(hiddenError)throw hiddenError
  const hiddenById=new Map((hiddenRows||[]).map(r=>[r.conversation_id,r.hidden_at]))
  const visibleRows=rows.filter(r=>{
   const hiddenAt=hiddenById.get(r.id)
   return !hiddenAt || new Date(r.last_message_at||r.created_at).getTime()>new Date(hiddenAt).getTime()
  })
  const otherIds=[...new Set(visibleRows.map(r=>r.user_low===userId?r.user_high:r.user_low))]
  const [players,coaches]=await Promise.all([
   otherIds.length?supabase.from('player_profiles').select('user_id,display_name').in('user_id',otherIds):Promise.resolve({data:[]}),
   otherIds.length?supabase.from('coach_profiles').select('user_id,display_name').in('user_id',otherIds):Promise.resolve({data:[]})
  ])
  const names=new Map()
  const {data:chatCodes,error:codeError}=otherIds.length?await supabase.rpc('st_chat_codes_for_conversations',{p_user_ids:otherIds}):{data:[],error:null}
  if(codeError)throw codeError
  const codes=new Map((chatCodes||[]).map(c=>[c.user_id,c.chat_code]))
  ;[...(players.data||[]),...(coaches.data||[])].forEach(p=>{if(p.display_name)names.set(p.user_id,p.display_name)})
  setConversations(visibleRows.map(r=>({...r,otherId:r.user_low===userId?r.user_high:r.user_low,otherName:names.get(r.user_low===userId?r.user_high:r.user_low)||'ShuttleTrack user',otherCode:codes.get(r.user_low===userId?r.user_high:r.user_low)||''})))
 },[userId])
 const refreshPartnerRequests=useCallback(async()=>{
  if(!userId)return
  const {data,error:e}=await supabase.from('player_partner_requests')
   .select('id,requester_user_id,recipient_user_id,status,requester_name,recipient_name')
   .or(`requester_user_id.eq.${userId},recipient_user_id.eq.${userId}`)
  if(e)throw e
  setPartnerRequests(data||[])
 },[userId])
 const refreshGroupExpenseRequests=useCallback(async()=>{
  if(!userId)return
  const {data,error:e}=await supabase.from('group_expenses')
   .select('id,title,created_by,status,group_expense_participants(id,user_id,request_status,amount_owed)')
  if(e)throw e
  setGroupExpenseRequests(data||[])
 },[userId])
 const getGroupExpenseRequest=message=>{
  const marker=groupExpenseMarker(message?.body)
  const all=groupExpenseRequests.flatMap(expense=>
   (expense.group_expense_participants||[]).map(participant=>({expense,participant})))
  // A marker alone is not authority to accept an expense: verify that the
  // message sender really created it and the tagged participant is the chat peer.
  const expectedParticipantId=message.sender_id===userId?selected?.otherId:userId
  if(marker) return all.find(item=>String(item.expense.id)===marker.expenseId&&
   String(item.participant.id)===marker.participantId&&
   item.expense.created_by===message.sender_id&&
   item.participant.user_id===expectedParticipantId)||null
  // Legacy invitation cards without IDs are matched only when unambiguous.
  const possible=all.filter(({expense,participant})=>expense.created_by===message.sender_id &&
   participant.user_id===expectedParticipantId)
  return possible.length===1?possible[0]:null
 }
 const respondGroupExpenseInChat=async(link,accepted)=>{
  if(!link?.participant?.id || link.participant.user_id!==userId || respondingGroupId)return
  setRespondingGroupId(link.participant.id);setError('')
  try{
   if(link.participant.request_status!=='pending' || link.expense.status!=='active')
    throw new Error('This group expense invitation is no longer pending.')
   const {error:e}=await supabase.rpc('update_group_expense_payment',{
    p_participant_id:link.participant.id,p_action:accepted?'accept':'decline'
   })
   if(e)throw e
   // Inform the expense creator in this conversation. The payment RPC above
   // is authoritative and must not be repeated if the chat send fails.
   try {
    const action = accepted ? 'accepted' : 'declined'
    const token = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const marker = `[[st-group-update:${link.expense.id}:${link.participant.id}:${accepted?'accept':'decline'}:${token}]]`
    const text = `Group expense: ${link.expense.title}\n${profile?.display_name || 'A player'} ${action} the group expense request.\n${marker}`
    let conversationId = selected?.otherId === link.expense.created_by ? selected.id : null
    if (!conversationId) {
     const {data:opened,error:openError}=await supabase.rpc('st_open_dm',{p_other:link.expense.created_by})
     if(openError)throw openError
     conversationId = typeof opened === 'string' ? opened : opened?.id || opened?.conversation_id
    }
    if(!conversationId)throw new Error('Unable to open the expense creator chat.')
    const {error:sendError}=await supabase.rpc('st_send_dm',{
     p_conversation:conversationId,p_body:text,p_kind:'text',p_invite_type:null,p_reference:null
    })
    if(sendError)throw sendError
   }catch(chatError){
    console.warn('Group expense response saved but chat update failed:',chatError)
    setError(`Response saved in Expenses, but the chat update could not be delivered: ${chatError.message||'Unknown error'}`)
   }
   await refreshGroupExpenseRequests()
   await fetchConversations()
   await fetchUnread()
   if(selected?.id)await loadMessages(selected.id)
  }catch(e){setError(e.message||'Unable to respond to the group expense invitation.')}
  finally{setRespondingGroupId(null)}
 }
 const refreshClubInvitations=useCallback(async()=>{
  if(!userId)return
  // RLS should expose the recipient's membership and the manager's invitations.
  const {data:members,error:e}=await supabase.from('club_members')
   .select('id,club_id,user_id,status,request_type').eq('request_type','invite')
  if(e)throw e
  const clubIds=[...new Set((members||[]).map(x=>x.club_id))]
  const {data:clubsData,error:clubError}=clubIds.length?await supabase.from('clubs')
   .select('id,name,short_name,owner_id').in('id',clubIds):{data:[],error:null}
  if(clubError)throw clubError
  const byId=new Map((clubsData||[]).map(c=>[c.id,c]))
  setClubInvitations((members||[]).map(member=>({...member,club:byId.get(member.club_id)||null})))
 },[userId])
 const getClubInvitation=message=>{
  const marker=clubInviteMarker(message?.body)
  if(!marker)return null
  return clubInvitations.find(row=>String(row.id)===marker.membershipId &&
   String(row.club_id)===marker.clubId && row.club &&
   (row.club.owner_id===message.sender_id || message.sender_id===selected?.otherId || message.sender_id===userId) &&
   row.user_id===(message.sender_id===userId?selected?.otherId:userId))||null
 }
 const respondClubInChat=async(link,accepted)=>{
  if(!link?.id || !link.club || link.user_id!==userId || respondingClubId)return
  setRespondingClubId(link.id);setError('')
  try{
   if(link.status!=='pending')throw new Error('This club invitation is no longer pending.')
   if(accepted){
    const {data:otherClubs,error:otherError}=await supabase.from('club_members')
     .select('club_id').eq('user_id',userId).eq('status','accepted')
    if(otherError)throw otherError
    if((otherClubs||[]).some(row=>row.club_id!==link.club_id))
     throw new Error('You already belong to another club. Leave it before accepting this invitation.')
   }
   const {error:rpcError}=await supabase.rpc('respond_to_club_invitation',{
    p_membership_id:link.id,p_status:accepted?'accepted':'rejected'
   })
   if(rpcError)throw rpcError
   // Mirror the existing Clubs.jsx player-profile sync on acceptance.
   if(accepted){
    const {data:myProfile,error:readError}=await supabase.from('player_profiles')
     .select('id').eq('user_id',userId).maybeSingle()
    if(readError)console.warn('Club accepted, profile read unavailable:',readError)
    else if(myProfile?.id){
     const {error:updateError}=await supabase.from('player_profiles')
      .update({club:String(link.club.short_name||'').trim().toUpperCase()||null}).eq('id',myProfile.id)
     if(updateError)console.warn('Club accepted, profile synchronization failed:',updateError)
     else {window.dispatchEvent(new CustomEvent('club-membership-updated',{detail:{userId,club:link.club.short_name||''}}));window.dispatchEvent(new CustomEvent('profile-updated',{detail:{club:link.club.short_name||''}}))}
    }
   }
   // Existing Clubs notifications should remain independent of the chat response.
   const myName=profile?.display_name||user?.user_metadata?.display_name||'A player'
   const {error:noticeError}=await supabase.rpc('create_app_notification',{
    recipient_user_id:link.club.owner_id,
    notification_type:accepted?'club_invitation_accepted':'club_invitation_declined',
    notification_title:accepted?'Club invitation accepted':'Club invitation declined',
    notification_message:`${myName} ${accepted?'accepted':'declined'} the invitation to ${link.club.short_name||link.club.name}.`,
    notification_action_url:'/clubs'
   })
   if(noticeError)console.warn('Club invitation response saved but notification failed:',noticeError)
   try{
    const replyRecipient=selected?.otherId || link.club.owner_id
    const {data:opened,error:openError}=await supabase.rpc('st_open_dm',{p_other:replyRecipient})
    if(openError)throw openError
    const conversationId=typeof opened==='string'?opened:opened?.id||opened?.conversation_id
    if(!conversationId)throw new Error('Could not open the club manager chat.')
    const text=`${myName} ${accepted?'accepted':'declined'} the invitation to ${link.club.short_name||link.club.name}.\n[[st-club-update:${link.club_id}:${link.id}:${accepted?'accept':'decline'}]]`
    const {error:sendError}=await supabase.rpc('st_send_dm',{
     p_conversation:conversationId,p_body:text,p_kind:'text',p_invite_type:null,p_reference:null
    })
    if(sendError)throw sendError
   }catch(chatError){console.warn('Club response saved but chat failed:',chatError);setError(`Club invitation ${accepted?'accepted':'declined'}, but the chat update failed: ${chatError.message}`)}
   await refreshClubInvitations()
   await fetchConversations()
   await fetchUnread()
   if(selected?.id)await loadMessages(selected.id)
  }catch(e){setError(e.message||'Unable to respond to club invitation.')}
  finally{setRespondingClubId(null)}
 }
 const getPartnerRequest=(message)=>{
  if(message?.reference_id){
   const byReference=partnerRequests.find(p=>String(p.id)===String(message.reference_id))
   if(byReference)return byReference
  }
  // Fallback for invitation cards created by older versions without a reference id.
  if(message?.invite_type==='partner' && selected?.otherId){
   return partnerRequests.find(p=>p.requester_user_id===message.sender_id&&p.recipient_user_id===(message.sender_id===userId?selected.otherId:userId))||null
  }
  return null
 }
 const respondPartnerInChat=async(request,accepted)=>{
  if(!request?.id || request.recipient_user_id!==userId || respondingPartnerId)return
  setRespondingPartnerId(request.id);setError('')
  try{
   // Update the authoritative partner request first; don't accept a cancelled request.
   const {data,error:e}=await supabase.from('player_partner_requests')
    .update({status:accepted?'accepted':'rejected',responded_at:new Date().toISOString()})
    .eq('id',request.id).eq('recipient_user_id',userId).eq('status','pending')
    .select('id')
   if(e)throw e
   if(!data?.length)throw new Error('This partner request is no longer pending. Refresh the conversation.')

   // The requester is the other participant in this chat. Send the automatic
   // reply to THIS conversation, rather than opening an unnecessary second one.
   // The message becomes unread for the requester and appears in Chat alerts.
   let notificationError=null
   try{
    let conversationId=(selected?.otherId===request.requester_user_id && selected?.id)?selected.id:null
    if(!conversationId){
     const {data:opened,error:openError}=await supabase.rpc('st_open_dm',{p_other:request.requester_user_id})
     if(openError)throw openError
     conversationId=typeof opened==='string'?opened:opened?.id||opened?.conversation_id||null
    }
    if(!conversationId)throw new Error('Could not identify the requester conversation.')
    const text=accepted?'Your badminton partner request has been accepted.':'Your badminton partner request has been declined.'
    const {error:sendError}=await supabase.rpc('st_send_dm',{
     p_conversation:conversationId,p_body:text,p_kind:'text',p_invite_type:null,p_reference:null
    })
    if(sendError)throw sendError
   }catch(sendFailure){
    notificationError=sendFailure
    console.error('Partner request saved, but automatic chat notification failed:',sendFailure)
   }

   await refreshPartnerRequests()
   await fetchConversations()
   await fetchUnread()
   if(selected?.id)await loadMessages(selected.id)
   if(notificationError){
    setError(`Partner request was ${accepted?'accepted':'declined'}, but the automatic chat notification failed: ${notificationError.message||'Unknown error'}. The requester can still see the updated status.`)
   }
  }catch(e){setError(e.message||'Unable to respond to partner request.')}
  finally{setRespondingPartnerId(null)}
 }

 const loadMessages=useCallback(async(id)=>{
  if(!id)return
  const {data,error:e}=await supabase.from('st_direct_messages').select('id,conversation_id,sender_id,kind,body,invite_type,reference_id,created_at').eq('conversation_id',id).order('created_at',{ascending:true}).limit(250)
  if(e)throw e
  setMessages(data||[])
  const {error:readError}=await supabase.rpc('st_mark_dm_read',{p_conversation:id})
  if(readError)throw readError
  setUnreadCounts(prev=>({...prev,[id]:0}))
 },[])
 useEffect(()=>{if(!userId)return;supabase.rpc('st_my_chat_code').then(({data,error:e})=>{if(e)setError(e.message);else setMyChatCode(data||'')})},[userId])
 useEffect(()=>{if(!userId)return;let alive=true; (async()=>{try{await Promise.all([fetchConversations(),fetchUnread()])}catch(e){if(alive)setError(e.message)}finally{if(alive)setLoading(false)}})();return()=>{alive=false}},[userId,fetchConversations,fetchUnread])
 // Links from the existing Player/Coach notification bells open the right conversation.
 useEffect(()=>{
  const id=new URLSearchParams(location.search).get('conversation')
  if(!id||!conversations.length)return
  const match=conversations.find(c=>c.id===id)
  if(match){setSelected(match);navigate(location.pathname,{replace:true})}
 },[location.pathname,location.search,conversations,navigate])
 // Open chats requested by a Player profile's Chat with player button.
 useEffect(()=>{
  const otherId=new URLSearchParams(location.search).get('user')
  if(!userId||!otherId||otherId===userId)return
  let alive=true
  ;(async()=>{
   try{
    const {data:conversationId,error:e}=await supabase.rpc('st_open_dm',{p_other:otherId})
    if(e)throw e
    const {error:showError}=await supabase.from('st_dm_recent_hidden').delete().eq('user_id',userId).eq('conversation_id',conversationId)
    if(showError)throw showError
    await fetchConversations()
    if(alive){setSelected({id:conversationId,otherId,otherName:userProfilesRef.current[otherId]?.display_name||'ShuttleTrack player'});navigate(location.pathname,{replace:true})}
   }catch(e){if(alive){setError(e.message||'Unable to open player chat.')}}
  })()
  return()=>{alive=false}
 },[userId,location.search,location.pathname,fetchConversations,navigate])
 useEffect(()=>{if(!selected?.id)return;loadMessages(selected.id).catch(e=>setError(e.message))},[selected?.id,loadMessages])
 useEffect(()=>{if(!userId)return;refreshPartnerRequests().catch(e=>setError(e.message));refreshGroupExpenseRequests().catch(e=>setError(e.message));refreshClubInvitations().catch(e=>setError(e.message))},[userId,refreshPartnerRequests,refreshGroupExpenseRequests,refreshClubInvitations])
 useEffect(()=>{if(!selected?.id)return;refreshPartnerRequests().catch(e=>setError(e.message));refreshGroupExpenseRequests().catch(e=>setError(e.message));refreshClubInvitations().catch(e=>setError(e.message))},[selected?.id,messages.length,refreshPartnerRequests,refreshGroupExpenseRequests,refreshClubInvitations])
 useEffect(()=>{const list=endRef.current?.parentElement;if(list)list.scrollTop=list.scrollHeight},[messages.length,selected?.id])
 useEffect(()=>{
  if(!userId)return undefined
  const ch=supabase.channel(`st-msg-${userId}`).on('postgres_changes',{event:'INSERT',schema:'public',table:'st_direct_messages'},payload=>{
   fetchConversations().catch(()=>{})
   fetchUnread().catch(()=>{})
   if(payload.new.conversation_id===selected?.id)loadMessages(selected.id).catch(()=>{})
  }).subscribe()
  // Refresh list periodically as an additional fallback when realtime is restricted by RLS.
  const timer=window.setInterval(()=>{fetchConversations().catch(()=>{});fetchUnread().catch(()=>{});refreshPartnerRequests().catch(()=>{});refreshGroupExpenseRequests().catch(()=>{});refreshClubInvitations().catch(()=>{});if(selected?.id)loadMessages(selected.id).catch(()=>{})},15000)
  return()=>{window.clearInterval(timer);supabase.removeChannel(ch)}
 },[userId,selected?.id,fetchConversations,loadMessages,fetchUnread,refreshPartnerRequests,refreshGroupExpenseRequests,refreshClubInvitations])
 // Browse the directory without requiring a name; search/filter are server-side and paginated.
 useEffect(()=>{
  if(!userId)return undefined
  let alive=true
  const timer=window.setTimeout(async()=>{
   setDirectoryLoading(true)
   const {data,error:e}=await supabase.rpc('st_browse_chat_users',{
    p_query:search.trim(),p_role:roleFilter,p_limit:20,p_offset:directoryOffset
   })
   if(!alive)return
   if(e){setError(e.message);setDirectoryHasMore(false)}
   else {
    const rows=data||[]
    setSearchResults(previous=>directoryOffset===0?rows:[...previous,...rows.filter(r=>!previous.some(p=>p.user_id===r.user_id))])
    setDirectoryHasMore(rows.length===20)
   }
   setDirectoryLoading(false)
  },search.trim()?300:80)
  return()=>{alive=false;window.clearTimeout(timer)}
 },[search,roleFilter,directoryOffset,directoryRefresh,userId])
 useEffect(()=>{const ids=[...conversations.map(c=>c.otherId),...searchResults.map(r=>r.user_id),selected?.otherId].filter(Boolean);fetchProfiles(ids).catch(e=>setError(e.message))},[conversations,searchResults,selected?.otherId,fetchProfiles])
 async function chatFromProfile(other){
  if(!other?.user_id || busy)return
  if(other.user_id===userId){setError('You cannot start a conversation with yourself.');return}
  setBusy(true);setError('')
  try{
   // Reuse the existing conversation and restore it to Recent if it was hidden.
   const {data:conversationId,error:openError}=await supabase.rpc('st_open_dm',{p_other:other.user_id})
   if(openError)throw openError
   if(!conversationId)throw new Error('Unable to open this conversation.')
   const {error:restoreError}=await supabase.from('st_dm_recent_hidden').delete()
    .eq('user_id',userId).eq('conversation_id',conversationId)
   if(restoreError)throw restoreError
   await fetchConversations()
   setSelected({id:conversationId,otherId:other.user_id,otherName:other.display_name||'ShuttleTrack user',otherCode:other.chat_code||'',otherRole:other.user_role||''})
   setProfileOpen(null)
  }catch(e){setError(e?.message||'Unable to open chat with this user.')}
  finally{setBusy(false)}
 }
 async function removeRecent(conversation){
  if(busy)return
  setBusy(true);setError('')
  try{
   const {error:e}=await supabase.from('st_dm_recent_hidden').upsert({
    user_id:userId,conversation_id:conversation.id,hidden_at:new Date().toISOString()
   },{onConflict:'user_id,conversation_id'})
   if(e)throw e
   setConversations(previous=>previous.filter(c=>c.id!==conversation.id))
   if(selected?.id===conversation.id){setSelected(null);setMessages([]);setInviteKind('')}
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function send(kind='text',inviteType=null,reference=null,overrideBody=null){if(!selected?.id||busy)return;setBusy(true);setError('');try{
  const content=overrideBody===null?body.trim():overrideBody
  const {error:e}=await supabase.rpc('st_send_dm',{p_conversation:selected.id,p_body:content,p_kind:kind,p_invite_type:inviteType,p_reference:reference})
  if(e)throw e
  setBody('');setInviteKind('');await loadMessages(selected.id);await fetchConversations()
 }catch(e){setError(e.message)}finally{setBusy(false)}}
 async function sendInvite(){if(!inviteKind||!selected)return
  setBusy(true);setError('')
  try{
   if(inviteKind==='partner'){
    const {data:me}=await supabase.from('player_profiles').select('display_name').eq('user_id',userId).maybeSingle()
    const {error:e}=await supabase.from('player_partner_requests').upsert({requester_user_id:userId,recipient_user_id:selected.otherId,requester_name:me?.display_name||displayName,recipient_name:selected.otherName,message:'Sent through ShuttleTrack Messages',status:'pending',responded_at:null},{onConflict:'requester_user_id,recipient_user_id'});if(e)throw e
   }else if(inviteKind==='coach'){
    // Check again at send time: the recipient's verification may have changed.
    if(mode!=='player' || !selectedCoachEligible)throw new Error('Coach connection is only available for a verified coach.')
    const {data:coachProfile,error:coachError}=await supabase.from('coach_profiles')
     .select('user_id,verification_status,profile_public').eq('user_id',selected.otherId).maybeSingle()
    if(coachError)throw coachError
    if(coachProfile?.verification_status!=='verified' || coachProfile?.profile_public===false)
     throw new Error('This user does not have an available verified Coach profile.')
    // Existing request RPCs preserve coach-player limits and notification behavior.
    const {error:e}=await supabase.rpc(mode==='coach'?'coach_request_player_with_notification':'request_coach_with_notification',mode==='coach'?{target_player_user_id:selected.otherId}:{target_coach_user_id:selected.otherId,request_message:'Sent through ShuttleTrack Messages'});if(e)throw e
   }
   else if(inviteKind==='club'){
    // The club record and an accepted Manager membership are the only valid
    // ways to invite. Recheck the live role at send time, not just the dropdown.
    const club=managedClubs.length===1?managedClubs[0]:managedClubs.find(c=>c.id===inviteClubId)
    if(!club)throw new Error('Choose a club you own or manage.')
    if(!selected.otherId || selected.otherId===userId)throw new Error('Choose another ShuttleTrack player.')
    const {data:record,error:clubError}=await supabase.from('clubs')
     .select('id,name,short_name,owner_id').eq('id',club.id).single()
    if(clubError)throw clubError
    if(record.owner_id!==userId){
     const {data:manager,error:roleError}=await supabase.from('club_members')
      .select('id').eq('club_id',record.id).eq('user_id',userId)
      .eq('status','accepted').eq('member_role','manager').maybeSingle()
     if(roleError)throw roleError
     if(!manager)throw new Error('Only a club owner or accepted manager can send club invitations.')
    }
    const {data:current,error:memberError}=await supabase.from('club_members')
     .select('id,status,request_type').eq('club_id',record.id)
     .eq('user_id',selected.otherId).maybeSingle()
    if(memberError)throw memberError
    if(current?.status==='accepted')throw new Error('This player is already a member of the club.')
    if(current?.status==='pending' && current.request_type!=='invite')
     throw new Error('This player already has a pending club join request. Respond in Clubs instead.')
    let membershipId=current?.status==='pending'&&current.request_type==='invite'?current.id:null
    if(!membershipId){
     const {error:inviteError}=await supabase.rpc('invite_player_to_club',{
      p_club_id:record.id,p_player_user_id:selected.otherId
     })
     if(inviteError){
      if(String(inviteError.message||'').includes('club_members_member_role_check'))
       throw new Error('Club invitation could not be created because the Supabase invite_player_to_club function writes a member_role disallowed by club_members_member_role_check. This requires fixing the RPC role value in Supabase; no invitation or chat card was sent.')
      throw inviteError
     }
     const {data:newMembership,error:lookupError}=await supabase.from('club_members')
      .select('id').eq('club_id',record.id).eq('user_id',selected.otherId)
      .eq('status','pending').eq('request_type','invite').maybeSingle()
     if(lookupError)throw lookupError
     membershipId=newMembership?.id
     if(!membershipId)throw new Error('Club invitation saved, but the membership reference is unavailable for chat.')
    }
    // A plain text message avoids st_send_dm invitation-type validation.
    // The exact membership ID is used by Messages to display live status.
    const marker=`[[st-club-invite:${record.id}:${membershipId}]]`
    const {data:existing,error:historyError}=await supabase.from('st_direct_messages')
     .select('id,body').eq('conversation_id',selected.id)
     .order('created_at',{ascending:false}).limit(250)
    if(historyError)throw historyError
    if(!(existing||[]).some(message=>String(message.body||'').includes(marker))){
     const text=`Club invitation: ${record.short_name||record.name}\nYou have been invited to join this badminton club.\n${marker}`
     const {error:messageError}=await supabase.rpc('st_send_dm',{
      p_conversation:selected.id,p_body:text,p_kind:'text',p_invite_type:null,p_reference:null
     })
     if(messageError)throw new Error(`Club invitation saved, but chat delivery failed: ${messageError.message}`)
    }
    // Keep the existing club notification bell in sync as well.
    // Do not repeat the membership RPC if a notification fails.
    const {error:notificationError}=await supabase.rpc('create_app_notification',{
     recipient_user_id:selected.otherId,notification_type:'club_invitation',
     notification_title:'Club invitation',
     notification_message:`${record.short_name||record.name} invited you to join the club.`,
     notification_action_url:`/clubs?clubInvite=${encodeURIComponent(record.id)}`
    })
    if(notificationError)console.warn('Club chat sent but club notification failed:',notificationError)
    setInviteKind('')
    await Promise.all([loadMessages(selected.id),fetchConversations(),refreshClubInvitations()])
    return
   }
   // The chat card is created only after the real invitation was saved successfully.
   const {error:e}=await supabase.rpc('st_send_dm',{p_conversation:selected.id,p_body:inviting[inviteKind],p_kind:'invitation',p_invite_type:inviteKind,p_reference:null});if(e)throw e
   setInviteKind('');await loadMessages(selected.id);await fetchConversations();await refreshPartnerRequests()
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <div style={{width:'100%',maxWidth:'none',minWidth:0,boxSizing:'border-box',padding:'12px 0'}}>
  <div style={{marginBottom:16,display:'flex',gap:12,justifyContent:'space-between',alignItems:'flex-start',flexWrap:'wrap'}}>
   <div style={{flex:'1 1 260px',minWidth:0}}><h2 style={{margin:'0 0 4px'}}>Messages</h2><p style={{margin:0,opacity:.7,fontSize:13}}>Find players and coaches, chat privately, and share invitations in the same conversation.</p>{myChatCode&&<div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',marginTop:12}}>
    <div style={{display:'inline-flex',alignItems:'center',gap:10,padding:'9px 12px',border:'1px solid var(--border-color,#cdd6e8)',borderRadius:12,background:'var(--card-bg,#fff)'}}>
     <span style={{fontSize:13,fontWeight:400,color:'var(--text-muted,#8892A4)'}}>Your Chat ID</span>
     <span style={{fontSize:15,fontWeight:400,color:'var(--text,#0D1B3E)'}}>#{myChatCode}</span>
     <button type="button" aria-label="Copy Chat ID" title="Copy Chat ID" style={{...ui.button,padding:'7px 12px',fontSize:12,fontWeight:400,whiteSpace:'nowrap',background:chatIdCopied?'#dcfce7':'var(--soft,#F6F8FF)',color:chatIdCopied?'#166534':'inherit'}} onClick={async()=>{
      try { await navigator.clipboard.writeText(`#${myChatCode}`); setChatIdCopied(true); window.setTimeout(()=>setChatIdCopied(false),2000) }
      catch { setError('Unable to copy automatically. Select the Chat ID and copy it manually.') }
     }}>{chatIdCopied?'✓ Copied':'Copy'}</button>
    </div>
    <span style={{fontSize:12,color:'var(--text-muted,#8892A4)'}}>Share this ID so friends can find your account.</span>
   </div>}</div>
   <NotificationBell supabase={supabase} userId={userId || null} title="Chat notifications" mode="chat" />
  </div>
  {error&&<div role="alert" style={{padding:12,borderRadius:10,background:'#fff1f1',color:'#a71919',marginBottom:12}}>{error} <button type="button" onClick={()=>setError('')} style={{marginLeft:12}}>Dismiss</button></div>}
  <style>{`@media (max-width: 800px) { .shuttleMessagesLayout { grid-template-columns: minmax(0,1fr) !important; height: auto !important; max-height: none !important; overflow: visible !important; } .shuttleMessagesLayout > aside { height: 360px !important; } .shuttleMessagesLayout > section { height: 520px !important; } }`}</style>
  <div className="shuttleMessagesLayout" style={{display:'grid',gridTemplateColumns:'minmax(340px,400px) minmax(0,1fr)',gap:14,height:'clamp(460px, calc(100dvh - 180px), 720px)',minHeight:0,maxHeight:720,overflow:'hidden'}}>
   <aside style={{...ui.panel,minWidth:0,minHeight:0,display:'flex',flexDirection:'column',overflow:'hidden'}}>
    <strong>Conversations</strong>
    <input aria-label="Search registered users" style={{...ui.input,margin:'12px 0 8px'}} placeholder="Search player, coach or #Chat ID..." value={search} onChange={e=>{setSearch(e.target.value);setDirectoryOffset(0);setSearchResults([])}}/>
    <div style={{display:'flex',gap:7,alignItems:'center',marginBottom:9}}>
     <select aria-label="Filter users" style={{...ui.input,padding:'8px 9px',flex:1}} value={roleFilter} onChange={e=>{setRoleFilter(e.target.value);setDirectoryOffset(0);setSearchResults([])}}><option value="all">All users</option><option value="player">Players</option><option value="coach">Coaches</option></select>
     <button type="button" title="Refresh user list" style={{...ui.button,padding:'8px 10px'}} onClick={()=>{setDirectoryOffset(0);setDirectoryRefresh(n=>n+1)}}>Refresh</button>
    </div>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',margin:'7px 0',gap:5}}><strong style={{fontSize:13}}>Find people</strong><span style={{fontSize:11,opacity:.65}}>Select to view profile</span></div>
    <div style={{height:240,minHeight:90,flexShrink:1,overflowY:'auto',borderBottom:'1px solid #e2e8f0',paddingBottom:7,marginBottom:13}}>
     {searchResults.map(p=><div key={p.user_id} style={{display:'flex',alignItems:'stretch',gap:5,marginBottom:6}}><button type="button" disabled={busy} style={{...ui.button,flex:1,minWidth:0,textAlign:'left',padding:'9px 10px',display:'block'}} onClick={()=>setProfileOpen(profileFor(p.user_id,p.display_name,p.user_role,p.chat_code))}>
      <span style={{display:'flex',alignItems:'center',gap:9}}>{avatar(p.user_id,p.display_name,34)}<span style={{minWidth:0}}><span style={{display:'block',fontWeight:700,fontSize:13}}>{p.display_name} <small style={{opacity:.7,fontWeight:400}}>#{p.chat_code}</small></span>
      <span style={{display:'block',opacity:.65,fontSize:11,marginTop:3}}>{p.user_role||'User'}</span></span></span>
     </button></div>)}
     {!directoryLoading&&searchResults.length===0&&<p style={{fontSize:12,opacity:.65}}>No users found for this filter.</p>}
     {directoryLoading&&<p style={{fontSize:12,opacity:.65}}>Loading people...</p>}
     {directoryHasMore&&!directoryLoading&&<button type="button" style={{...ui.button,width:'100%',fontSize:12}} onClick={()=>setDirectoryOffset(n=>n+20)}>Show more players / coaches</button>}
    </div>
    <strong style={{fontSize:13,flexShrink:0,marginBottom:8}}>Recent conversations</strong>
    <div style={{flex:1,minHeight:0,overflowY:'auto',paddingRight:2}}>
    {loading?<p>Loading...</p>:conversations.length===0?<p style={{opacity:.65,fontSize:13}}>No recent conversations. Choose a player or coach above to chat.</p>:conversations.map(c=><div key={c.id} style={{position:'relative',marginBottom:8}}>
     <button type="button" onClick={()=>setSelected(c)} style={{...ui.button,display:'block',width:'100%',minHeight:74,textAlign:'left',padding:'12px 86px 12px 14px',background:selected?.id===c.id?'#eaf1ff':'transparent',color:selected?.id===c.id?'#173d8c':'inherit'}}>
      <span style={{display:'flex',alignItems:'center',gap:8,minWidth:0}}>{avatar(c.otherId,c.otherName,34)}<span style={{minWidth:0,display:'block',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}><strong>{c.otherName}</strong> {c.otherCode&&<span style={{opacity:.65,fontSize:12}}>#{c.otherCode}</span>}</span></span>
      <div style={{fontSize:11,opacity:.7,marginTop:5,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{moneyDate(c.last_message_at)}</div>
     </button>
     {unreadCounts[c.id]>0&&<span aria-label={`${unreadCounts[c.id]} unread messages`} title={`${unreadCounts[c.id]} unread messages`} style={{position:'absolute',right:47,top:'50%',transform:'translateY(-50%)',background:'#e33743',color:'#fff',fontWeight:700,fontSize:11,minWidth:22,height:22,boxSizing:'border-box',borderRadius:999,display:'inline-flex',alignItems:'center',justifyContent:'center',padding:'0 6px',pointerEvents:'none'}}>{unreadCounts[c.id]>99?'99+':unreadCounts[c.id]}</span>}
     <button type="button" disabled={busy} aria-label={`Remove ${c.otherName} from recent conversations`} title="Remove from Recent (does not delete messages)" onClick={()=>removeRecent(c)}
      style={{position:'absolute',right:10,top:'50%',transform:'translateY(-50%)',width:28,height:28,display:'flex',alignItems:'center',justifyContent:'center',border:'1px solid #d8dfec',borderRadius:8,background:'var(--card-bg,#fff)',color:'#7c879a',fontSize:18,cursor:'pointer'}}>×</button>
    </div>)}
    </div>
   </aside>
   <section style={{...ui.panel,display:'flex',flexDirection:'column',minWidth:0,minHeight:0,overflow:'hidden'}}>
    {!selected?<div style={{margin:'auto',textAlign:'center',opacity:.7}}>Select a conversation or search for someone to message.</div>:<>
     <div style={{padding:'0 0 12px',borderBottom:'1px solid #e2e8f0',display:'flex',justifyContent:'space-between',gap:8,alignItems:'center'}}><button type="button" title="View public profile" onClick={()=>setProfileOpen(profileFor(selected.otherId,selected.otherName,selected.otherRole,selected.otherCode))} style={{...ui.button,border:'none',padding:0,display:'flex',alignItems:'center',gap:10,textAlign:'left'}}>{avatar(selected.otherId,selected.otherName,42)}<span><strong>{selected.otherName}</strong> {selected.otherCode&&<span style={{fontWeight:400,opacity:.6}}>#{selected.otherCode}</span>}<div style={{fontSize:11,opacity:.65}}>View profile</div></span></button><button type="button" style={ui.button} onClick={()=>loadMessages(selected.id)}>Refresh</button></div>
     <div style={{flex:'1 1 0',overflowY:'auto',minHeight:0,padding:'14px 2px',display:'flex',flexDirection:'column',gap:10,overscrollBehavior:'contain'}}>{messages.length===0?<p style={{opacity:.7}}>Say hello to start the conversation.</p>:messages.map(m=>{const mine=m.sender_id===userId;return <div key={m.id} style={{alignSelf:mine?'flex-end':'flex-start',width:m.kind==='invitation'?'min(340px, 88%)':'fit-content',maxWidth:m.kind==='invitation'?'88%':'min(72%, 560px)',boxSizing:'border-box',background:mine?'#e7f0ff':'#f2f4f8',color:'#16233e',borderRadius:13,padding:'10px 13px',overflowWrap:'anywhere',fontSize:14,lineHeight:1.55}}>
      {m.kind==='invitation'&&m.invite_type==='partner'?(()=>{
       const req=getPartnerRequest(m)
       const isRecipient=req?.recipient_user_id===userId
       const status=req?.status||'unavailable'
       const senderId=m.sender_id
       return <>
        <strong style={{fontSize:14}}>🏸 Partner request</strong>
        <div style={{fontSize:14,lineHeight:1.55,whiteSpace:'pre-wrap',margin:'8px 0'}}>{m.body||'A player wants to connect as a badminton partner.'}</div>
        <div style={{fontSize:12,fontWeight:700,marginBottom:9,color:status==='accepted'?'#047857':status==='rejected'?'#b91c1c':'#475569'}}>
         {status==='pending'?(isRecipient?'Waiting for your response':'Waiting for the other player'):status==='accepted'?'Accepted':status==='rejected'?'Declined':status==='cancelled'?'Cancelled':'Request information unavailable'}
        </div>
        <div style={{display:'flex',gap:7,flexWrap:'wrap'}}>
         <button type="button" style={{...ui.button,background:'#fff',fontSize:13}} onClick={()=>setProfileOpen(profileFor(senderId,m.sender_id===userId?selected?.otherName:req?.requester_name||selected?.otherName,'Player'))}>View player profile</button>
         {status==='pending'&&isRecipient&&<>
          <button type="button" disabled={!!respondingPartnerId} style={{...ui.button,background:'#16a34a',borderColor:'#16a34a',color:'#fff'}} onClick={()=>respondPartnerInChat(req,true)}>{respondingPartnerId===req?.id?'Updating...':'Accept'}</button>
          <button type="button" disabled={!!respondingPartnerId} style={{...ui.button,background:'#fff',color:'#dc2626',borderColor:'#fecaca'}} onClick={()=>respondPartnerInChat(req,false)}>Decline</button>
         </>}
        </div>
       </>
      })():((m.kind==='invitation'&&m.invite_type==='group_expense')||(m.kind==='text'&&Boolean(groupExpenseMarker(m.body))))?(()=>{
       const link=getGroupExpenseRequest(m)
       const participant=link?.participant
       const group=link?.expense
       const isRecipient=participant?.user_id===userId
       const status=group?.status==='cancelled'?'cancelled':participant?.request_status||'unavailable'
       return <>
        <strong style={{fontSize:14}}>💳 Group expense invitation</strong>
        <div style={{fontSize:14,lineHeight:1.55,whiteSpace:'pre-wrap',margin:'8px 0'}}>{groupExpenseBody(m.body)||'You have been invited to share a group expense.'}</div>
        {group&&<div style={{fontSize:12,color:'#475569',marginBottom:7}}>Expense: {group.title}{participant?` · Your share: RM ${Number(participant.amount_owed||0).toFixed(2)}`:''}</div>}
        <div style={{fontSize:12,fontWeight:700,marginBottom:9,color:status==='accepted'?'#047857':status==='declined'||status==='cancelled'?'#b91c1c':'#475569'}}>
         {status==='pending'?(isRecipient?'Waiting for your response':'Waiting for the other player'):status==='accepted'?'Accepted':status==='declined'?'Declined':status==='cancelled'?'Cancelled':'Expense information unavailable'}
        </div>
        <div style={{display:'flex',gap:7,flexWrap:'wrap'}}>
         <button type="button" style={{...ui.button,background:'#fff',fontSize:13}} onClick={()=>navigate('/expenses?tab=group')}>View expense</button>
         {status==='pending'&&isRecipient&&<>
          <button type="button" disabled={!!respondingGroupId} style={{...ui.button,background:'#16a34a',borderColor:'#16a34a',color:'#fff',fontSize:13}} onClick={()=>respondGroupExpenseInChat(link,true)}>{respondingGroupId===participant?.id?'Updating...':'Accept'}</button>
          <button type="button" disabled={!!respondingGroupId} style={{...ui.button,background:'#fff',color:'#dc2626',borderColor:'#fecaca',fontSize:13}} onClick={()=>respondGroupExpenseInChat(link,false)}>Decline</button>
         </>}
        </div>
       </>
      })():m.kind==='text'&&Boolean(clubInviteMarker(m.body))?(()=>{
       const link=getClubInvitation(m)
       const status=link?.status||'unavailable'
       const recipient=link?.user_id===userId
       return <>
        <strong style={{fontSize:14}}>🏸 Club invitation</strong>
        <div style={{fontSize:14,lineHeight:1.55,whiteSpace:'pre-wrap',margin:'8px 0'}}>{clubChatBody(m.body)}</div>
        {link?.club&&<div style={{fontSize:12,color:'#475569',marginBottom:7}}>Club: {link.club.name}</div>}
        <div style={{fontSize:12,fontWeight:700,marginBottom:9,color:status==='accepted'?'#047857':status==='rejected'?'#b91c1c':'#475569'}}>{status==='pending'?(recipient?'Waiting for your response':'Waiting for the player'):status==='accepted'?'Accepted':status==='rejected'?'Declined':'Invitation unavailable or cancelled'}</div>
        <div style={{display:'flex',gap:7,flexWrap:'wrap'}}>
         <button type="button" style={{...ui.button,background:'#fff',fontSize:13}} onClick={()=>navigate(`/clubs?clubInvite=${encodeURIComponent(clubInviteMarker(m.body).clubId)}`)}>View club</button>
         {status==='pending'&&recipient&&<>
          <button type="button" disabled={!!respondingClubId} style={{...ui.button,background:'#16a34a',borderColor:'#16a34a',color:'#fff',fontSize:13}} onClick={()=>respondClubInChat(link,true)}>Accept</button>
          <button type="button" disabled={!!respondingClubId} style={{...ui.button,background:'#fff',borderColor:'#fecaca',color:'#dc2626',fontSize:13}} onClick={()=>respondClubInChat(link,false)}>Decline</button>
         </>}
        </div>
       </>
      })():m.kind==='text'&&clubUpdateMarker(m.body)?<>
       <strong style={{fontSize:14}}>🏸 Club invitation update</strong>
       <div style={{fontSize:14,lineHeight:1.55,whiteSpace:'pre-wrap',margin:'8px 0'}}>{clubChatBody(m.body)}</div>
       <button type="button" style={{...ui.button,background:'#fff',fontSize:13}} onClick={()=>navigate('/clubs?tab=manage')}>View club</button>
      </>:m.kind==='text'&&groupUpdateMarker(m.body)?<>
       <strong style={{fontSize:14,fontWeight:700}}>💳 Group expense update</strong>
       <div style={{fontSize:14,lineHeight:1.55,whiteSpace:'pre-wrap',margin:'8px 0'}}>{groupUpdateBody(m.body)}</div>
       <button type="button" style={{...ui.button,background:'#fff',fontSize:13}} onClick={()=>navigate('/expenses?tab=group')}>View expense</button>
      </>:m.kind==='invitation'?<><strong style={{fontSize:14}}>{inviting[m.invite_type]||'Invitation'}</strong><div style={{fontSize:14,lineHeight:1.55,margin:'8px 0'}}>{m.invite_type==='group_expense'?'Open Group Expenses to respond to the existing request.':'Open the invitation page to accept, decline or view the request.'}</div><button type="button" style={{...ui.button,background:'#fff',fontSize:13}} onClick={()=>navigate(routeFor(m.invite_type,mode))}>Review invitation</button></>:<span style={{whiteSpace:'pre-wrap',fontSize:14,lineHeight:1.55}}>{m.body}</span>}
      <div style={{fontSize:10,opacity:.6,marginTop:6}}>{moneyDate(m.created_at)}</div></div>})}<div ref={endRef}/></div>
     {inviteKind && (inviteKind!=='coach'||(mode==='player'&&selectedCoachEligible))&&(inviteKind!=='club'||managedClubs.length>0)&&<div style={{border:'1px solid #cdd6e8',padding:12,borderRadius:10,marginBottom:10}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:6}}><strong>{inviting[inviteKind]}</strong><button type="button" style={ui.button} onClick={()=>setInviteKind('')}>Cancel</button></div>{inviteKind==='club'&&(managedClubs.length===1?<div style={{marginTop:10,padding:'11px 12px',border:'1px solid #cdd6e8',borderRadius:10,fontSize:13}}><span style={{opacity:.7,marginRight:8}}>Inviting from</span>{managedClubs[0].short_name||managedClubs[0].name}</div>:<select aria-label="Choose club to invite from" style={{...ui.input,marginTop:10}} value={inviteClubId} onChange={e=>setInviteClubId(e.target.value)}>{managedClubs.map(club=><option key={club.id} value={club.id}>{club.short_name||club.name}</option>)}</select>)}<button type="button" disabled={busy} onClick={sendInvite} style={{...ui.button,background:'#215eff',color:'#fff',marginTop:10}}>Send invitation</button></div>}
     <form onSubmit={e=>{e.preventDefault();send()}} style={{display:'flex',gap:8,flexWrap:'wrap',flexShrink:0,paddingTop:10,borderTop:'1px solid var(--line,#e2e8f0)'}}><input maxLength={2000} aria-label="Type your message" placeholder="Type a message..." style={{...ui.input,flex:'1 1 230px',width:'auto'}} value={body} onChange={e=>setBody(e.target.value)}/><button disabled={busy||!body.trim()} style={{...ui.button,background:'#215eff',color:'#fff'}}>Send</button><select aria-label={checkingCoachEligibility?"Checking coach profile":"Invite a user"} style={{...ui.input,width:'auto',maxWidth:'100%'}} value={inviteKind} onChange={e=>setInviteKind(e.target.value)}><option value="">+ Invitation</option><option value="partner">Player / partner request</option>{mode==='player' && selectedCoachEligible && <option value="coach">Coach connection</option>}{managedClubs.length>0&&<option value="club">Club invitation</option>}</select></form>
    </>}
   </section>
  </div>
  {profileOpen&&<div role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setProfileOpen(null)}} style={{position:'fixed',inset:0,zIndex:20000,background:'rgba(13,27,62,.48)',display:'flex',alignItems:'center',justifyContent:'center',padding:18}}>
   <section role="dialog" aria-modal="true" aria-label={`${profileOpen.display_name} profile`} style={{width:'min(760px,100%)',maxHeight:'88vh',overflowY:'auto',background:'var(--card,#FFFFFF)',color:'var(--text,#0D1B3E)',border:'1px solid var(--line,#EEF1F8)',borderRadius:20,padding:22,boxShadow:'0 24px 65px rgba(13,27,62,.28)',boxSizing:'border-box'}}>
    <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:14}}>
     <div style={{display:'flex',alignItems:'center',gap:14,minWidth:0}}>
      {avatar(profileOpen.user_id,profileDetails?.player?.display_name||profileDetails?.coach?.display_name||profileOpen.display_name,72)}
      <div style={{minWidth:0}}><div style={{fontSize:22,fontWeight:900,overflowWrap:'anywhere'}}>{profileDetails?.player?.display_name||profileDetails?.coach?.display_name||profileOpen.display_name}</div>
       <div style={{fontSize:12,color:'var(--text-muted,#8892A4)',marginTop:4}}>{visibleProfileRoles||'ShuttleTrack user'}{profileOpen.chat_code?` · #${profileOpen.chat_code}`:''}</div>
      </div>
     </div>
     <button type="button" aria-label="Close profile" onClick={()=>setProfileOpen(null)} style={{...ui.button,width:34,height:34,borderRadius:999,padding:0,flexShrink:0,fontSize:18}}>×</button>
    </div>
    {profileLoading?<p style={{fontSize:13,opacity:.7,marginTop:20}}>Loading profile...</p>:<>
     {profileError&&<p style={{fontSize:12,color:'#b91c1c'}}>{profileError}</p>}
     {!profileDetails?.player&&!profileDetails?.coach?<p style={{fontSize:13,opacity:.7,marginTop:20}}>This user has no public Player or Coach profile available.</p>:<>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,marginTop:18,flexWrap:'wrap'}}>
       <div style={{display:'inline-flex',padding:4,borderRadius:12,background:'var(--soft,#F6F8FF)',gap:4,flexWrap:'wrap'}}>
        {profileDetails?.player&&<button type="button" onClick={()=>setProfileTab('player')} style={{...ui.button,background:profileTab==='player'?'#1A5FFF':'transparent',color:profileTab==='player'?'#fff':'inherit',borderColor:profileTab==='player'?'#1A5FFF':'transparent',fontSize:12,fontWeight:700}}>Player profile</button>}
        {profileDetails?.coach&&<button type="button" onClick={()=>setProfileTab('coach')} style={{...ui.button,background:profileTab==='coach'?'#1A5FFF':'transparent',color:profileTab==='coach'?'#fff':'inherit',borderColor:profileTab==='coach'?'#1A5FFF':'transparent',fontSize:12,fontWeight:700}}>Coach profile</button>}
       </div>
       <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
        <button type="button" onClick={()=>{const targetId=profileOpen.user_id;const path=profileTab==='coach'?`/players?tab=coach&coach=${encodeURIComponent(targetId)}`:`/players?player=${encodeURIComponent(targetId)}`;setProfileOpen(null);navigate(path)}} style={{...ui.button,background:'#1A5FFF',color:'#fff',borderColor:'#1A5FFF',fontSize:12,fontWeight:700}}>View more</button>
        <button type="button" disabled={busy} onClick={()=>chatFromProfile(profileOpen)} style={{...ui.button,background:'transparent',color:'var(--text,#0D1B3E)',borderColor:'var(--border-color,#cdd6e8)',fontSize:12,fontWeight:700,opacity:busy?.6:1}}>Chat</button>
       </div>
      </div>
      {profileTab==='player'&&!profileDetails?.player&&<p style={{fontSize:13,opacity:.72,marginTop:20}}>This player's public profile is unavailable. Choose View more to open the player directory.</p>}
      {profileTab==='coach'&&!profileDetails?.coach&&<p style={{fontSize:13,opacity:.72,marginTop:20}}>This coach's public profile is unavailable. Choose View more to open the coach directory.</p>}
      {profileTab==='player'&&profileDetails?.player&&(()=>{
       const p=profileDetails?.player, pub=profileDetails.publicPlayer||{},setup=profileDetails.playerSetup||{}
       const playerKind=firstSet(setup.pressure_reaction,setup.player_type,pub.pressure_reaction,pub.player_type,p.pressure_reaction,p.player_type)
       const rows=[
        ['Playing level',firstSet(p.level,p.skill_level,setup.playing_level,pub.level,pub.skill_level)],
        ['Preferred event',firstSet(setup.preferred_event,p.preferred_event,p.player_category,p.category,pub.preferred_event,pub.player_category)],
        ['Style',firstSet(setup.play_style,setup.playing_style,pub.play_style,pub.playing_style,pub.style,p.playing_style,p.play_style,p.style)],
        ['Strength',firstSet(setup.biggest_strength,setup.strength,pub.biggest_strength,pub.strength,p.biggest_strength,p.strength)],
        ['What player are you?',playerKind==='Not set'?'Not set':String(playerKind).toLowerCase().includes('player')?playerKind:`${playerKind} Player`],
        ['Club',firstSet(p.club,pub.club)],
        ['Hand',firstSet(p.dominant_hand,p.playing_hand,p.hand,pub.dominant_hand,pub.playing_hand,pub.hand)],
        ['Experience',experienceYears(p,pub)],
        ['Partner state',firstSet(p.state,p.location,pub.state,pub.location)]
       ]
       return <>
        <div style={{marginTop:18,paddingTop:18,borderTop:'1px solid var(--line,#EEF1F8)'}}>
         <div style={{fontSize:13,fontWeight:800,textTransform:'uppercase',letterSpacing:.5,marginBottom:12}}>Player information</div>
         <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:'14px 26px'}}>{rows.map(([label,value])=>profileInfo(label,value))}</div>
        </div>
        <div style={{marginTop:20,paddingTop:18,borderTop:'1px solid var(--line,#EEF1F8)'}}>
         <div style={{fontSize:13,fontWeight:800,textTransform:'uppercase',letterSpacing:.5,marginBottom:9}}>About Player</div>
         <div style={{fontSize:13,lineHeight:1.7,whiteSpace:'pre-wrap'}}>{firstSet(p.bio,p.about,p.description)==='Not set'?'This player has not added a biography yet.':firstSet(p.bio,p.about,p.description)}</div>
        </div>
       </>
      })()}
      {profileTab==='coach'&&profileDetails?.coach&&(()=>{
       const c=profileDetails?.coach
       const specialty=publicTags(c.specialties||c.specialty||c.focus_area)
       const rows=[
        ['Coaching level',firstSet(c.coaching_level,c.level,c.certification)],
        ['State',firstSet(c.state,c.location,c.coaching_state)],
        ['Club',firstSet(c.club)],
        ['Experience',firstSet(c.experience_years,c.years_experience)==='Not set'?'Not set':`${firstSet(c.experience_years,c.years_experience)} year(s)`],
        ['Specialty',specialty.length?specialty.join(', '):'Not set'],
        ['Qualification',firstSet(c.qualification,c.certification)],
        ['Accepting players',c.accepting_players===true?'Yes':c.accepting_players===false?'No':'Not set']
       ]
       return <>
        <div style={{marginTop:18,paddingTop:18,borderTop:'1px solid var(--line,#EEF1F8)'}}>
         <div style={{fontSize:13,fontWeight:800,textTransform:'uppercase',letterSpacing:.5,marginBottom:12}}>Coach information</div>
         <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:'14px 26px'}}>{rows.map(([label,value])=>profileInfo(label,value))}</div>
        </div>
        <div style={{marginTop:20,paddingTop:18,borderTop:'1px solid var(--line,#EEF1F8)'}}>
         <div style={{fontSize:13,fontWeight:800,textTransform:'uppercase',letterSpacing:.5,marginBottom:9}}>About Coach</div>
         <div style={{fontSize:13,lineHeight:1.7,whiteSpace:'pre-wrap'}}>{firstSet(c.bio,c.about,c.description)==='Not set'?'This coach has not added a biography yet.':firstSet(c.bio,c.about,c.description)}</div>
        </div>
       </>
      })()}
     </>}
    </>}
   </section>
  </div>}
 </div>
}