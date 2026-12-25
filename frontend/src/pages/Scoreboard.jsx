import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, ChevronDown, ChevronUp, Crown, Eye, Flag, History, Minus, Pencil, Plus, RefreshCw, RotateCcw, Trash2, Trophy, X } from 'lucide-react'
import { RoundNumberInput } from '../components/ScoreInput'
import Modal from '../components/Modal'
import { roundRequestFor } from '../lib/roundRequest'
import { gameError } from '../lib/gameError'
import Shell from '../components/Shell'
import Loading from '../components/Loading'
import { gameRepository } from '../lib/gameRepository'
import { evaluateRound } from '../lib/rulesEngine'
import { calculateStandings, gameResult } from '../lib/standings'
import { calculateRoundTotals } from '../lib/roundHistory'
import { useLanguage } from '../lib/language'

const HISTORY_PAGE_SIZE=20
const normalizeGame=data=>({...data,roundCount:data.roundCount??data.rounds?.length??0,hasMoreRounds:data.hasMoreRounds??false})

export default function Scoreboard() {
  const {id}=useParams(); const nav=useNavigate(); const {t,lang}=useLanguage(); const ar=lang==='ar'
  const [game,setGame]=useState(null); const [error,setError]=useState(''); const [modal,setModal]=useState(false); const [editingRound,setEditingRound]=useState(null); const [deleteOpen,setDeleteOpen]=useState(false); const [busy,setBusy]=useState(false); const [loadingMore,setLoadingMore]=useState(false); const [expanded,setExpanded]=useState(null)
  useEffect(()=>{
    let active=true
    setGame(null); setError(''); setModal(false); setEditingRound(null); setExpanded(null); setDeleteOpen(false)
    gameRepository.getGame(id).then(data=>{if(active)setGame(normalizeGame(data))}).catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
  },[id])
  const totalsAfterRound=useMemo(()=>game?calculateRoundTotals(game):{},[game?.rounds,game?.standings])
  const applyMutation=(mutation,kind)=>setGame(current=>{
    if(!current||current.id!==id)return current
    if(mutation.id&&mutation.players&&mutation.rounds) return normalizeGame(mutation)
    let rounds=current.rounds
    if(kind==='add'&&mutation.round) rounds=[mutation.round,...rounds].slice(0,Math.max(HISTORY_PAGE_SIZE,rounds.length))
    if(kind==='undo'&&mutation.removedRoundId) rounds=rounds.filter(round=>round.id!==mutation.removedRoundId)
    return {...current,status:mutation.status,standings:mutation.standings,outcome:mutation.outcome??null,roundCount:mutation.roundCount,updatedAt:mutation.updatedAt,rounds,hasMoreRounds:mutation.roundCount>rounds.length}
  })
  const action=async(fn,kind)=>{setBusy(true);setError('');try{const mutation=await fn();applyMutation(mutation,kind);return true}catch(e){setError(e.message);return false}finally{setBusy(false)}}
  const openAddRound=()=>{setError('');setEditingRound(null);setModal(true)}
  const openEditRound=round=>{setError('');setEditingRound(round);setModal(true)}
  const closeRoundModal=()=>{if(!busy){setError('');setModal(false);setEditingRound(null)}}
  const undo=async()=>{
    const latest=game.rounds[0]
    if(!latest)return
    const saved=await action(()=>gameRepository.undoRound(id,latest.id,game.updatedAt),'undo')
    if(saved&&game.rounds.length===1&&game.hasMoreRounds)await loadMore(null)
  }
  const toggleStatus=()=>action(()=>gameRepository.setStatus(id,game.status==='ACTIVE'?'FINISHED':'ACTIVE',game.updatedAt))
  const loadMore=async(before=game.rounds.at(-1)?.roundNumber)=>{
    setLoadingMore(true)
    setError('')
    try{
      const page=await gameRepository.listRounds(id,{beforeRound:before,limit:HISTORY_PAGE_SIZE})
      setGame(current=>{
        if(current?.id!==id||current.rounds.at(-1)?.roundNumber!==(before??undefined))return current
        const existing=new Set(current.rounds.map(round=>round.id))
        return {...current,rounds:[...current.rounds,...page.items.filter(item=>!existing.has(item.id))],hasMoreRounds:page.hasMore}
      })
    }catch(e){setError(e.message)}finally{setLoadingMore(false)}
  }
  const rematch=async()=>{setBusy(true);setError('');try{const next=await gameRepository.rematchGame(id,game.updatedAt);nav(`/games/${next.id}`)}catch(e){setError(e.message)}finally{setBusy(false)}}
  const deleteGame=async()=>{setBusy(true);setError('');try{await gameRepository.deleteGame(id);nav('/dashboard',{replace:true})}catch(e){setError(e.message);setDeleteOpen(false)}finally{setBusy(false)}}
  if(!game)return <Shell compact><div className="page-container"><button className="text-back" onClick={()=>nav('/dashboard')}><ArrowLeft size={18}/>{t.back}</button>{error?<div className="empty-state">{error}</div>:<Loading/>}</div></Shell>

  const leader=game.standings[0]; const hasRounds=game.roundCount>0
  const outcome=game.outcome
  const triggerPlayer=outcome?.triggerPlayerId?game.players.find(player=>player.id===outcome.triggerPlayerId):null
  const thresholdLoser=outcome?.reason==='LOSE_AT_OR_ABOVE'&&triggerPlayer
    ? game.standings.find(standing=>standing.playerIds?.includes(triggerPlayer.id)) : null
  const result=gameResult(game)
  const automaticResult=result.automatic
  const dangerScore=thresholdLoser?.total??game.standings[game.standings.length-1]?.total??0
  const highlighted=new Set(result.rows.map(row=>row.key))

  return <Shell compact><div className="scoreboard">
    <section className="score-hero"><div className="page-container"><button className="hero-back" onClick={()=>nav('/dashboard')}><ArrowLeft size={18}/>{t.home}</button><div className="score-title-row"><div><div className="game-meta"><span className={`status-pill ${game.status.toLowerCase()}`}>{game.status==='ACTIVE'?t.live:t.finished}</span><span>{game.presetName}</span><span>•</span><span>{game.roundCount}{game.roundLimit?` / ${game.roundLimit}`:''} {t.rounds}</span></div><h1>{game.title}</h1></div><div className="score-actions">{game.status==='FINISHED'&&<button className="hero-secondary rematch-button" onClick={rematch} disabled={busy}><RefreshCw size={17}/>{t.playAgain}</button>}{hasRounds&&game.status==='ACTIVE'&&<button className="hero-secondary" onClick={undo} disabled={busy||loadingMore||!game.rounds.length}><RotateCcw size={17}/>{t.undo}</button>}<button className="hero-secondary" onClick={toggleStatus} disabled={busy}><Flag size={17}/>{game.status==='ACTIVE'?t.finish:t.reopen}</button><button className="hero-secondary delete-game-button" onClick={()=>setDeleteOpen(true)} disabled={busy} title={t.deleteGame} aria-label={t.deleteGame}><Trash2 size={17}/><span>{t.deleteGame}</span></button></div></div>
      {leader&&hasRounds&&(automaticResult
        ? <div className="leader-banner game-over-banner"><div className="leader-crown"><Trophy size={24}/></div><div><small>{t.gameOver} · {t.winner}</small><strong>{result.name}</strong></div>{outcome.reason.startsWith('400_SLAM')?<div className="result-reason">{triggerPlayer?.name} {outcome.reason==='400_SLAM_MADE'?(ar?'نجح بطلب ١٣':'made bid 13'):(ar?'خسر طلب ١٣':'missed bid 13')}</div>:thresholdLoser?<div className="result-reason">{thresholdLoser.name} {t.reached} {game.targetScore}</div>:outcome.reason==='ROUND_LIMIT'&&<div className="result-reason">{game.roundCount} / {game.roundLimit} {t.rounds}</div>}</div>
        : <div className="leader-banner"><div className="leader-crown"><Crown size={24}/></div><div><small>{t.leading}</small><strong>{result.name}</strong></div><div className="leader-score"><b>{leader.total}</b><span>{t.points}</span></div>{game.targetScore!=null&&<div className="target-progress"><span>{game.thresholdRule==='LOSE_AT_OR_ABOVE'?t.losingLimit:t.targetLabel} {game.targetScore}</span><div><i style={{width:`${Math.min(100,Math.abs((game.thresholdRule==='LOSE_AT_OR_ABOVE'?dangerScore:leader.total)/game.targetScore*100))}%`}}/></div></div>}</div>)}
      </div></section>
    <div className="page-container score-content"><section className="standings-section"><div className="section-label"><span className="eyebrow green">{ar?'الترتيب':'STANDINGS'}</span><p>{game.scoreDirection==='HIGH_WINS'?t.highWins:t.lowWins}</p></div><div className="standings-grid">{game.standings.map((s,i)=><div className={`standing-card ${highlighted.has(s.key)?'first':''} ${thresholdLoser?.key===s.key?'limit-reached':''}`} key={s.key}><div className="rank">{highlighted.has(s.key)?<Trophy size={18}/>:s.position}</div><div className="standing-avatar">{s.name.slice(0,1).toUpperCase()}</div><div className="standing-name"><strong>{s.name}</strong>{game.teamMode&&<small>{ar?`فريق ${s.teamNumber}`:`Team ${s.teamNumber}`}</small>}</div><div className="standing-total"><b>{s.total}</b><small>{t.points}</small></div></div>)}</div>
      {game.status==='ACTIVE'&&<button className="add-round-main" onClick={openAddRound}><span><Plus size={25}/></span><div><strong>{t.addRound}</strong><small>{game.scoreMode==='INDIVIDUAL'?(ar?'سجّل نتيجة كل لاعب':'Enter a score for every player'):(ar?'سجّل نتيجة كل فريق':'Enter a score for each team')}</small></div></button>}</section>
      <section className="history-section"><div className="history-head"><div><span className="eyebrow green">{t.history}</span><h2>{ar?'كل توزيعة، محفوظة.':'Every hand, remembered.'}</h2></div><History size={25}/></div>{!hasRounds?<div className="no-rounds"><span>♠</span><p>{t.noRounds}</p></div>:<><div className="round-list">{game.rounds.map(r=><div className={`round-row ${expanded===r.id?'expanded':''}`} key={r.id}><button onClick={()=>setExpanded(expanded===r.id?null:r.id)}><span className="round-number">{r.roundNumber}</span><div className="round-copy"><strong>{t.round} {r.roundNumber}</strong><small>{r.note||new Date(r.createdAt).toLocaleTimeString(lang==='ar'?'ar-LB':'en-LB',{hour:'2-digit',minute:'2-digit'})}</small></div><div className="round-preview">{r.scores.map(s=><span key={s.key} title={`${s.name}: ${totalsAfterRound[r.id]?.[s.key]??s.points}`}><i>{initials(s.name)}</i><b className={(totalsAfterRound[r.id]?.[s.key]??s.points)<0?'negative':''}>{totalsAfterRound[r.id]?.[s.key]??s.points}</b><em className={s.points<0?'negative':''}>{s.points>0?'+':''}{s.points}</em></span>)}</div>{expanded===r.id?<ChevronUp size={18}/>:<ChevronDown size={18}/>}</button>{expanded===r.id&&<div className="round-details"><div className="round-details-head"><span>{game.scoreMode==='TEAM'?(ar?'الفريق':'Team'):(ar?'اللاعب':'Player')}</span><span>{ar?'التوزيعة':'This hand'}</span><span>{ar?'المجموع':'Total'}</span></div>{r.scores.map(s=><div className="round-score-detail" key={s.key}><strong>{s.name}</strong><b className={s.points<0?'negative':''}>{s.points>0?'+':''}{s.points}</b><b className={(totalsAfterRound[r.id]?.[s.key]??s.points)<0?'negative':''}>{totalsAfterRound[r.id]?.[s.key]??s.points}</b></div>)}{r.inputData?<button type="button" className="edit-round-button" onClick={()=>openEditRound(r)}><Pencil size={15}/>{ar?'تعديل التوزيعة':'Edit hand'}</button>:<small className="legacy-round-note">{ar?'يمكن تعديل التوزيعات الجديدة فقط.':'Only newly saved hands can be edited.'}</small>}</div>}</div>)}</div>{game.hasMoreRounds&&<button type="button" className="secondary-button history-load-more" onClick={()=>loadMore()} disabled={loadingMore}>{loadingMore?'…':ar?'تحميل توزيعات أقدم':'Load older hands'}</button>}</>}</section>
      {error&&!modal&&<div role="alert" className="form-error floating-error">{gameError(error,ar)}</div>}
    </div>
    {game.status==='ACTIVE'&&<button className="mobile-add-score" onClick={openAddRound}><Plus size={23}/><span>{t.addRound}</span></button>}
    {modal&&<RoundModal saveError={error} game={game} round={editingRound} t={t} ar={ar} onClose={closeRoundModal} onSave={async body=>{const saved=editingRound?await action(()=>gameRepository.updateRound(id,editingRound.id,body,game.updatedAt),'edit'):await action(()=>gameRepository.addRound(id,body,game.updatedAt),'add');if(saved){setModal(false);setEditingRound(null)}}} busy={busy}/>}
    {deleteOpen&&<Modal labelledBy="delete-game-title" onClose={()=>!busy&&setDeleteOpen(false)}><section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-game-title"><div className="confirm-danger-icon"><Trash2 size={24}/></div><h2 id="delete-game-title">{t.deleteGame}</h2><p>{t.deleteGameMessage}</p><div className="confirm-actions"><button type="button" className="secondary-button" onClick={()=>setDeleteOpen(false)} disabled={busy}>{t.cancel}</button><button type="button" className="danger-button" onClick={deleteGame} disabled={busy}>{busy?<span className="button-spinner"/>:<><Trash2 size={18}/>{t.deleteForever}</>}</button></div></section></Modal>}
  </div></Shell>
}

function RoundModal({saveError,game,round,t,ar,onClose,onSave,busy}) {
  const initialRequest=round?.inputData
  const scoringGame=useMemo(()=>round?gameBeforeRound(game,round):game,[game,round])
  const participants=game.scoreMode==='TEAM'
    ? game.standings.slice().sort((a,b)=>(a.teamNumber||0)-(b.teamNumber||0))
    : game.players.map(p=>({key:p.id,name:p.name,playerIds:[p.id],teamNumber:p.teamNumber}))
  const initialEntry=p=>({points:0,bid:min400Bid(scoringGame,p),made:true,kingHearts:0,queens:0,diamonds:0,tricks:0,finishPosition:participants.indexOf(p)+1,cardPoints:0,bonusPoints:0,basras:0,majority:false,cardsLeft:'',jokers:0})
  const savedEntry=p=>initialRequest?.scores?.find(score=>game.scoreMode==='TEAM'?Number(score.teamNumber)===Number(p.teamNumber):score.playerId===p.playerIds[0])
  const [entries,setEntries]=useState(Object.fromEntries(participants.map(p=>[p.key,{...initialEntry(p),...Object.fromEntries(Object.entries(savedEntry(p)??{}).filter(([,v])=>v!=null))}])))
  const [note,setNote]=useState(initialRequest?.note||''); const [ruleCode,setRuleCode]=useState(()=>initialRequest?.ruleCode||(game.presetCode.startsWith('trex')?trexContracts(game.presetCode,ar).find(c=>game.rounds.filter(r=>r.ruleCode===c.code).length<4)?.code:null)||'KING')
  const [bidderTeam,setBidderTeam]=useState(initialRequest?.bidderTeam??participants[0]?.teamNumber??1); const [contractBid,setContractBid]=useState(initialRequest?.bid??7); const [contractTricks,setContractTricks]=useState(initialRequest?.tricks??7)
  const firstPlayerId=participants[0]?.playerIds[0]??''
  const [openLeekha,setOpenLeekha]=useState({
    queen:{shown:Boolean(initialRequest?.leekhaShownByPlayerId),shownBy:initialRequest?.leekhaShownByPlayerId??firstPlayerId,capturedBy:initialRequest?.leekhaCapturedByPlayerId??firstPlayerId},
    tenDiamonds:{shown:Boolean(initialRequest?.leekhaTenDiamondsShownByPlayerId),shownBy:initialRequest?.leekhaTenDiamondsShownByPlayerId??firstPlayerId,capturedBy:initialRequest?.leekhaTenDiamondsCapturedByPlayerId??firstPlayerId},
  })
  const updateOpenLeekha=(card,change)=>setOpenLeekha(current=>({...current,[card]:{...current[card],...change}}))
  const [quatorzeWinner,setQuatorzeWinner]=useState(initialRequest?.quatorzeWinnerPlayerId??''); const [quatorzeAllAtOnce,setQuatorzeAllAtOnce]=useState(Boolean(initialRequest?.quatorzeAllAtOnce))
  const [checked,setValidation]=useState({ok:false,error:null,result:null})
  const field=(key,name,value)=>setEntries(current=>({...current,[key]:{...current[key],[name]:value===''?'':Number(value)}}))
  const toggle=(key,name,value)=>setEntries(current=>({...current,[key]:{...current[key],[name]:value}}))
  const chooseChineseWinner=key=>setEntries(current=>Object.fromEntries(Object.entries(current).map(([entryKey,entry])=>[entryKey,{...entry,cardsLeft:entryKey===key?0:Number(entry.cardsLeft)===0?'':entry.cardsLeft}])))
  const options={ruleCode,bidderTeam,contractBid,contractTricks,openLeekha,quatorzeWinner,quatorzeAllAtOnce}
  const roundRequest=roundRequestFor(game,participants,entries,options)
  const requestKey=JSON.stringify(roundRequest)
  const validation=checked.key===requestKey?checked:{ok:false}
  useEffect(()=>{
    let active=true
    evaluateRound(scoringGame,JSON.parse(requestKey))
      .then(result=>{if(active)setValidation({key:requestKey,ok:true,result})})
      .catch(error=>{if(active)setValidation({key:requestKey,ok:false,error:error.message})})
    return ()=>{active=false}
  },[scoringGame,requestKey])
  const submit=e=>{e.preventDefault();if(validation.ok&&!busy)onSave({...roundRequest,note})}
  const helper=roundHelper(scoringGame,participants,entries,options,ar)
  return <Modal labelledBy="round-title" onClose={onClose}><div className="round-modal"><div className="modal-head"><div><span className="eyebrow green">{t.round} {round?.roundNumber??game.roundCount+1}{game.roundLimit?` / ${game.roundLimit}`:''}</span><h2 id="round-title">{round?(ar?'تعديل التوزيعة':'Edit hand'):roundTitle(game,ar)}</h2></div><button aria-label={t.cancel} onClick={onClose}><X size={22}/></button></div><form onSubmit={submit}>
    <div className={`rule-helper ${validation.ok?'ready':'waiting'}`}><strong>{helper.title}</strong><span>{helper.text}</span>{validation.error&&<small role="status">{gameError(validation.error,ar)}</small>}</div>
    {isShownLeekha(game.presetCode)&&<ShownLeekhaControls participants={participants} cards={openLeekha} updateCard={updateOpenLeekha} ar={ar}/>}
    {game.presetCode==='chinese'&&<ChineseGuide ar={ar}/>}
    {game.presetCode==='quatorze'&&<QuatorzeGuide allAtOnce={quatorzeAllAtOnce} setAllAtOnce={setQuatorzeAllAtOnce} ar={ar}/>}
    {(game.presetCode==='trex'||game.presetCode==='trex-complex')&&<label className="contract-picker">{ar?'العقد':'Contract'}<select value={ruleCode} onChange={e=>setRuleCode(e.target.value)}>{trexContracts(game.presetCode,ar).map(c=><option key={c.code} value={c.code} disabled={game.rounds.filter(r=>r.id!==round?.id&&r.ruleCode===c.code).length>=4}>{c.label}</option>)}</select></label>}
    {game.presetCode==='tarneeb'&&<div className="contract-grid"><label>{ar?'الفريق الطالب':'Bidder team'}<select value={bidderTeam} onChange={e=>setBidderTeam(Number(e.target.value))}>{participants.map(p=><option key={p.key} value={p.teamNumber}>{p.name}</option>)}</select></label><label>{ar?'الطلب':'Bid'}<RoundNumberInput min="7" max="13" value={contractBid} onChange={setContractBid}/></label><label>{ar?'الأكلات المأخوذة':'Tricks won'}<RoundNumberInput min="0" max="13" value={contractTricks} onChange={setContractTricks}/></label></div>}
    <div className="score-inputs">{participants.map((p,i)=><RuleEntry key={p.key} game={scoringGame} participant={p} index={i} entry={entries[p.key]} entries={entries} ruleCode={ruleCode} ar={ar} field={field} toggle={toggle} bidderTeam={bidderTeam} contractBid={contractBid} contractTricks={contractTricks} openLeekha={openLeekha} chooseChineseWinner={chooseChineseWinner} quatorzeWinner={quatorzeWinner} chooseQuatorzeWinner={setQuatorzeWinner} quatorzeAllAtOnce={quatorzeAllAtOnce} preview={validation.result?.scores.find(score=>p.playerIds.includes(score.playerId))}/>)}</div>
    <label className="note-field">{t.note}<input value={note} onChange={e=>setNote(e.target.value)} maxLength="240" placeholder={t.noteHint}/></label>
    {saveError&&<div className="form-error" role="alert">{gameError(saveError,ar)}</div>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>{ar?'إلغاء':'Cancel'}</button><button className="primary-button" disabled={busy||!validation.ok}>{busy?<span className="button-spinner"/>:<><Check size={18}/>{round?(ar?'حفظ التعديل':'Save changes'):t.saveRound}</>}</button></div>
  </form></div></Modal>
}

function RuleEntry({game,participant:p,index,entry,entries,ruleCode,ar,field,toggle,bidderTeam,contractBid,contractTricks,openLeekha,chooseChineseWinner,quatorzeWinner,chooseQuatorzeWinner,quatorzeAllAtOnce,preview}) {
  const id=p.key; const preset=game.presetCode
  let controls
  if(preset==='400') { const score=preview?.points??fourHundredPreview(entry.bid,entry.made,standingTotal(game,p)); controls=<><label className="compact-input">{ar?'الطلب':'Bid'}<RoundNumberInput min={min400Bid(game,p)} max="13" value={entry.bid} onChange={value=>field(id,'bid',value)}/></label><div className="made-toggle"><button type="button" className={entry.made?'active':''} onClick={()=>toggle(id,'made',true)}>✓ {ar?'أخذ':'Made'}</button><button type="button" className={!entry.made?'missed':''} onClick={()=>toggle(id,'made',false)}>− {ar?'كسر':'Missed'}</button></div><b className={`score-preview ${score<0?'negative':''}`}>{score>0?'+':''}{score}</b></> }
  else if(preset==='tarneeb') { const score=preview?.points??tarneebPreview(p.teamNumber,bidderTeam,contractBid,contractTricks); controls=<b className={`score-preview ${score<0?'negative':''}`}>{score>0?'+':''}{score}</b> }
  else if(preset==='trex'||preset==='trex-complex') controls=<TrexControls id={id} entry={entry} ruleCode={ruleCode} ar={ar} field={field}/>
  else if(preset==='basra') controls=<><label className="compact-input">{ar?'نقاط الورق':'Card pts'}<RoundNumberInput min="0" max="13" value={entry.cardPoints} onChange={value=>field(id,'cardPoints',value)}/></label><label className="compact-input">{ar?'باصرة':'Basras'}<RoundNumberInput min="0" max="52" value={entry.basras} onChange={value=>field(id,'basras',value)}/></label><button type="button" className={`majority-button ${entry.majority?'active':''}`} onClick={()=>toggle(id,'majority',!entry.majority)}>+3 {ar?'أكثر ورق':'Most cards'}</button></>
  else if(preset==='belote') controls=<><label className="compact-input">{ar?'نقاط الورق':'Card pts'}<RoundNumberInput min="0" max="162" value={entry.cardPoints} onChange={value=>field(id,'cardPoints',value)}/></label><label className="compact-input">{ar?'إعلانات':'Bonuses'}<RoundNumberInput min="0" max="500" value={entry.bonusPoints} onChange={value=>field(id,'bonusPoints',value)}/></label></>
  else if(preset==='hand') controls=<NumberControl name={p.name} ar={ar} value={entry.cardPoints} min={0} max={300} onChange={v=>field(id,'cardPoints',v)}/>
  else if(preset==='chinese') controls=<ChinesePlayerControl id={id} entry={entry} ar={ar} field={field} chooseWinner={chooseChineseWinner}/>
  else if(preset==='quatorze') controls=<QuatorzePlayerControl id={id} entry={entry} winner={quatorzeWinner===p.playerIds[0]} allAtOnce={quatorzeAllAtOnce} ar={ar} field={field} chooseWinner={()=>chooseQuatorzeWinner(p.playerIds[0])}/>
  else if(preset.startsWith('leekha')){
    const assigned=Object.entries(entries).reduce((sum,[key,value])=>key===id?sum:sum+Number(value.points||0),0)
    const available=Math.max(0,36-assigned)
    const bonus=isShownLeekha(preset)?openLeekhaBonus(openLeekha,p.playerIds[0]):0
    const setPoints=value=>field(id,'points',value===''?'':Math.min(available,value))
    controls=<>
      <NumberControl name={p.name} ar={ar} value={entry.points} min={0} max={available} onChange={setPoints}/>
      {available>Number(entry.points||0)&&assigned>0&&<button type="button" className="fill-points" onClick={()=>setPoints(available)}>{ar?'أضف الباقي':'Add remaining'} +{available-Number(entry.points||0)}</button>}
      {bonus>0&&<b className="score-preview leekha-bonus-preview">{Number(entry.points||0)+bonus}<small>+{bonus}</small></b>}
    </>
  }
  else controls=<NumberControl name={p.name} ar={ar} value={entry.points} min={-9999} max={9999} onChange={v=>field(id,'points',v)}/>
  return <div className="score-input-row rule-entry"><span className={`score-player-dot dot-${index}`}>{initials(p.name)}</span><div className="rule-player"><strong>{p.name}</strong>{game.teamMode&&<small>{ar?'فريق':'Team'} {p.teamNumber}</small>}</div><div className="rule-controls" role="group" aria-label={p.name}>{controls}</div></div>
}

function ShownLeekhaControls({participants,cards,updateCard,ar}) {
  return <section className="shown-leekha-card open-leekha-card">
    <div className="open-leekha-intro"><span><Eye size={18}/></span><div><strong>{ar?'ليخة مفتوحة':'Open Leekha'}</strong><small>{ar?'يمكن كشف البنت البستوني والعشرة ديناري كل واحدة لحالها. أدخل ٣٦ نقطة عادية ونضيف المضاعفات.':'The Queen of Spades and Ten of Diamonds can each be shown. Enter the normal 36 points; multipliers are automatic.'}</small></div></div>
    <div className="open-leekha-cards">
      <OpenLeekhaCard card="queen" label={ar?'البنت البستوني':'Queen of Spades'} symbol="Q♠" value={13} state={cards.queen} participants={participants} update={updateCard} ar={ar}/>
      <OpenLeekhaCard card="tenDiamonds" label={ar?'العشرة ديناري':'Ten of Diamonds'} symbol="10♦" value={10} state={cards.tenDiamonds} participants={participants} update={updateCard} ar={ar}/>
    </div>
  </section>
}

function OpenLeekhaCard({card,label,symbol,value,state,participants,update,ar}) {
  const bonus=state.shownBy===state.capturedBy?value*2:value
  return <div className={`open-leekha-option ${state.shown?'active':''}`}>
    <div className="shown-leekha-head"><span className={card==='tenDiamonds'?'red-card':''}>{symbol}</span><div><strong>{label}</strong><small>{ar?`${value} نقطة أساسية`:`${value} base points`}</small></div><div className="shown-choice"><button type="button" className={!state.shown?'active':''} onClick={()=>update(card,{shown:false})}>{ar?'مسكّرة':'Closed'}</button><button type="button" className={state.shown?'active':''} onClick={()=>update(card,{shown:true})}>{ar?'مفتوحة':'Shown'}</button></div></div>
    {state.shown&&<><div className="shown-leekha-selects"><label>{ar?'مين كشفها؟':'Who showed it?'}<select value={state.shownBy} onChange={event=>update(card,{shownBy:event.target.value})}>{participants.map(player=><option key={player.key} value={player.playerIds[0]}>{player.name}</option>)}</select></label><label>{ar?'مين أكلها؟':'Who captured it?'}<select value={state.capturedBy} onChange={event=>update(card,{capturedBy:event.target.value})}>{participants.map(player=><option key={player.key} value={player.playerIds[0]}>{player.name}</option>)}</select></label></div><div className={`leekha-bonus-callout ${state.shownBy===state.capturedBy?'triple':''}`}><b>{state.shownBy===state.capturedBy?'×3':'×2'}</b><span>{state.shownBy===state.capturedBy?(ar?`صاحب الورقة أكلها: نضيف ${value*2} فوق الـ${value} الأساسية.`:`The owner captured it: +${value*2} on top of its base ${value}.`):(ar?`لاعب آخر أكلها: نضيف ${value} فوق الـ${value} الأساسية.`:`Another player captured it: +${value} on top of its base ${value}.`)}</span></div></>}
  </div>
}

function ChineseGuide({ar}) {
  return <section className="chinese-guide"><p>{ar?'كوّن تركيبات بوكر لتخلّص ورقك. أول لاعب يخلّص يسجّل صفر.':'Build poker hands to empty your cards. The first player out scores zero.'}</p><div className="chinese-suit-order"><strong>{ar?'ترتيب الألوان بالفرنسي':'French suit order'}</strong><span><b>♠</b> Pique <i>›</i> <b className="red">♥</b> Cœur <i>›</i> <b>♣</b> Trèfle <i>›</i> <b className="red">♦</b> Carreau</span></div><div className="chinese-score-ladder"><span><b>1–4</b> ×1</span><span><b>5–9</b> ×2</span><span><b>10–12</b> ×3</span><span><b>13</b> 40 {ar?'نقطة':'pts'}</span></div></section>
}

function ChinesePlayerControl({id,entry,ar,field,chooseWinner}) {
  const winner=entry.cardsLeft===0
  const score=entry.cardsLeft===''?null:chinesePreview(entry.cardsLeft)
  return <><button type="button" className={`chinese-winner-button ${winner?'active':''}`} onClick={()=>chooseWinner(id)}><Crown size={15}/>{ar?'خلص أول':'First out'}</button>{!winner&&<label className="compact-input chinese-cards-left">{ar?'ورق باقي':'Cards left'}<RoundNumberInput min="1" max="13" value={entry.cardsLeft} onChange={value=>field(id,'cardsLeft',value)}/></label>}<b className="score-preview chinese-score-preview">{score??'—'}<small>{ar?'نقطة':'pts'}</small></b></>
}

function QuatorzeGuide({allAtOnce,setAllAtOnce,ar}) {
  return <section className="quatorze-guide"><div><strong>{ar?'النزول الأول: ٥١ نقطة':'First meld: 51 points'}</strong><span>{ar?'احسب قيمة الورق الباقي من دون الجوكر؛ كل جوكر = ٢٥.':'Enter remaining-card value without Jokers; each Joker is worth 25.'}</span></div><div className="quatorze-finish-mode" role="group" aria-label={ar?'طريقة إنهاء التوزيعة':'Finish type'}><button type="button" className={!allAtOnce?'active':''} onClick={()=>setAllAtOnce(false)}><b>{ar?'عادي':'Normal'}</b><small>{ar?'الفائز −٣٠':'Winner −30'}</small></button><button type="button" className={allAtOnce?'active special':''} onClick={()=>setAllAtOnce(true)}><b>{ar?'دفعة واحدة':'All at once'}</b><small>{ar?'الفائز −٦٠ · الخصوم ×٢':'Winner −60 · opponents ×2'}</small></button></div></section>
}

function QuatorzePlayerControl({id,entry,winner,allAtOnce,ar,field,chooseWinner}) {
  const penalty=(Number(entry.cardPoints||0)+Number(entry.jokers||0)*25)*(allAtOnce?2:1)
  const score=winner?(allAtOnce?-60:-30):penalty
  return <><button type="button" className={`quatorze-winner-button ${winner?'active':''}`} onClick={chooseWinner}><Crown size={15}/>{winner?(ar?'الفائز':'Winner'):(ar?'خلّص ورقه':'Went out')}</button>{!winner&&<><label className="compact-input quatorze-card-points">{ar?'قيمة الورق':'Card value'}<RoundNumberInput min="0" max="140" value={entry.cardPoints} onChange={value=>field(id,'cardPoints',value)}/></label><label className="compact-input quatorze-jokers">{ar?'جوكر':'Jokers'}<select value={entry.jokers} onChange={event=>field(id,'jokers',event.target.value)}><option value="0">0</option><option value="1">1</option><option value="2">2</option></select></label></>}<b className={`score-preview quatorze-score-preview ${score<0?'negative':''}`}>{score>0?'+':''}{score}<small>{ar?'نقطة':'pts'}</small></b></>
}

function NumberControl({name,ar,value,min,max,onChange}){
  const n=Number(value||0)
  return <div className={min<0?'number-stepper signed-stepper':'number-stepper'}>
    {min<0&&<button type="button" aria-label={(ar?'غيّر إشارة نقاط ':'Change score sign for ')+name} disabled={!n} onClick={()=>onChange(-n)}>±</button>}
    <button type="button" aria-label={(ar?'أنقص نقطة من ':'Subtract one from ')+name} disabled={n<=min} onClick={()=>onChange(n-1)}><Minus size={18}/></button>
    <RoundNumberInput aria-label={(ar?'نقاط ':'Score for ')+name} min={min} max={max} value={value} onChange={onChange}/>
    <button type="button" aria-label={(ar?'أضف نقطة إلى ':'Add one to ')+name} disabled={n>=max} onClick={()=>onChange(n+1)}><Plus size={18}/></button>
  </div>
}

function TrexControls({id,entry,ruleCode,ar,field}) {
  if(ruleCode==='TREX') return <label className="compact-input finish-input">{ar?'الترتيب':'Finish'}<select value={entry.finishPosition} onChange={e=>field(id,'finishPosition',e.target.value)}>{[1,2,3,4].map(n=><option key={n} value={n}>#{n} · {[200,150,100,50][n-1]}</option>)}</select></label>
  const controls=[]
  if(ruleCode==='KING'||ruleCode==='COMPLEX') controls.push(<label className="compact-input" key="k">K♥<RoundNumberInput min="0" max="1" value={entry.kingHearts} onChange={value=>field(id,'kingHearts',value)}/></label>)
  if(ruleCode==='QUEENS'||ruleCode==='COMPLEX') controls.push(<label className="compact-input" key="q">{ar?'بنات':'Queens'}<RoundNumberInput min="0" max="4" value={entry.queens} onChange={value=>field(id,'queens',value)}/></label>)
  if(ruleCode==='DIAMONDS'||ruleCode==='COMPLEX') controls.push(<label className="compact-input" key="d">♦<RoundNumberInput min="0" max="13" value={entry.diamonds} onChange={value=>field(id,'diamonds',value)}/></label>)
  if(ruleCode==='COLLECTIONS'||ruleCode==='COMPLEX') controls.push(<label className="compact-input" key="c">{ar?'أكلات':'Tricks'}<RoundNumberInput min="0" max="13" value={entry.tricks} onChange={value=>field(id,'tricks',value)}/></label>)
  return controls
}

function roundHelper(game,participants,entries,state,ar) {
  const values=participants.map(p=>entries[p.key]); const sum=name=>values.reduce((n,v)=>n+Number(v[name]||0),0); const p=game.presetCode
  if(p.startsWith('leekha')) { const left=36-sum('points'); const bonus=isShownLeekha(p)?openLeekhaTotalBonus(state.openLeekha):0; return {title:isShownLeekha(p)?(ar?'ابدأ بـ٣٦ نقطة عادية':'Start with 36 base points'):(ar?'٣٦ نقطة في كل توزيعة':'36 points in every hand'),text:left===0?(bonus>0?(ar?`تم توزيع الـ٣٦؛ سيضيف التطبيق ${bonus} نقطة لورق الليخة المفتوح.`:`All 36 base points are assigned; the app will add ${bonus} points for the open Leekha cards.`):(ar?'تم توزيع كل النقاط — جاهز للحفظ.':'All 36 points are assigned — ready to save.')):(ar?`باقي ${left} نقطة للتوزيع.`:`${left} points still need to be assigned.`)} }
  if(p==='400') { const high=Math.max(...game.standings.map(s=>s.total),0); const needed=high>=50?14:high>=40?13:high>=30?12:11; const slam=values.some(v=>Number(v.bid)===13); return {title:ar?'كل لاعب يطلب ويُحاسب وحده':'Every player bids and scores separately',text:slam?(ar?'طلب ١٣: النجاح يفوز بالمباراة فوراً والفشل يخسرها فوراً.':'Bid 13: making it wins the match immediately; missing it loses immediately.'):(ar?`مجموع الطلب ${sum('bid')} من ${needed} كحد أدنى. النجاح يضيف قيمة الطلب والفشل يطرحها.`:`Total bids: ${sum('bid')} / minimum ${needed}. Made adds the bid value; missed subtracts it.`)} }
  if(p==='tarneeb') return {title:ar?'١٣ أكلة في التوزيعة':'13 tricks in every deal',text:state.contractTricks>=state.contractBid?(ar?'الفريق الطالب نجح؛ تُضاف الأكلات التي أخذها.':'Contract made: the bidder scores its tricks.'):(ar?'الطلب مكسور؛ يُطرح الطلب والخصم يأخذ أكلاته.':'Contract failed: subtract the bid; defenders score their tricks.')}
  if(p==='trex'||p==='trex-complex') { const targets={KING:['K♥',1,'kingHearts'],QUEENS:[ar?'البنات':'Queens',4,'queens'],DIAMONDS:[ar?'الديناري':'Diamonds',13,'diamonds'],COLLECTIONS:[ar?'الأكلات':'Tricks',13,'tricks']}; if(state.ruleCode==='TREX')return {title:ar?'ترتيب فريد من الأول للرابع':'Unique finish order, first through fourth',text:ar?'النقاط: ٢٠٠، ١٥٠، ١٠٠، ٥٠.':'Points: 200, 150, 100, 50.'}; if(state.ruleCode==='COMPLEX')return {title:'Complex: K♥ + Queens + Diamonds + Tricks',text:`K♥ ${sum('kingHearts')}/1 · Q ${sum('queens')}/4 · ♦ ${sum('diamonds')}/13 · ${ar?'أكلات':'tricks'} ${sum('tricks')}/13`}; const [name,target,key]=targets[state.ruleCode];return {title:`${name}: ${sum(key)} / ${target}`,text:ar?'وزّع كل الورق أو الأكلات قبل الحفظ.':'Assign every card or trick before saving.'} }
  if(p==='basra') return {title:ar?'١٣ نقطة ورق + ٣ للأكثر + ١٠ لكل باصرة':'13 card points + 3 majority + 10 per Basra',text:ar?`نقاط الورق: ${sum('cardPoints')} / 13`:`Card points assigned: ${sum('cardPoints')} / 13`}
  if(p==='belote') return {title:ar?'١٦٢ نقطة ورق في كل توزيعة':'162 card points in every deal',text:ar?`الموزّع: ${sum('cardPoints')} / 162. أضف الإعلانات منفصلة.`:`Assigned: ${sum('cardPoints')} / 162. Add declarations separately.`}
  if(p==='hand') return {title:ar?'الفائز يسجّل صفر':'The player who goes out scores zero',text:ar?'أدخل قيمة الورق المتبقي لكل لاعب.':'Enter the value of the cards left in each hand.'}
  if(p==='chinese') { const winner=participants.find(player=>Number(entries[player.key].cardsLeft)===0&&entries[player.key].cardsLeft!==''); const missing=values.filter(value=>value.cardsLeft==='').length; return {title:winner?(ar?`${winner.name} خلّص ورقه أولاً`:`${winner.name} finished first`):(ar?'اختَر أول لاعب خلّص ورقه':'Choose the first player out'),text:missing?(ar?`أدخل عدد الورق الباقي لـ${missing} من اللاعبين.`:`Enter cards left for ${missing} player${missing===1?'':'s'}.`):(ar?'النقاط محسوبة تلقائياً؛ أول من يصل إلى ١٠٠ يخسر.':'Penalties are calculated automatically; the first player to 100 loses.')} }
  if(p==='quatorze') { const winner=participants.find(player=>player.playerIds[0]===state.quatorzeWinner); const incomplete=participants.filter(player=>player!==winner&&Number(entries[player.key].cardPoints||0)+Number(entries[player.key].jokers||0)*25<=0).length; return {title:winner?(ar?`${winner.name} ربح التوزيعة`:`${winner.name} won the hand`):(ar?'اختَر مين خلّص ورقه':'Choose who went out'),text:!winner?(ar?'الفائز يأخذ −٣٠، أو −٦٠ إذا نزل كل ورقه دفعة واحدة.':'The winner scores −30, or −60 for an all-at-once finish.'):incomplete?(ar?`أدخل قيمة الورق الباقي لـ${incomplete} من الخصوم.`:`Enter the remaining-card value for ${incomplete} opponent${incomplete===1?'':'s'}.`):state.quatorzeAllAtOnce?(ar?'سيضاعف التطبيق نقاط كل الخصوم تلقائياً.':'Every opponent penalty will be doubled automatically.'):(ar?'كل جوكر يضيف ٢٥ نقطة. أول من يصل إلى ٢٠١ يخسر.':'Each Joker adds 25 points. The first player to 201 loses.')} }
  return {title:ar?'قواعد السهرة':'House-rule scoring',text:ar?'هذه اللعبة غير موحّدة؛ أدخلوا فقط القيم المتفق عليها قبل البدء.':'This variant has no single documented score system; use the values agreed before play.'}
}

const roundTitle=(game,ar)=>game.presetCode==='400'?(ar?'سجّل الطلب والنتيجة':'Record bids and results'):game.presetCode==='tarneeb'?(ar?'سجّل الطلب والأكلات':'Record contract and tricks'):game.presetCode==='chinese'?(ar?'احسب الورق الباقي':'Count cards left'):game.presetCode==='quatorze'?(ar?'سجّل توزيعة كواتورز':'Score a Quatorze hand'):game.presetCode.startsWith('trex')?(ar?'سجّل عقد تركس':'Score a Trex contract'):ar?'أضف توزيعة':'Add hand'
function gameBeforeRound(game,round){
  const base=structuredClone(game)
  for(const player of base.players){
    const standing=base.standings.find(item=>item.playerIds?.includes(player.id))
    player.totalScore=base.scoreMode==='TEAM'&&standing?.playerIds?.[0]!==player.id?0:standing?.total||0
  }
  for(const savedRound of base.rounds.filter(item=>item.roundNumber>=round.roundNumber)){
    for(const score of savedRound.scores){
      const player=base.scoreMode==='TEAM'
        ? base.players.find(item=>`team-${item.teamNumber}`===score.key)
        : base.players.find(item=>item.id===score.key)
      if(player)player.totalScore-=score.points
    }
  }
  base.roundCount=round.roundNumber-1
  base.rounds=base.rounds.filter(item=>item.roundNumber<round.roundNumber)
  base.status='ACTIVE'
  base.standings=calculateStandings(base)
  return base
}
const standingTotal=(game,p)=>{const player=game.players.find(item=>item.id===p.playerIds[0]);return Number.isFinite(player?.totalScore)?player.totalScore:game.standings.find(s=>s.playerIds?.includes(p.playerIds[0]))?.total||0}
const min400Bid=(game,p)=>{const total=standingTotal(game,p);return total>=50?5:total>=40?4:total>=30?3:2}
const fourHundredPreview=(bid,made,total)=>{const value=Number(bid)===13?41:Number(bid)>=5&&Number(bid)<=6&&total>=30?Number(bid):({2:2,3:3,4:4,5:10,6:12,7:14,8:16,9:27,10:30,11:33,12:36}[Number(bid)]||0);return made?value:-value}
const tarneebPreview=(team,bidder,bid,tricks)=>Number(team)===Number(bidder)?(tricks>=bid?tricks:-bid):(tricks>=bid?0:13-tricks)
const chinesePreview=cards=>{const count=Number(cards);return count===13?40:count>=10?count*3:count>=5?count*2:Math.max(0,count)}
const isShownLeekha=code=>code==='leekha-solo-shown'||code==='leekha-team-shown'
const openCardBonus=(card,value,playerId)=>card?.shown&&card.capturedBy===playerId?(card.shownBy===card.capturedBy?value*2:value):0
const openLeekhaBonus=(cards,playerId)=>openCardBonus(cards?.queen,13,playerId)+openCardBonus(cards?.tenDiamonds,10,playerId)
const openLeekhaTotalBonus=cards=>[...new Set([cards?.queen?.capturedBy,cards?.tenDiamonds?.capturedBy].filter(Boolean))].reduce((sum,playerId)=>sum+openLeekhaBonus(cards,playerId),0)
const trexContracts=(preset,ar)=>preset==='trex-complex'?[{code:'COMPLEX',label:ar?'كومبلكس':'Complex'},{code:'TREX',label:ar?'تركس':'Trex'}]:[{code:'KING',label:ar?'ملك القلوب':'King of Hearts'},{code:'QUEENS',label:ar?'البنات':'Queens'},{code:'DIAMONDS',label:ar?'الديناري':'Diamonds'},{code:'COLLECTIONS',label:ar?'الأكلات':'Collections'},{code:'TREX',label:ar?'تركس':'Trex'}]

const initials=name=>name.split(/\s|&/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()
