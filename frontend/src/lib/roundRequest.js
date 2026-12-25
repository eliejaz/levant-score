const fields={
  '400':['bid','made'],
  tarneeb:[],
  chinese:['cardsLeft'],
  hand:['cardPoints'],
  basra:['cardPoints','basras','majority'],
  belote:['cardPoints','bonusPoints'],
  quatorze:['cardPoints','jokers'],
}
const contracts={
  KING:['kingHearts'],QUEENS:['queens'],DIAMONDS:['diamonds'],COLLECTIONS:['tricks'],
  COMPLEX:['kingHearts','queens','diamonds','tricks'],TREX:['finishPosition'],
}

// Only send fields belonging to this game. The API accepts numbers or null,
// whereas an unfinished input in the form is represented by an empty string.
export function roundRequestFor(game,participants,entries,options){
  const code=game.presetCode
  const trex=code.startsWith('trex')
  const keys=trex?contracts[options.ruleCode]:fields[code]??['points']
  const scores=participants.map(player=>{
    const score=game.scoreMode==='TEAM'?{teamNumber:player.teamNumber}:{playerId:player.playerIds[0]}
    const entry=entries[player.key]
    for(const key of keys){
      const value=entry[key]
      score[key]=value===''?null:value
    }
    return score
  })
  const request={scores}
  if(trex)request.ruleCode=options.ruleCode
  if(code==='tarneeb'){
    request.bidderTeam=options.bidderTeam
    request.bid=options.contractBid===''?null:options.contractBid
    request.tricks=options.contractTricks===''?null:options.contractTricks
  }
  if(code==='quatorze'){
    request.quatorzeWinnerPlayerId=options.quatorzeWinner||null
    request.quatorzeAllAtOnce=options.quatorzeAllAtOnce
  }
  if(code.endsWith('-shown')){
    const {queen,tenDiamonds}=options.openLeekha
    if(queen.shown){
      request.leekhaShownByPlayerId=queen.shownBy
      request.leekhaCapturedByPlayerId=queen.capturedBy
    }
    if(tenDiamonds.shown){
      request.leekhaTenDiamondsShownByPlayerId=tenDiamonds.shownBy
      request.leekhaTenDiamondsCapturedByPlayerId=tenDiamonds.capturedBy
    }
  }
  return request
}
