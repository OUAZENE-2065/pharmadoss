import React from 'react';

interface PharmaLogoProps {
  className?: string;
  variant?: 'default' | 'banner';
}

/**
 * PharmaDoss circular dual-capsule mark.
 */
export function PharmaLogo({ className = 'h-9 w-9 shrink-0', variant = 'default' }: PharmaLogoProps) {
  return (
    <img
      src="/pharmadoss-logo.png"
      alt=""
      aria-hidden="true"
      className={`${className} rounded-full object-contain ${
        variant === 'banner' ? 'ring-1 ring-white/30' : ''
      }`}
    />
  );
}
