import { createContext, useContext } from 'react'
import type { JarStatus } from '../domain/engine'
import type { Account, AppState, Bani, ISODate, JarKind } from '../domain/types'

export type Route =
  | { name: 'home' }
  | { name: 'card' }
  | { name: 'cash' }
  | { name: 'quests' }
  | { name: 'plan' }
  | { name: 'jar'; id: string }
  | { name: 'edit'; id?: string; kind?: Exclude<JarKind, 'free'> }
  | { name: 'coin'; amount?: Bani; date?: ISODate; note?: string; account?: Account }
  | { name: 'settings' }

export interface Ctx {
  state: AppState
  update: (fn: (s: AppState) => AppState) => void
  replace: (s: AppState) => void
  today: ISODate
  statuses: JarStatus[]
  go: (r: Route) => void
  back: () => void
  sound: (name: 'coin' | 'jackpot' | 'click' | 'pay' | 'error') => void
}

export const AppCtx = createContext<Ctx>(null!)
export const useApp = () => useContext(AppCtx)
