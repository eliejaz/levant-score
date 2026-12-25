import { useState } from 'react'
import { parseScoreInteger } from '../lib/scoreInteger.js'

export default function ScoreInput({value,onChange,min=0,max=2147483647,clearOnFocus=false,...props}){
  // Keep incomplete edits out of previews and saved scores.
  const [draft,setDraft]=useState(null)
  const signed=min<0
  const change=event=>{
    const text=event.target.value
    if(text===''||(signed&&text==='-')){
      if(clearOnFocus||text==='-')setDraft(text)
      else onChange('')
      return
    }
    const number=parseScoreInteger(text,signed)
    if(number===null)return
    setDraft(null)
    onChange(number)
  }
  const step=event=>{
    if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return
    event.preventDefault()
    const next=Number(value||0)+(event.key==='ArrowUp'?1:-1)
    setDraft(null)
    onChange(Math.max(min,Math.min(max,next)))
  }
  return <input {...props} type="text" inputMode="numeric" dir="ltr"
    pattern={signed?'-?[0-9]+':'[0-9]+'} value={draft??value??''}
    onFocus={()=>{if(clearOnFocus)setDraft('')}} onBlur={()=>setDraft(null)}
    onKeyDown={step} onChange={change}/>
}

export function ClearingNumberInput(props){
  return <ScoreInput {...props} clearOnFocus/>
}
