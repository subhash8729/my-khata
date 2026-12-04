import React, { useRef, useState } from 'react';

interface OtpCodeFieldProps {
  id: string;
  name?: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  errorId?: string;
  describedBy?: string;
  invalid?: boolean;
}

/**
 * Accessible 6-digit OTP input using a single <input autocomplete="one-time-code">
 * rendered visually as 6 digit cells (preserving autofill, paste, and keyboard navigation).
 */
export const OtpCodeField: React.FC<OtpCodeFieldProps> = ({
  id,
  name = 'otp',
  value,
  onChange,
  disabled = false,
  errorId,
  describedBy,
  invalid = false,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);

  const digits = value.replace(/\D/g, '').slice(0, 6);
  const activeIdx = Math.min(digits.length, 5);
  const ariaDescribedBy = [describedBy, invalid ? errorId : undefined].filter(Boolean).join(' ') || undefined;

  return (
    <div
      className="relative"
      onClick={() => {
        inputRef.current?.focus();
      }}
    >
      {/* Visual 6-box grid matching Reference Image 2 */}
      <div className="grid grid-cols-6 gap-2 sm:gap-2.5" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((idx) => {
          const char = digits[idx] ?? '';
          const isCurrent = focused && idx === activeIdx;
          return (
            <div
              key={idx}
              className={`h-13 sm:h-14 rounded-xl border-2 flex items-center justify-center text-xl font-bold tabular-nums transition ${
                invalid
                  ? 'border-[#d32f2f] bg-[#fef2f2] text-[#d32f2f]'
                  : isCurrent
                  ? 'border-[#087b45] bg-[#f4fbf7] text-[#16221c] ring-2 ring-[#087b45]/20'
                  : char
                  ? 'border-[#087b45]/60 bg-white text-[#16221c]'
                  : 'border-[#cfd9d3] bg-white text-[#8c9b92]'
              }`}
            >
              {char || ''}
            </div>
          );
        })}
      </div>

      {/* Single native input covering the grid for seamless tap, paste, and WebOTP/autofill */}
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        enterKeyHint="done"
        pattern="\d{6}"
        maxLength={6}
        required
        disabled={disabled}
        value={digits}
        aria-invalid={invalid ? 'true' : 'false'}
        aria-describedby={ariaDescribedBy}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const cleaned = e.target.value.replace(/\D/g, '').slice(0, 6);
          onChange(cleaned);
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-text"
      />
    </div>
  );
};
