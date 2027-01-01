import { useState } from 'react'
import { Button, Description, FieldError, InputGroup, Label, TextField, type TextFieldProps } from '@heroui/react'

interface Props extends Pick<TextFieldProps, 'isInvalid' | 'isReadOnly' | 'onChange'> {
  name?: string
  label?: string
  autoComplete: 'current-password' | 'new-password'
  description?: string
  validate: (value: string) => string | null
}

/**
 * Password input with a show/hide toggle. Paste and password managers keep working. It has no maxLength: that would
 * silently cut off a pasted password, and the user would save another one than they think.
 */
export function PasswordField({
  name = 'password',
  label = 'Password',
  autoComplete,
  description,
  validate,
  ...fieldProps
}: Props) {
  const [visible, setVisible] = useState(false)

  return (
    <TextField
      {...fieldProps}
      isRequired
      fullWidth
      name={name}
      type={visible ? 'text' : 'password'}
      validate={validate}
    >
      <Label>{label}</Label>
      <InputGroup fullWidth className="min-h-11 sm:min-h-10">
        <InputGroup.Input autoComplete={autoComplete} spellCheck={false} />
        <InputGroup.Suffix className="border-s-transparent px-0.5">
          <Button
            isIconOnly
            variant="ghost"
            size="sm"
            className="size-11 sm:size-9"
            aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            onPress={() => setVisible((v) => !v)}
          >
            {visible ? <EyeOffIcon /> : <EyeIcon />}
          </Button>
        </InputGroup.Suffix>
      </InputGroup>
      {description && <Description>{description}</Description>}
      <FieldError />
    </TextField>
  )
}

const iconProps = {
  'aria-hidden': true,
  className: 'size-4',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  viewBox: '0 0 24 24',
} as const

function EyeIcon() {
  return (
    <svg {...iconProps}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg {...iconProps}>
      <path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.2 3.2M6.6 6.6A17.4 17.4 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="m2 2 20 20" />
    </svg>
  )
}
