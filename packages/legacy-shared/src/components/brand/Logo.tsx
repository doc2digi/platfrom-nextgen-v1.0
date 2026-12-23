import React from 'react';

interface LogoProps {
  size?: number;
  className?: string;
  variant?: 'icon' | 'badge' | 'full';
  color?: string;
}

/**
 * VLearn Studio Brand Logo
 * A modern geometric learning acceleration emblem (Faceted 'V' with interactive checkpoint node)
 * Distinct from YouTube-style play buttons.
 */
export const VLearnLogoMark: React.FC<{ size?: number; className?: string; color?: string }> = ({
  size = 24,
  className = '',
  color = '#fc7303',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Dynamic Left Wing of 'V' */}
      <path
        d="M5 6.5C5 5.67157 5.67157 5 6.5 5H10.8C11.3934 5 11.9366 5.35123 12.1812 5.89264L16 14.3333L19.8188 5.89264C20.0634 5.35123 20.6066 5 21.2 5H25.5C26.3284 5 27 5.67157 27 6.5C27 6.94273 26.8043 7.36015 26.4718 7.64307L17.7718 15.0381C16.7411 15.9142 15.2589 15.9142 14.2282 15.0381L5.52817 7.64307C5.19572 7.36015 5 6.94273 5 6.5Z"
        fill="currentColor"
        opacity="0.25"
      />
      {/* Primary Bold Left Facet */}
      <path
        d="M6 7L14.2 24.5C14.85 25.9 16.85 25.9 17.5 24.5L20.8 17.5L16 13.5L10.8 7H6Z"
        fill="currentColor"
      />
      {/* Ascending Learning Acceleration Vector & Interactive Beacon */}
      <path
        d="M17.2 13.2L22.5 7.5C22.9 7.1 23.5 6.9 24.1 7.1L26.5 8C27.3 8.3 27.5 9.3 26.9 9.9L19.8 17.8L17.2 13.2Z"
        fill="currentColor"
        opacity="0.9"
      />
      {/* Interactive Checkpoint Node */}
      <circle cx="23.5" cy="8.5" r="2.5" fill="#FFFFFF" />
      <circle cx="23.5" cy="8.5" r="1.2" fill={color} />
    </svg>
  );
};

export const VLearnLogoBadge: React.FC<{
  size?: number;
  iconSize?: number;
  className?: string;
  badgeBg?: string;
  iconColor?: string;
}> = ({
  size = 32,
  iconSize = 20,
  className = '',
  badgeBg = '#fc7303',
  iconColor = '#ffffff',
}) => {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(6, Math.round(size * 0.28)),
        backgroundColor: badgeBg,
        color: iconColor,
      }}
      className={`inline-flex items-center justify-center shadow-xs shrink-0 ${className}`}
    >
      <VLearnLogoMark size={iconSize} color={badgeBg} />
    </div>
  );
};

export const VLearnLogo: React.FC<LogoProps> = ({
  size = 28,
  className = '',
  variant = 'badge',
  color = '#fc7303',
}) => {
  if (variant === 'icon') {
    return <VLearnLogoMark size={size} className={className} color={color} />;
  }

  return <VLearnLogoBadge size={size} iconSize={Math.round(size * 0.65)} className={className} badgeBg={color} />;
};

export default VLearnLogo;
