import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { Fragment, type Ref } from 'react'
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from '@/components/ui/input-otp'
import type { ControlProps } from './FormField'

type CodeInputProps = Partial<ControlProps> & {
  /** 8 for emailed codes, 6 for an authenticator app's. */
  length: 6 | 8
  value: string
  onChange: (value: string) => void
  /** Called once the last digit is typed or pasted. */
  onComplete?: (value: string) => void
  onBlur?: () => void
  disabled?: boolean
  name?: string
  /** The hidden input that takes the typing: lets a form focus it (setFocus). */
  ref?: Ref<HTMLInputElement>
}

/**
 * A one-time code, digit by digit, in two halves. A paste such as "1234 5678" or
 * "1234-5678" keeps only the digits. Stretches to the form's width, so 8 digits fit a
 * 360 px phone.
 */
export function CodeInput({
  length,
  value,
  onChange,
  onComplete,
  onBlur,
  disabled,
  name,
  ref,
  ...control
}: CodeInputProps) {
  const half = length / 2
  const invalid = control['aria-invalid']
  return (
    <InputOTP
      {...control}
      ref={ref}
      name={name}
      maxLength={length}
      pattern={REGEXP_ONLY_DIGITS}
      inputMode="numeric"
      autoComplete="one-time-code"
      pasteTransformer={(pasted) => pasted.replace(/\D/g, '')}
      value={value}
      onChange={onChange}
      onComplete={onComplete}
      onBlur={onBlur}
      disabled={disabled}
      containerClassName="w-full gap-2"
    >
      {[0, 1].map((group) => (
        <Fragment key={group}>
          {group === 1 && <InputOTPSeparator className="text-muted-foreground" />}
          <InputOTPGroup className="min-w-0 flex-1">
            {Array.from({ length: half }, (_, i) => (
              <InputOTPSlot
                key={i}
                index={group * half + i}
                aria-invalid={invalid}
                className="h-11 w-auto min-w-0 flex-1 text-base tabular-nums"
              />
            ))}
          </InputOTPGroup>
        </Fragment>
      ))}
    </InputOTP>
  )
}
