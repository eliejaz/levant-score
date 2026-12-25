import { useLayoutEffect, useRef } from 'react'

export default function Modal({children,onClose,labelledBy}){
  const ref=useRef(null)
  useLayoutEffect(()=>{
    const dialog=ref.current
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  return <dialog ref={ref} className="modal-backdrop" aria-labelledby={labelledBy}
    onCancel={event=>{event.preventDefault();onClose()}}
    onMouseDown={event=>{if(event.target===event.currentTarget)onClose()}}>
    {children}
  </dialog>
}
