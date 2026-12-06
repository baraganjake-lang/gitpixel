import React from 'react';

interface UserAvatarProps {
  avatarUrl?: string | null;
  name: string;
  className?: string;
  size?: number;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  avatarUrl,
  name,
  className = 'w-6 h-6 rounded-sm object-cover',
  size,
}) => {
  const cleanUrl = avatarUrl ? avatarUrl.trim() : '';
  const initial = (name ? name.replace(/^@/, '') : 'User').charAt(0).toUpperCase();

  if (cleanUrl) {
    return (
      <img
        src={cleanUrl}
        alt={name}
        referrerPolicy="no-referrer"
        style={size ? { width: `${size}px`, height: `${size}px` } : undefined}
        className={className}
      />
    );
  }

  return (
    <div
      style={size ? { width: `${size}px`, height: `${size}px` } : undefined}
      className={`bg-[#238636] text-white font-mono font-bold flex items-center justify-center uppercase shrink-0 ${className}`}
    >
      {initial}
    </div>
  );
};
