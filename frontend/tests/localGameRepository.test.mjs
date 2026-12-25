import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localGameRepository as games } from '../src/lib/localGameRepository.js'
import { gameResult } from '../src/lib/standings.js'
import { roundRequestFor } from '../src/lib/roundRequest.js'
import { gameError } from '../src/lib/gameError.js'
import { parseScoreInteger } from '../src/lib/scoreInteger.js'
import { calculateRoundTotals } from '../src/lib/roundHistory.js'

globalThis.localStorage=memoryStorage()
const rulesWasm=readFileSync(new URL('../public/game_rules.wasm',import.meta.url))
globalThis.fetch=async()=>new Response(rulesWasm,{status:200,headers:{'content-type':'application/wasm'}})

test.beforeEach(()=>localStorage.clear())

test('score input accepts whole numbers and only permits a minus for signed scores',()=>{
  assert.equal(parseScoreInteger('0',false),0)
  assert.equal(parseScoreInteger('12',false),12)
  assert.equal(parseScoreInteger('\u0661\u0662',false),12)
  assert.equal(parseScoreInteger('\u06f1\u06f2',false),12)
  assert.equal(parseScoreInteger('-12',true),-12)
  assert.equal(parseScoreInteger('-12',false),null)
  for(const value of ['','-','+2','e','1e2','2E-1','12abc','1.5','1,5','0x10',' 3','1 2','--2','2147483648',-2147483649,1.5,Infinity,NaN,true]){
    assert.equal(parseScoreInteger(value),null,String(value))
  }
})

test('non-integer targets, new scores and edited scores cannot be saved offline',async()=>{
  await assert.rejects(()=>games.createGame({...createRequest('custom'),targetScore:'1e2'}),/whole number/)
  const game=await games.createGame(createRequest('custom'))
  const request=points=>({scores:game.players.map((player,i)=>({playerId:player.id,points:i===0?points:0}))})
  await assert.rejects(()=>games.addRound(game.id,request('0x10')),/whole number/)
  const added=await games.addRound(game.id,request(-12))
  await assert.rejects(()=>games.updateRound(game.id,added.round.id,request('12abc')),/whole number/)
  const saved=await games.getGame(game.id)
  assert.equal(saved.roundCount,1)
  assert.equal(saved.rounds[0].inputData.scores[0].points,-12)
})

test('round history reconstructs every running score after each hand',()=>{
  const game={standings:[{key:'p1',total:15},{key:'p2',total:2}],rounds:[
    {id:'r2',roundNumber:2,scores:[{key:'p1',points:5},{key:'p2',points:-3}]},
    {id:'r1',roundNumber:1,scores:[{key:'p1',points:10},{key:'p2',points:5}]},
  ]}
  assert.deepEqual(calculateRoundTotals(game),{r2:{p1:15,p2:2},r1:{p1:10,p2:5}})
})

test('Leekha rejects partial hands and scores every player individually',async()=>{
  const game=await games.createGame(createRequest('leekha-team'))
  const scores=game.players.map((player,index)=>({playerId:player.id,points:[13,10,8,5][index]}))
  const result=await games.addRound(game.id,{scores})
  assert.equal(result.roundCount,1)
  assert.deepEqual(result.standings.map(item=>item.total),[5,8,10,13])
  await assert.rejects(()=>games.addRound(game.id,{scores:scores.map(score=>({...score,points:1}))}),/exactly 36 points/)
})

test('Open Leekha scores the Queen and Ten independently',async()=>{
  let game=await games.createGame(createRequest('leekha-solo-shown'))
  assert.equal(game.targetScore,201)
  let result=await games.addRound(game.id,{
    leekhaShownByPlayerId:game.players[0].id,
    leekhaCapturedByPlayerId:game.players[1].id,
    scores:game.players.map((player,index)=>({playerId:player.id,points:[5,13,10,8][index]})),
  })
  assert.deepEqual(result.round.scores.map(item=>item.points),[5,26,10,8])
  await games.deleteGame(game.id)

  game=await games.createGame(createRequest('leekha-team-shown'))
  result=await games.addRound(game.id,{
    leekhaShownByPlayerId:game.players[0].id,
    leekhaCapturedByPlayerId:game.players[1].id,
    leekhaTenDiamondsShownByPlayerId:game.players[1].id,
    leekhaTenDiamondsCapturedByPlayerId:game.players[1].id,
    scores:game.players.map((player,index)=>({playerId:player.id,points:[0,23,8,5][index]})),
  })
  assert.deepEqual(result.round.scores.map(item=>item.points),[0,56,8,5])
})

test('Chinese calculates penalties from cards left and plays to 100',async()=>{
  const game=await games.createGame(createRequest('chinese'))
  assert.equal(game.targetScore,100)
  assert.equal(game.thresholdRule,'LOSE_AT_OR_ABOVE')
  const result=await games.addRound(game.id,{scores:game.players.map((player,index)=>({playerId:player.id,cardsLeft:[0,4,9,13][index]}))})
  assert.deepEqual(result.round.scores.map(item=>item.points),[0,4,18,40])
  await assert.rejects(()=>games.addRound(game.id,{scores:game.players.map(player=>({playerId:player.id,cardsLeft:2}))}),/exactly one player/)
})

test('Quatorze scores normal and all-at-once finishes automatically',async()=>{
  let game=await games.createGame(createRequest('quatorze'))
  assert.equal(game.targetScore,201)
  let result=await games.addRound(game.id,{
    quatorzeWinnerPlayerId:game.players[0].id,
    quatorzeAllAtOnce:false,
    scores:game.players.map((player,index)=>({playerId:player.id,cardPoints:[0,21,0,0][index],jokers:[0,0,1,1][index]})),
  })
  assert.deepEqual(result.round.scores.map(item=>item.points),[-30,21,25,25])
  await games.deleteGame(game.id)

  game=await games.createGame(createRequest('quatorze'))
  result=await games.addRound(game.id,{
    quatorzeWinnerPlayerId:game.players[0].id,
    quatorzeAllAtOnce:true,
    scores:game.players.map((player,index)=>({playerId:player.id,cardPoints:[0,21,0,0][index],jokers:[0,0,1,1][index]})),
  })
  assert.deepEqual(result.round.scores.map(item=>item.points),[-60,42,50,50])
})

test('400 uses bid values and made or missed signs',async()=>{
  const game=await games.createGame(createRequest('400'))
  const bids=[
    {playerId:game.players[0].id,bid:5,made:true},
    {playerId:game.players[1].id,bid:2,made:false},
    {playerId:game.players[2].id,bid:2,made:true},
    {playerId:game.players[3].id,bid:2,made:true},
  ]
  const result=await games.addRound(game.id,{scores:bids})
  assert.deepEqual(result.standings.map(item=>item.total),[10,2,2,-2])
})

test('400 outcome chooses the qualifying partnership, not the individual leader',async()=>{
  const game=await games.createGame(createRequest('400'))
  const backup=JSON.parse(games.exportData())
  backup.currentGame.players[0].totalScore=45
  backup.currentGame.players[1].totalScore=36
  backup.currentGame.players[2].totalScore=-10
  backup.currentGame.players[3].totalScore=1
  await games.importData(JSON.stringify(backup))
  const result=await games.addRound(game.id,{scores:[
    {playerId:game.players[0].id,bid:4,made:true},
    {playerId:game.players[1].id,bid:5,made:true},
    {playerId:game.players[2].id,bid:2,made:false},
    {playerId:game.players[3].id,bid:2,made:true},
  ]})
  assert.equal(result.status,'FINISHED')
  assert.equal(result.outcome.reason,'PLAYER_WITH_POSITIVE_PARTNER')
  assert.deepEqual(result.outcome.winnerPlayerIds,[game.players[1].id,game.players[3].id])
})

test('Tarneeb applies one team score per deal',async()=>{
  const game=await games.createGame(createRequest('tarneeb'))
  const result=await games.addRound(game.id,{bidderTeam:1,bid:8,tricks:6,scores:[{teamNumber:1},{teamNumber:2}]})
  assert.deepEqual(result.standings.map(item=>item.total),[7,-8])
  assert.deepEqual(result.round.scores.map(item=>item.points),[-8,7])
})

test('Trex, Basra, Belote, and Hand use the same preset formulas',async()=>{
  let game=await games.createGame(createRequest('trex'))
  let result=await games.addRound(game.id,{ruleCode:'KING',scores:game.players.map((player,index)=>({playerId:player.id,kingHearts:index===0?1:0}))})
  assert.deepEqual(result.round.scores.map(item=>item.points),[-75,0,0,0])
  await games.deleteGame(game.id)

  game=await games.createGame(createRequest('basra'))
  result=await games.addRound(game.id,{scores:[{teamNumber:1,cardPoints:7,basras:1,majority:true},{teamNumber:2,cardPoints:6,basras:0,majority:false}]})
  assert.deepEqual(result.standings.map(item=>item.total),[20,6])
  await games.deleteGame(game.id)

  game=await games.createGame(createRequest('belote'))
  result=await games.addRound(game.id,{scores:[{teamNumber:1,cardPoints:100,bonusPoints:20},{teamNumber:2,cardPoints:62,bonusPoints:0}]})
  assert.deepEqual(result.standings.map(item=>item.total),[120,62])
  await games.deleteGame(game.id)

  game=await games.createGame(createRequest('hand'))
  result=await games.addRound(game.id,{scores:game.players.map((player,index)=>({playerId:player.id,cardPoints:index*10}))})
  assert.deepEqual(result.standings.map(item=>item.total),[0,10,20,30])
})

test('local storage retains one active game and the latest ten finished games',async()=>{
  const first=await games.createGame(createRequest('custom'))
  await assert.rejects(()=>games.createGame(createRequest('custom')),/current game/)
  await games.setStatus(first.id,'FINISHED')
  const ids=[first.id]
  for(let index=0;index<10;index+=1){const game=await games.createGame(createRequest('custom'));ids.push(game.id);await games.setStatus(game.id,'FINISHED')}
  const page=await games.listGames({status:'FINISHED',size:20})
  assert.equal(page.totalItems,10)
  assert.equal(page.items[0].id,ids.at(-1))
  assert.ok(page.items[0].createdAt)
  assert.ok(!page.items.some(item=>item.id===first.id))
})

test('editing a saved hand replays its scores and standings',async()=>{
  const game=await games.createGame(createRequest('leekha-team'))
  const original={scores:game.players.map((player,index)=>({playerId:player.id,points:[13,10,8,5][index]}))}
  const added=await games.addRound(game.id,original)
  await games.addRound(game.id,{scores:game.players.map(player=>({playerId:player.id,points:9}))})
  const updated=await games.updateRound(game.id,added.round.id,{note:'corrected',scores:game.players.map((player,index)=>({playerId:player.id,points:[0,12,12,12][index]}))})
  assert.deepEqual(updated.standings.map(item=>item.total),[9,21,21,21])
  assert.equal(updated.roundCount,2)
  assert.equal(updated.rounds[1].note,'corrected')
  assert.deepEqual(updated.rounds[1].inputData.scores.map(item=>item.points),[0,12,12,12])
})

function scores(game,values){
  return {scores:game.players.map((p,i)=>({playerId:p.id,points:values[i]}))}
}

test('replacing a game is atomic on validation, quota and revision failures',async()=>{
  const old=await games.createGame(createRequest('custom'))
  const added=await games.addRound(old.id,scores(old,[5,9]))
  const current=await games.getGame(old.id)
  const next=createRequest('custom')
  await assert.rejects(games.createGame(next,old),/changed/)
  const invalid=createRequest('custom')
  invalid.players[0].name='a'.repeat(61)
  await assert.rejects(games.createGame(invalid,current),/60 characters/)
  const setItem=localStorage.setItem
  try{
    localStorage.setItem=()=>{throw new DOMException('full','QuotaExceededError')}
    await assert.rejects(games.createGame(next,current),/full/)
  }finally{localStorage.setItem=setItem}
  assert.equal((await games.getGame(old.id)).rounds[0].id,added.round.id)
  const created=await games.createGame(next,current)
  assert.equal((await games.listGames({})).items[0].id,created.id)
  assert.equal((await games.getGame(old.id)).status,'FINISHED')
  await assert.rejects(games.undoRound(old.id),/changed/)
  assert.equal((await games.getGame(created.id)).status,'ACTIVE')
})

test('overlapping adds serialize and stale undo cannot subtract twice',async()=>{
  const game=await games.createGame(createRequest('custom'))
  await Promise.all([games.addRound(game.id,scores(game,[1,3])),games.addRound(game.id,scores(game,[7,1]))])
  const saved=await games.getGame(game.id)
  assert.equal(saved.roundCount,2)
  assert.deepEqual(saved.standings.map(s=>s.total),[8,4])
  const undo=()=>games.undoRound(game.id,saved.rounds[0].id,saved.updatedAt)
  await undo()
  await assert.rejects(undo(),/changed/)
  assert.equal((await games.getGame(game.id)).roundCount,1)
})

test('editing a manually finished game preserves completion and other active game',async()=>{
  const a=await games.createGame(createRequest('custom'))
  const hand=scores(a,[10,5])
  const {round}=await games.addRound(a.id,hand)
  await games.setStatus(a.id,'FINISHED')
  const b=await games.createGame(createRequest('custom'))
  const edited=await games.updateRound(a.id,round.id,{...hand,note:'fixed'})
  assert.equal(edited.status,'FINISHED')
  assert.equal((await games.getGame(b.id)).status,'ACTIVE')
})

test('partnership winners are independent of individual rankings on dashboard and scoreboard',async()=>{
  const g=await games.createGame({...createRequest('leekha-team'),targetScore:20})
  await games.addRound(g.id,scores(g,[20,7,0,9]))
  const page=await games.listGames({status:'FINISHED'})
  assert.equal(page.items[0].standings[0].name,'P3')
  assert.equal(gameResult(page.items[0]).name,'P2 & P4')
  assert.equal(gameResult(await games.getGame(g.id)).name,'P2 & P4')
})

test('three-team loss ranks survivors by score, with shared first place for ties',async()=>{
  const setup={...createRequest('custom'),teamMode:true,scoreMode:'TEAM',scoreDirection:'LOW_WINS',
    thresholdRule:'LOSE_AT_OR_ABOVE',targetScore:10,players:[1,2,3].map(n=>({name:'P'+n,teamNumber:n}))}
  for(const [points,names] of [[[10,9,1],'P3'],[[10,1,1],'P2 & P3']]){
    const g=await games.createGame(setup)
    await games.addRound(g.id,{scores:points.map((points,i)=>({points,teamNumber:i+1}))})
    const game=await games.getGame(g.id)
    assert.equal(gameResult(game).name,names)
    if(points[1]===1)assert.deepEqual(game.standings.map(s=>s.position),[1,1,3])
  }
})

test('team scoring rejects duplicate partners, and counts respect individual bounds',async()=>{
  const game=await games.createGame(createRequest('belote'))
  await assert.rejects(games.addRound(game.id,{scores:[0,2].map(i=>({playerId:game.players[i].id,cardPoints:81,bonusPoints:0}))}),/per team/)
  await assert.rejects(games.addRound(game.id,{scores:[163,-1].map((cardPoints,i)=>({teamNumber:i+1,cardPoints,bonusPoints:0}))}),/Card points/)
  await games.deleteGame(game.id)
  const trex=await games.createGame(createRequest('trex'))
  await assert.rejects(games.addRound(trex.id,{ruleCode:'QUEENS',scores:trex.players.map((p,i)=>({playerId:p.id,queens:[5,-1,0,0][i]}))}),/Queens/)
})

test('setup requires positive automatic targets and separate opponents',async()=>{
  const request=createRequest('custom')
  for(const targetScore of [null,0,-1]){
    await assert.rejects(games.createGame({...request,targetScore,thresholdRule:'WIN_AT_OR_ABOVE'}),/positive target/)
  }
  await assert.rejects(games.createGame({...request,teamMode:true,scoreMode:'TEAM',players:request.players.map(p=>({...p,teamNumber:1}))}),/two teams/)
})

test('bad local state remains recoverable and cannot be silently overwritten',async()=>{
  localStorage.setItem('levant-score:local:v2','truncated')
  await assert.rejects(games.createGame(createRequest('custom')),/backup/)
  assert.equal(games.exportData(),'truncated')
})

test('round payload excludes inactive blank fields and supports signed and pending scores',()=>{
  const players=[{key:'a',playerIds:['id'],teamNumber:1}]
  const entries={a:{points:-3,cardPoints:0,cardsLeft:'',bid:2,queens:3}}
  const request=code=>roundRequestFor({presetCode:code,scoreMode:'INDIVIDUAL'},players,entries,{ruleCode:'QUEENS'})
  assert.deepEqual(request('custom'),{scores:[{playerId:'id',points:-3}]})
  assert.deepEqual(request('trex'),{ruleCode:'QUEENS',scores:[{playerId:'id',queens:3}]})
  assert.deepEqual(request('chinese'),{scores:[{playerId:'id',cardsLeft:null}]})
  assert.match(gameError('Tarneeb bids must be from 7 to 13',true),/طرنيب/)
})

function createRequest(code){
  const team=['400','tarneeb','leekha-team','leekha-team-shown','basra','belote'].includes(code)
  const count=code==='custom'?2:4
  return {title:code,presetCode:code,players:Array.from({length:count},(_,index)=>({name:`P${index+1}`,teamNumber:team?(index%2)+1:null}))}
}

function memoryStorage(){
  const data=new Map()
  return {getItem:key=>data.has(key)?data.get(key):null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key),clear:()=>data.clear()}
}

