import { api } from './api'
import { localGameRepository } from './localGameRepository'
import { getStorageMode } from './runtime'

function revision(updatedAt,roundId){
  const query=new URLSearchParams()
  if(updatedAt)query.set('expectedUpdatedAt',updatedAt)
  if(roundId)query.set('expectedRoundId',roundId)
  return query.size?'?'+query:''
}

const apiRepository={
  getPresets:()=>api('/presets'),
  listGames:({status='ACTIVE',page=1,size=6}={})=>api(`/games?status=${status}&page=${page}&size=${size}`),
  getGame:id=>api(`/games/${id}`),
  listRounds:(id,{beforeRound,limit=20}={})=>api(`/games/${id}/rounds?beforeRound=${beforeRound??2147483647}&limit=${limit}`),
  createGame:request=>api('/games',{method:'POST',body:JSON.stringify(request)}),
  deleteGame:id=>api(`/games/${id}`,{method:'DELETE'}),
  rematchGame:(id,expected)=>api(`/games/${id}/rematch`+revision(expected),{method:'POST'}),
  addRound:(id,request,expected)=>api(`/games/${id}/rounds`+revision(expected),{method:'POST',body:JSON.stringify(request)}),
  updateRound:(id,roundId,request,expected)=>api(`/games/${id}/rounds/${roundId}`+revision(expected),{method:'PATCH',body:JSON.stringify(request)}),
  undoRound:(id,roundId,expected)=>api(`/games/${id}/rounds/latest`+revision(expected,roundId),{method:'DELETE'}),
  setStatus:(id,status,expected)=>api(`/games/${id}/status`+revision(expected),{method:'PATCH',body:JSON.stringify({status})}),
}

const currentRepository=()=>getStorageMode()==='local'?localGameRepository:apiRepository
export const gameRepository=Object.fromEntries(Object.keys(apiRepository).map(method=>[method,(...args)=>currentRepository()[method](...args)]))

