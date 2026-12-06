import React from 'react';

interface PixelLogoProps {
  size?: number;
  className?: string;
}

export const PixelLogo: React.FC<PixelLogoProps> = ({ size = 24, className = '' }) => {
  return (
    <img
      src="/assets/aistudio/image_ca1c3c0e.png"
      alt="gitpixel"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`object-contain shrink-0 select-none mix-blend-multiply dark:invert dark:mix-blend-screen ${className}`}
    />
  );
};
