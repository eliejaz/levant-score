import { nullableNumber } from './scoreInteger.js'
import { evaluateRound, getGamePresets } from './rulesEngine.js'
import { calculateStandings } from './standings.js'

const STORAGE_KEY='levant-score:local:v2'
const LEGACY_STORAGE_KEY='levant-score:local:v1'
const HISTORY_PAGE_SIZE=20
const HISTORY_GAME_LIMIT=10
const EMPTY_STATE={version:2,currentGame:null,historyGames:[]}

// A write spans async rules evaluation. Lock the entire operation, including the read.
let pending=Promise.resolve()
function serialize(operation){
  if(globalThis.navigator?.locks?.request)return navigator.locks.request(STORAGE_KEY,operation)
  const result=pending.then(operation)
  pending=result.catch(()=>{})
  return result
}

const repository={
  async getPresets(){ return clone(await getGamePresets()) },
  async listGames({status='ACTIVE',page=1,size=6}={}){
    const state=readState()
    const games=[state.currentGame,...state.historyGames].filter(Boolean)
    const filtered=games.filter(game=>game.status===status).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
    const start=(page-1)*size
    return {items:filtered.slice(start,start+size).map(summary),page,size,totalItems:filtered.length,totalPages:Math.ceil(filtered.length/size),stats:{allTimeRounds:games.reduce((sum,game)=>sum+game.roundCount,0),activeGames:games.filter(game=>game.status==='ACTIVE').length,finishedGames:games.filter(game=>game.status==='FINISHED').length}}
  },
  async getGame(id){ return publicGame(requireGame(readState(),id)) },
  async listRounds(id,{beforeRound,limit=HISTORY_PAGE_SIZE}={}){
    const game=requireGame(readState(),id)
    const eligible=game.rounds.filter(round=>beforeRound==null||round.roundNumber<beforeRound)
    return {items:eligible.slice(0,limit).map(publicRound),hasMore:eligible.length>limit}
  },
  async createGame(request,finishCurrent){
    const state=readState()
    if(finishCurrent){
      if(!state.currentGame||state.currentGame.id!==finishCurrent.id)throw stale()
      checkVersion(state.currentGame,finishCurrent.updatedAt)
    }else if(state.currentGame){
      throw Object.assign(conflict('Finish or delete the current game before starting another one.'),{code:'ACTIVE_GAME'})
    }
    const presets=await getGamePresets()
    const preset=presets.find(item=>item.code===request.presetCode)
    ensure(preset,'Unknown game preset')
    validateCreate(request,preset)
    const id=uuid(), now=new Date().toISOString()
    const teamMode=request.teamMode??preset.teamMode
    const players=request.players.map((player,index)=>({id:uuid(),name:player.name.trim(),teamNumber:teamMode?Number(player.teamNumber):null,seatOrder:index,totalScore:0}))
    const game={id,title:request.title.trim(),presetCode:preset.code,presetName:preset.code==='custom'?(request.customPresetName?.trim()||preset.name):preset.name,teamMode,scoreDirection:request.scoreDirection??preset.direction,targetScore:nullableNumber(request.targetScore??preset.defaultTarget),thresholdRule:request.thresholdRule??preset.thresholdRule,scoreMode:request.scoreMode??preset.scoreMode,roundLimit:nullableNumber(request.roundLimit??preset.roundLimit),roundCount:0,status:'ACTIVE',outcome:null,players,rounds:[],createdAt:now,updatedAt:now}
    if(finishCurrent){
      addHistory(state,{...state.currentGame,status:'FINISHED',outcome:null,updatedAt:nextTimestamp(state.currentGame)})
    }
    state.currentGame=game
    writeState(state)
    return publicGame(game)
  },
  async deleteGame(id){
    const state=readState()
    if(state.currentGame?.id===id) state.currentGame=null
    else {const before=state.historyGames.length;state.historyGames=state.historyGames.filter(game=>game.id!==id);if(state.historyGames.length===before)throw notFound()}
    writeState(state)
  },
  async rematchGame(id,expected){
    const state=readState(), source=requireGame(state,id)
    checkVersion(source,expected)
    if(source.status!=='FINISHED')throw conflict('Finish this game before starting a rematch.')
    if(state.currentGame) throw conflict('Finish or delete the current game before starting a rematch.')
    const now=new Date().toISOString(), nextId=uuid()
    const next={...source,id:nextId,status:'ACTIVE',outcome:null,roundCount:0,rounds:[],players:source.players.map(player=>({...player,id:uuid(),totalScore:0})),createdAt:now,updatedAt:now}
    state.currentGame=next
    writeState(state)
    return publicGame(next)
  },
  async addRound(id,request,expected){
    const state=readState(), game=requireGame(state,id)
    checkVersion(game,expected)
    if(game.status==='FINISHED') throw conflict('Reopen the game before adding a round')
    if(!request.scores?.length) throw bad('scores must not be empty')
    if((request.note?.length||0)>240) throw bad('note must be at most 240 characters')
    const evaluation=await evaluateRound(game,request)
    const now=nextTimestamp(game), roundId=uuid()
    const deltas=evaluation.scores.map(score=>({playerId:score.playerId,points:score.points}))
    for(const delta of deltas) game.players.find(player=>player.id===delta.playerId).totalScore+=delta.points
    game.roundCount+=1
    const round={id:roundId,roundNumber:game.roundCount,ruleCode:request.ruleCode||null,note:request.note?.trim()||null,createdAt:now,inputData:clone(request),scores:deltas.map(delta=>roundScore(game,delta)),_deltas:deltas}
    game.rounds.unshift(round)
    game.status=evaluation.finished?'FINISHED':'ACTIVE'
    game.outcome=evaluation.outcome??null
    game.updatedAt=now
    if(game.status==='FINISHED'){state.currentGame=null;addHistory(state,game)}else state.currentGame=game
    writeState(state)
    return mutation(game,{round:publicRound(round)})
  },
  async updateRound(id,roundId,request,expected){
    const state=readState(), source=requireGame(state,id)
    if(!request.scores?.length) throw bad('scores must not be empty')
    if((request.note?.length||0)>240) throw bad('note must be at most 240 characters')
    checkVersion(source,expected)
    const manuallyFinished=source.status==='FINISHED'&&!source.outcome
    if(!source.rounds.some(round=>round.id===roundId)) throw notFound()
    const editedNumber=source.rounds.find(round=>round.id===roundId).roundNumber
    const originals=source.rounds.filter(round=>round.roundNumber>=editedNumber).slice().sort((a,b)=>a.roundNumber-b.roundNumber)
    const game=source // readState already returned an isolated snapshot
    for(const original of originals)for(const delta of original._deltas||[])game.players.find(player=>player.id===delta.playerId).totalScore-=delta.points
    game.rounds=game.rounds.filter(round=>round.roundNumber<editedNumber);game.roundCount=editedNumber-1;game.status='ACTIVE';game.outcome=null
    const replayed=[]
    const needsContracts=game.presetCode.startsWith('trex')
    for(let index=0;index<originals.length;index+=1){
      const original=originals[index]
      const input=original.id===roundId?request:original.inputData
      if(!input)throw conflict('An older round cannot be replayed. Undo it and enter it again before editing earlier rounds.')
      const evaluation=await evaluateRound(game,input)
      if(evaluation.finished&&index<originals.length-1)throw conflict('This change would end the game before a later round. Undo the later rounds first.')
      const deltas=evaluation.scores.map(score=>({playerId:score.playerId,points:score.points}))
      for(const delta of deltas) game.players.find(player=>player.id===delta.playerId).totalScore+=delta.points
      game.roundCount+=1
      const replayedRound={id:original.id,roundNumber:original.roundNumber,ruleCode:input.ruleCode||null,note:input.note?.trim()||null,createdAt:original.createdAt,inputData:clone(input),scores:deltas.map(delta=>roundScore(game,delta)),_deltas:deltas}
      if(needsContracts)game.rounds.unshift(replayedRound)
      else replayed.push(replayedRound)
      game.status=evaluation.finished?'FINISHED':'ACTIVE'
      game.outcome=evaluation.outcome??null
    }
    if(!needsContracts)game.rounds=replayed.reverse().concat(game.rounds)
    if(manuallyFinished)game.status='FINISHED'
    if(game.status==='ACTIVE'&&state.currentGame&&state.currentGame.id!==id)throw conflict('Finish or delete the current game before reopening this one.')
    game.updatedAt=nextTimestamp(game)
    saveGameInSlot(state,game)
    writeState(state)
    return publicGame(game)
  },
  async undoRound(id,expectedRoundId,expected){
    const state=readState(), game=requireGame(state,id), round=game.rounds[0]
    checkVersion(game,expected)
    if(state.currentGame?.id!==id||game.status!=='ACTIVE'||(expectedRoundId&&round?.id!==expectedRoundId))throw stale()
    if(!round) throw conflict('There is no round to undo')
    for(const delta of round._deltas||[]) game.players.find(player=>player.id===delta.playerId).totalScore-=delta.points
    game.rounds.shift(); game.roundCount=Math.max(0,game.roundCount-1); game.status='ACTIVE'; game.outcome=null; game.updatedAt=nextTimestamp(game)
    saveGameInSlot(state,game)
    writeState(state)
    return mutation(game,{removedRoundId:round.id})
  },
  async setStatus(id,status,expected){
    if(!['ACTIVE','FINISHED'].includes(status)) throw bad('Unknown game status')
    const state=readState(), game=requireGame(state,id)
    checkVersion(game,expected)
    if(status===game.status)return mutation(game)
    if(status==='ACTIVE'&&state.currentGame&&state.currentGame.id!==id) throw conflict('Finish or delete the current game before reopening this one.')
    game.status=status; game.outcome=null; game.updatedAt=nextTimestamp(game)
    if(status==='ACTIVE'){state.currentGame=game;state.historyGames=state.historyGames.filter(item=>item.id!==id)}
    else {addHistory(state,game);if(state.currentGame?.id===id)state.currentGame=null}
    writeState(state)
    return mutation(game)
  },
  exportData(){
    return localStorage.getItem(STORAGE_KEY)??localStorage.getItem(LEGACY_STORAGE_KEY)??JSON.stringify(EMPTY_STATE)
  },
  importData(raw){
    let state
    try{state=JSON.parse(raw)}catch{throw bad('The backup file is not valid JSON')}
    const normalized=normalizeState(state);if(!normalized)throw bad('This is not a Levant Score local backup')
    writeState(normalized)
  },
}

const writes=new Set(['createGame','deleteGame','rematchGame','addRound','updateRound','undoRound','setStatus','importData'])
export const localGameRepository=Object.fromEntries(Object.entries(repository).map(([name,method])=>
  [name,writes.has(name)?(...args)=>serialize(()=>method(...args)):method]
))

function nextTimestamp(game){
  return new Date(Math.max(Date.now(),Date.parse(game.updatedAt)+1)).toISOString()
}
function stale(){return conflict('The game changed. Refresh and try again.')}
function checkVersion(game,expected){if(expected&&expected!==game.updatedAt)throw stale()}

function roundScore(game,delta){const player=game.players.find(item=>item.id===delta.playerId);if(game.scoreMode==='INDIVIDUAL')return {key:player.id,name:player.name,points:delta.points};const members=game.players.filter(item=>item.teamNumber===player.teamNumber);return {key:`team-${player.teamNumber}`,name:members.map(item=>item.name).join(' & '),points:delta.points}}
function mutation(game,extra={}){return {status:game.status,standings:calculateStandings(game),outcome:game.outcome??null,roundCount:game.roundCount,updatedAt:game.updatedAt,round:null,removedRoundId:null,...extra}}
function summary(game){
  const {players,rounds,...metadata}=game
  return {...metadata,standings:calculateStandings(game)}
}
function publicGame(game){
  return {...summary(game),players:game.players.map(({totalScore:_,...player})=>player),
    rounds:game.rounds.slice(0,HISTORY_PAGE_SIZE).map(publicRound),hasMoreRounds:game.rounds.length>HISTORY_PAGE_SIZE}
}
function publicRound(round){const {_deltas:_,...item}=round;return clone(item)}

function validateCreate(request,preset){
  ensure(request.title?.trim()&&request.title.trim().length<=120,'Game name is required and must be at most 120 characters')
  ensure(preset.allowedPlayerCounts.includes(request.players?.length),preset.allowedPlayerCounts.length===1?`${preset.name} requires exactly ${preset.allowedPlayerCounts[0]} players`:`Choose ${preset.allowedPlayerCounts.join(' or ')} players for ${preset.name}`)
  ensure(request.players.every(player=>player.name?.trim()&&player.name.trim().length<=60),'Every player needs a name of at most 60 characters')
  ensure((request.customPresetName?.trim().length??0)<=80,'Game type must be at most 80 characters')
  const teamMode=request.teamMode??preset.teamMode
  const target=nullableNumber(request.targetScore??preset.defaultTarget)
  const threshold=request.thresholdRule??preset.thresholdRule
  ensure(target===null?threshold==='NONE':target>0,'Enter a positive target score')
  if(preset.code==='custom')ensure(((request.scoreMode??preset.scoreMode)==='TEAM')===teamMode,'Choose a matching score mode')
  if(teamMode)ensure(new Set(request.players.map(player=>Number(player.teamNumber))).size>=2,'Choose at least two teams')
  if(teamMode){ensure(request.players.every(player=>Number.isInteger(Number(player.teamNumber))&&Number(player.teamNumber)>0),'Choose a team for every player');if(preset.code!=='custom'){const counts=[...new Set(request.players.map(player=>Number(player.teamNumber)))].map(team=>request.players.filter(player=>Number(player.teamNumber)===team).length);ensure(counts.length===2&&counts[0]===counts[1],'Both teams must have the same number of players.')}}
}

function saveGameInSlot(state,game){if(game.status==='ACTIVE'){state.currentGame=game;state.historyGames=state.historyGames.filter(item=>item.id!==game.id)}else{addHistory(state,game);if(state.currentGame?.id===game.id)state.currentGame=null}}
function addHistory(state,game){state.historyGames=[game,...state.historyGames.filter(item=>item.id!==game.id)].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,HISTORY_GAME_LIMIT)}
function requireGame(state,id){const game=state.currentGame?.id===id?state.currentGame:state.historyGames.find(item=>item.id===id);if(!game)throw notFound();return game}
const snapshots=new WeakMap()
function readState(){
  const current=localStorage.getItem(STORAGE_KEY)
  const raw=current??localStorage.getItem(LEGACY_STORAGE_KEY)
  if(raw===null){
    const state=clone(EMPTY_STATE)
    snapshots.set(state,null)
    return state
  }
  try{
    const state=normalizeState(JSON.parse(raw))
    if(state){snapshots.set(state,current);return state}
  }catch{}
  throw new Error('Cannot read saved games. Export a backup before resetting storage.')
}
function normalizeState(state){
  if(state?.version===1&&'historyGame' in state){
    state={version:2,currentGame:state.currentGame??null,historyGames:state.historyGame?[state.historyGame]:[]}
  }
  if(state?.version!==2||!Array.isArray(state.historyGames))return null
  const games=state.currentGame==null?state.historyGames:[state.currentGame,...state.historyGames]
  for(const game of games){
    if(!game?.id||!Array.isArray(game.players)||!Array.isArray(game.rounds)||!game.players.length)return null
    if(!game.players.every(player=>player?.id&&typeof player.name==='string'))return null
    if(!game.rounds.every(round=>round?.id&&Array.isArray(round.scores)))return null
  }
  return {...state,historyGames:state.historyGames.slice(0,HISTORY_GAME_LIMIT)}
}
function writeState(state){
  if(snapshots.has(state)&&snapshots.get(state)!==localStorage.getItem(STORAGE_KEY))throw stale()
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state))}catch(error){throw new Error(error?.name==='QuotaExceededError'?'Browser storage is full. Export or delete a game and try again.':'Could not save this game on this device.')}}
function ensure(condition,message){if(!condition)throw bad(message)}
function bad(message){return new Error(message)}
function conflict(message){return new Error(message)}
function notFound(){return new Error('Game not found')}
function clone(value){return typeof structuredClone==='function'?structuredClone(value):JSON.parse(JSON.stringify(value))}
function uuid(){return globalThis.crypto?.randomUUID?.()||`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`}
