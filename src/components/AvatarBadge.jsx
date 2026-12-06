import React, { useState, useEffect } from 'react';
import { AVATAR_PRESETS } from '../services/AccountService';

const SIZE_CLASSES = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-sm',
  md: 'w-12 h-12 text-xl',
  lg: 'w-16 h-16 text-2xl',
  xl: 'w-20 h-20 text-3xl',
};

const DOT_SIZES = {
  xs: 'w-2 h-2 border',
  sm: 'w-2.5 h-2.5 border-2',
  md: 'w-3 h-3 border-2',
  lg: 'w-3.5 h-3.5 border-2',
  xl: 'w-4 h-4 border-2',
};

export default function AvatarBadge({
  photoUrl,
  displayName = 'Learner',
  size = 'md',
  className = '',
  presenceStatus = null,
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [photoUrl]);

  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  const dotSizeClass = DOT_SIZES[size] || DOT_SIZES.md;
  const preset = AVATAR_PRESETS.find((p) => p.id === photoUrl);

  let avatarNode;
  if (preset) {
    avatarNode = (
      <div
        className={`${sizeClass} rounded-full flex items-center justify-center shrink-0 border-2 border-white/15 select-none ${className}`}
        style={{ backgroundColor: `${preset.bg}25`, borderColor: `${preset.bg}80` }}
        aria-label={displayName}
      >
        <span role="img" aria-hidden="true">{preset.glyph}</span>
      </div>
    );
  } else if (photoUrl && /^https:\/\/.+/i.test(photoUrl) && !imgError) {
    avatarNode = (
      <img
        src={photoUrl}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 border-2 border-accent/50 bg-gray-900 ${className}`}
      />
    );
  } else {
    const initials = (displayName || 'L')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'L';

    avatarNode = (
      <div
        className={`${sizeClass} rounded-full flex items-center justify-center shrink-0 bg-accent/20 border-2 border-accent/50 text-accent font-bold select-none ${className}`}
        aria-label={displayName}
      >
        {initials}
      </div>
    );
  }

  if (presenceStatus !== 'online' && presenceStatus !== 'offline') {
    return avatarNode;
  }

  return (
    <span className="relative inline-flex shrink-0">
      {avatarNode}
      <span
        className={`absolute bottom-0 right-0 rounded-full border-pitch ${dotSizeClass} ${
          presenceStatus === 'online'
            ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]'
            : 'bg-gray-500'
        }`}
        title={presenceStatus === 'online' ? 'Online' : 'Offline'}
        aria-label={presenceStatus === 'online' ? 'Online' : 'Offline'}
      />
    </span>
  );
}
