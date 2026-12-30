'use client';

import React from 'react';

interface PieceBarProps {
  pieceMap: number[];
  compact?: boolean;
  darkSurface?: boolean;
}

/**
 * Tactile LED bitfield bar matching real WebTorrent piece verification states.
 */
export function PieceBar({ pieceMap, compact = false, darkSurface = false }: PieceBarProps) {
  const cells = pieceMap.length > 0 ? pieceMap : Array(24).fill(0);
  return (
    <div
      className={`flex w-full gap-[2px] ${compact ? 'h-2.5' : 'h-3.5'}`}
      role="img"
      aria-label="Torrent piece availability map"
    >
      {cells.map((state, idx) => (
        <span
          key={idx}
          className={`flex-1 transition-colors duration-200 ${
            darkSurface ? 'border border-white/10' : 'border border-[var(--ink)]/30'
          } ${
            state >= 1
              ? darkSurface
                ? 'bg-[#39ff88]'
                : 'bg-[#16a34a]'
              : state > 0
              ? darkSurface
                ? 'bg-[#39ff88]/45'
                : 'bg-[#a8e8c6]'
              : darkSurface
              ? 'bg-[#2a2c31]'
              : 'bg-[#e8e6dc]'
          }`}
        />
      ))}
    </div>
  );
}
