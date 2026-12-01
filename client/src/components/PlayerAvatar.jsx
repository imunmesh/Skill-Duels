import React, { useState, useEffect } from 'react';
import { getAvatarUrl } from '../utils/avatar';

/**
 * Reusable circular player avatar with automatic initial-letter fallback
 * when avatarUrl is empty or fails to load.
 */
export const PlayerAvatar = ({
  avatarUrl,
  name = 'U',
  size = 48,
  className = '',
  border = '2px solid #6366f1',
  background = 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
  color = '#ffffff',
  fontSize = '1.2rem',
  boxShadow,
  style = {},
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const resolvedSrc = getAvatarUrl(avatarUrl);
  const initial = (name || 'U').trim().charAt(0).toUpperCase() || 'U';

  if (resolvedSrc && !imgError) {
    return (
      <img
        src={resolvedSrc}
        alt={name || 'Player avatar'}
        className={className}
        onError={() => setImgError(true)}
        style={{
          width: size,
          height: size,
          minWidth: size,
          borderRadius: '50%',
          objectFit: 'cover',
          border,
          flexShrink: 0,
          ...(boxShadow ? { boxShadow } : {}),
          ...style,
        }}
      />
    );
  }

  return (
    <div
      className={className}
      aria-label={name || 'Player avatar'}
      style={{
        width: size,
        height: size,
        minWidth: size,
        borderRadius: '50%',
        background,
        border,
        color,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 800,
        fontSize,
        flexShrink: 0,
        ...(boxShadow ? { boxShadow } : {}),
        ...style,
      }}
    >
      {initial}
    </div>
  );
};
