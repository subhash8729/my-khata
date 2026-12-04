import React, { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'framer-motion';
import type { CurrencyCode } from '../types/ledger';
import { formatMoney } from '../utils/currency';

interface AnimatedMoneyProps {
  value: number;
  currencyCode: CurrencyCode;
  signed?: boolean;
  className?: string;
}

export const AnimatedMoney: React.FC<AnimatedMoneyProps> = ({
  value,
  currencyCode,
  signed = false,
  className = '',
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [animatedValue, setAnimatedValue] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    if (shouldReduceMotion) {
      prevRef.current = value;
      return;
    }

    const from = prevRef.current;
    if (from === value) return;

    const controls = animate(from, value, {
      duration: 0.42,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setAnimatedValue(latest),
      onComplete: () => {
        prevRef.current = value;
        setAnimatedValue(value);
      },
    });

    return () => {
      prevRef.current = value;
      controls.stop();
    };
  }, [value, shouldReduceMotion]);

  const shown = shouldReduceMotion ? value : animatedValue;

  return (
    <span className={`tabular-nums ${className}`}>
      {formatMoney(shown, currencyCode, { signed })}
    </span>
  );
};
