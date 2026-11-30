import { useCallback, useEffect, useState } from 'react'
import type { AppState } from './types'

const KEY = 'borcanel:v1'

export function initialState(today: string): AppState {
  return {
    version: 1,
    settings: { currency: 'RON', payIntervalDays: 7, surplusJarId: 'liber' },
    jars: [{ id: 'liber', name: 'Liber de cheltuit', emoji: '🪙', kind: 'free', amount: 0, priority: 'flexible', createdAt: today }],
    transactions: [],
  }
}

export function loadState(today: string): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AppState
      if (parsed.version === 1) return parsed
    }
  } catch {
    /* stocare indisponibilă – pornim de la zero */
  }
  return initialState(today)
}

export function saveState(s: AppState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* ignorăm; exportul rămâne backup-ul sigur */
  }
}

export function useAppState(today: string) {
  const [state, setState] = useState<AppState>(() => loadState(today))
  useEffect(() => saveState(state), [state])
  const update = useCallback((fn: (s: AppState) => AppState) => setState((s) => fn(s)), [])
  return [state, update, setState] as const
}

export const newId = () => crypto.randomUUID()

export function exportJSON(s: AppState): string {
  return JSON.stringify(s, null, 2)
}

export function importJSON(text: string): AppState {
  const s = JSON.parse(text) as AppState
  if (s.version !== 1 || !Array.isArray(s.jars) || !Array.isArray(s.transactions)) throw new Error('Fișier invalid')
  return s
}
