import { useEffect, useState, useRef } from 'react'
import './App.css'
import Randomize from './programs/Randomize'
import { readableStateVersion } from './programs/RandomizeState'
import { burstEmojiNotif } from './programs/Burst.tsx'

function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const item = localStorage.getItem(key)
      return item ? JSON.parse(item) : initialValue
    } catch {
      return initialValue
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* ignore write errors */
    }
  }, [key, value])

  return [value, setValue]
}

// Shown instead of the program when its state is a version this build can't
// read, usually a newer one. The program isn't mounted, so nothing writes over
// the state; a newer build reads it.
function UnreadableState({ version }) {
  const copy = () => navigator.clipboard.writeText(localStorage.getItem('programState') || '')
    .then(() => burstEmojiNotif('📋'), e => { console.warn('copy failed', e); burstEmojiNotif('❌') })
  return (
    <div className="p-4 text-center">
      <p>The saved state is version {version}, which this build can't read. It is left as it is: reload to get a newer build.</p>
      <p><a className="select-none" onClick={copy}>📋 copy state</a></p>
    </div>
  )
}

function App() {
  const [state, setState] = useLocalStorage('programState', {})

  const advanceRef = useRef(null)

  useEffect(() => {
    // Keys typed into a field are text, not next/prev.
    const handleKey = (e) => {
      const t = e.target
      if (t instanceof HTMLElement && (t.isContentEditable || t.matches('input, textarea, select'))) return
      button(e, e.key)
    }
    addEventListener('keydown', handleKey)

    return () => {
      removeEventListener('keydown', handleKey)
    }
  }, [])

  const programName = 'randomize'
  const setProgramState = programName => nextProgramState => {
    setState(state => ({
      ...state,
      [programName]: nextProgramState instanceof Function ? nextProgramState(state[programName]) : nextProgramState
    }))
  }

  const setItem = (advance, event) => {
    if (advanceRef.current) advanceRef.current(advance, event)
  }

  function button(event, key) {
    if (key == 'ArrowRight' || key == 'PageUp' || key == 'ArrowDown' || key == 'Enter' || key == ' ') {
      setItem('next', event)
    } else if (key == 'ArrowLeft' || key == 'PageDown' || key == 'ArrowUp') {
      setItem('prev', event)
    } else {
      setItem(false, event)
    }
  }

  return (
    <div className="app">
      <div className="flex flex-col h-dvh">
        <div className="randomize wrap flex-1 min-h-0 flex flex-col items-center justify-between">
          {readableStateVersion(state[programName]?.version)
            ? <Randomize
              state={state[programName]}
              setState={setProgramState(programName)}
              advanceRef={advanceRef}
            />
            : <UnreadableState version={state[programName].version} />}
        </div>
      </div>
    </div>
  )
}

export default App
