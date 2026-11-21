import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { Card } from '@heroui/react'
import { useIsAuthenticated } from '@/api/token'
import { useAuthLocationState } from './authLocationState'

/** Page frame for the public auth pages. Sends users who are already logged in to where they were going. */
export function AuthShell({ title, children, footer }: { title: string; children: ReactNode; footer: ReactNode }) {
  const isAuthenticated = useIsAuthenticated()
  const { from } = useAuthLocationState()

  if (isAuthenticated) return <Navigate to={from ?? '/meetings'} replace />

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-8 text-foreground">
      <title>{`${title} · Meetings`}</title>
      <Card className="w-full max-w-sm p-6">
        <Card.Header>
          <h1 className="text-xl font-semibold">{title}</h1>
        </Card.Header>
        <Card.Content>{children}</Card.Content>
        <Card.Footer className="justify-center text-sm text-muted">{footer}</Card.Footer>
      </Card>
    </main>
  )
}
