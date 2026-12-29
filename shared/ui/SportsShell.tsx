'use client'

import Link from 'next/link'
import { createContext, useContext, type ReactNode } from 'react'

export const SportsShell = createContext(false)

export function AppHome({ className, children }: { className: string; children: ReactNode }) {
  return useContext(SportsShell)
    ? <a href="/" className={className} aria-label="返回运动首页">{children}</a>
    : <Link href="/" className={className} aria-label="返回应用中心">{children}</Link>
}

export function SportsShellProvider({ active, children }: { active: boolean; children: ReactNode }) {
  return <SportsShell.Provider value={active}>{children}</SportsShell.Provider>
}
