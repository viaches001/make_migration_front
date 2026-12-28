import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import type { RunMode } from '@/lib/api'
import { cn } from '@/lib/format'

export function AppShell() {
  const { pathname } = useLocation()
  const isDetail = pathname.startsWith('/scenarios/')
  // Every page load starts live. Practice only changes runs started from this page.
  const [mode, setMode] = useState<RunMode>('production')

  function chooseMode(next: RunMode) {
    setMode(next)
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#f7f6f2] text-helm-900">
      <header className="sticky top-0 z-40 shrink-0 border-b border-helm-100/80 bg-white/90 backdrop-blur">
        <div className="flex h-14 items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <img
              src="/images/helmsman-icon.png"
              alt="Helmsman"
              className="h-9 w-9 rounded-full object-cover shadow-sm"
            />
            <div>
              <p className="font-display text-sm font-semibold tracking-tight text-helm-600">
                Helmsman
              </p>
              <p className="text-xs text-helm-400">Inventory</p>
            </div>
          </Link>

          <nav className="flex items-center gap-1">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                [
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition',
                  isActive
                    ? 'bg-helm-50 text-helm-600'
                    : 'text-helm-400 hover:bg-helm-50 hover:text-helm-600',
                ].join(' ')
              }
            >
              Home
            </NavLink>
            <NavLink
              to="/settings"
              className={({ isActive }) =>
                [
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition',
                  isActive
                    ? 'bg-helm-50 text-helm-600'
                    : 'text-helm-400 hover:bg-helm-50 hover:text-helm-600',
                ].join(' ')
              }
            >
              Settings
            </NavLink>
          </nav>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Practice or live"
              className="flex rounded-full border border-helm-100 bg-helm-50 p-0.5"
            >
              <button
                type="button"
                aria-pressed={mode === 'test'}
                onClick={() => chooseMode('test')}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-semibold',
                  mode === 'test' ? 'bg-white text-helm-700 shadow-sm' : 'text-helm-400 hover:text-helm-600',
                )}
              >
                Practice
              </button>
              <button
                type="button"
                aria-pressed={mode === 'production'}
                onClick={() => chooseMode('production')}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-semibold',
                  mode === 'production' ? 'bg-helm-600 text-white shadow-sm' : 'text-helm-400 hover:text-helm-600',
                )}
              >
                Live
              </button>
            </div>
            <img
              src="/images/helmsman-icon.png"
              alt=""
              className="h-8 w-8 rounded-full object-cover"
            />
          </div>
        </div>
      </header>

      <main
        className={cn(
          'flex min-h-0 flex-1 flex-col',
          isDetail
            ? 'min-h-0 overflow-hidden'
            : 'mx-auto w-full max-w-[1600px] overflow-auto px-4 py-6 sm:px-6',
        )}
      >
        <Outlet context={{ mode }} />
      </main>
    </div>
  )
}
