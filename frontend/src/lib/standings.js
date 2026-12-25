export function calculateStandings(game){
  const groups=new Map()
  for(const player of game.players){
    const key=game.scoreMode==='TEAM'?`team-${player.teamNumber}`:player.id
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(player)
  }
  const standings=[...groups].map(([key,members])=>({
    key,
    name:game.scoreMode==='TEAM'?members.map(player=>player.name).join(' & '):members[0].name,
    playerIds:members.map(player=>player.id),
    teamNumber:members[0].teamNumber,
    total:members.reduce((total,player)=>total+Number(player.totalScore||0),0),
    position:0,
  }))
  standings.sort((left,right)=>game.scoreDirection==='HIGH_WINS'?right.total-left.total:left.total-right.total)
  let rank=0
  return standings.map((standing,index)=>{
    if(standing.total!==standings[index-1]?.total)rank=index+1
    return {...standing,position:rank}
  })
}

// A winning partnership can include players who do not lead individually.
export function gameResult(game){
  const standings=game.standings||[]
  const automatic=game.status==='FINISHED'&&Boolean(game.outcome?.winnerPlayerIds?.length)
  const ids=new Set(game.outcome?.winnerPlayerIds)
  const rows=game.roundCount?standings.filter(row=>automatic
    ?row.playerIds.some(id=>ids.has(id))
    :row.total===standings[0].total):[]
  return {automatic,rows,name:rows.map(row=>row.name).join(' & '),total:rows.length&&rows.every(row=>row.total===rows[0].total)?rows[0].total:null}
}
