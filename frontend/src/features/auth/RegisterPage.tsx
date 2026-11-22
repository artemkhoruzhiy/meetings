import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, Description, FieldError, Form, Input, Label, Spinner, TextField } from '@heroui/react'
import { useLogin, useRegister, type Credentials } from '@/api/auth'
import { AuthShell } from './AuthShell'
import { useAuthLocationState, type AuthLocationState } from './authLocationState'
import { toFormErrors } from '@/lib/formErrors'
import { PasswordField } from './PasswordField'

const MIN_PASSWORD = 8

export function RegisterPage() {
  const register = useRegister()
  const login = useLogin()
  const navigate = useNavigate()
  const state = useAuthLocationState()
  const errors = toFormErrors(register.error, 'login')
  const isPending = register.isPending || login.isPending

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const credentials: Credentials = { login: String(data.get('login')).trim(), password: String(data.get('password')) }
    register.mutate(credentials, {
      // Logging in sets the token and AuthShell redirects. If only the login fails, the account still exists,
      // so send the user to the login page instead of showing an error that invites a doomed retry.
      onSuccess: () =>
        login.mutate(credentials, {
          onError: () =>
            navigate('/login', {
              state: {
                from: state.from,
                login: credentials.login,
                notice: 'Your account was created. Log in to continue.',
              } satisfies AuthLocationState,
            }),
        }),
    })
  }

  return (
    <AuthShell
      title="Create account"
      footer={
        <p>
          Already have an account?{' '}
          <Link to="/login" state={{ from: state.from }} className="link min-h-11 underline">
            Log in
          </Link>
        </p>
      }
    >
      <Form className="flex flex-col gap-4" validationErrors={errors.fields} onSubmit={onSubmit}>
        <TextField isRequired fullWidth autoFocus name="login" validate={(v) => (v.trim() ? null : 'Enter a login')}>
          <Label>Login</Label>
          <Input
            className="min-h-11 sm:min-h-10"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={50}
          />
          <Description>The name you will log in with. Up to 50 characters.</Description>
          <FieldError />
        </TextField>
        <PasswordField
          autoComplete="new-password"
          description={`At least ${MIN_PASSWORD} characters.`}
          validate={(v) => {
            if (!v) return 'Enter a password'
            if (v.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters`
            return null
          }}
        />
        {errors.form && (
          <p role="alert" className="text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Button type="submit" fullWidth size="lg" isPending={isPending}>
          {({ isPending }) => (
            <>
              {isPending && <Spinner color="current" size="sm" />}
              {isPending ? 'Creating account…' : 'Create account'}
            </>
          )}
        </Button>
      </Form>
    </AuthShell>
  )
}
