// Scores and targets are signed 32-bit integers in the rules engine and API.
export function parseScoreInteger(value,allowNegative=true){
  if(typeof value==='string'){
    const digits=value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g,digit=>String(digit.charCodeAt(0)&15))
    if(!/^-?[0-9]+$/.test(digits)||(!allowNegative&&digits.startsWith('-')))return null
    value=Number(digits)
  }
  return Number.isInteger(value)&&value>=(allowNegative?-2147483648:0)&&value<=2147483647?value:null
}

export function nullableNumber(value){
  if(value==null||value==='')return null
  const number=parseScoreInteger(value)
  if(number===null)throw new Error('Enter a whole number')
  return number
}
