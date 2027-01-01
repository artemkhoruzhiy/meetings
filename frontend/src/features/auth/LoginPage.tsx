import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { Button, FieldError, Form, Input, Label, Spinner, TextField } from '@heroui/react'
import { useLogin } from '@/api/auth'
import { AuthShell } from './AuthShell'
import { useAuthLocationState } from './authLocationState'
import { toFormErrors } from '@/lib/formErrors'
import { PasswordField } from '@/lib/PasswordField'

export function LoginPage() {
  const login = useLogin()
  const state = useAuthLocationState()
  const errors = toFormErrors(login.error)

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    login.mutate({ login: String(data.get('login')).trim(), password: String(data.get('password')) })
  }

  return (
    <AuthShell
      title="Log in"
      footer={
        <p>
          No account?{' '}
          <Link to="/register" state={{ from: state.from }} className="link min-h-11 underline">
            Create one
          </Link>
        </p>
      }
    >
      <Form className="flex flex-col gap-4" validationErrors={errors.fields} onSubmit={onSubmit}>
        {state.notice && (
          <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-sm text-success-soft-foreground">
            {state.notice}
          </p>
        )}
        <TextField
          isRequired
          fullWidth
          autoFocus
          name="login"
          defaultValue={state.login}
          validate={(v) => (v.trim() ? null : 'Enter your login')}
        >
          <Label>Login</Label>
          <Input className="min-h-11 sm:min-h-10" autoComplete="username" autoCapitalize="none" spellCheck={false} />
          <FieldError />
        </TextField>
        <PasswordField autoComplete="current-password" validate={(v) => (v ? null : 'Enter your password')} />
        {errors.form && (
          <p role="alert" className="text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Button type="submit" fullWidth size="lg" isPending={login.isPending}>
          {({ isPending }) => (
            <>
              {isPending && <Spinner color="current" size="sm" />}
              {isPending ? 'Logging in…' : 'Log in'}
            </>
          )}
        </Button>
      </Form>
    </AuthShell>
  )
}
