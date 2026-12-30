import React from 'react';

/**
 * Dots Wave — 3 titik bergelombang halus (cocok di dalam tombol dan aksi ringan).
 */
export const DotsWaveLoader: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`inline-flex items-center gap-1 ${className}`} aria-hidden="true">
    <span className="w-1.5 h-1.5 rounded-full bg-current animate-dots-wave-1" />
    <span className="w-1.5 h-1.5 rounded-full bg-current animate-dots-wave-2" />
    <span className="w-1.5 h-1.5 rounded-full bg-current animate-dots-wave-3" />
  </span>
);

/**
 * Signal Sync — 3 batang sinyal naik-turun lembut (cocok untuk tombol perbarui / cek tautan).
 */
export const SignalSyncLoader: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`inline-flex items-end gap-0.5 h-3.5 ${className}`} aria-hidden="true">
    <span className="w-1 h-2.5 rounded-full bg-current animate-signal-1" />
    <span className="w-1 h-3.5 rounded-full bg-current animate-signal-2" />
    <span className="w-1 h-2 rounded-full bg-current animate-signal-3" />
  </span>
);

/**
 * Sliding Puzzle — 3 keping kotak bergeser rapi di grid 2x2 (cocok untuk layar tunggu awal).
 */
export const SlidingPuzzleLoader: React.FC<{ size?: 'sm' | 'md'; className?: string }> = ({
  size = 'md',
  className = '',
}) => {
  const boxSize = size === 'sm' ? 'w-5 h-5' : 'w-8 h-8';
  const tileSize = size === 'sm' ? 'w-2 h-2 rounded-[3px]' : 'w-3.5 h-3.5 rounded-[4px]';
  return (
    <span className={`relative inline-block ${boxSize} ${className}`} aria-hidden="true">
      <span className={`absolute top-0 left-0 bg-sky-600 dark:bg-sky-400 ${tileSize} animate-puzzle-a`} />
      <span className={`absolute top-0 left-0 bg-sky-400 dark:bg-sky-300 ${tileSize} animate-puzzle-b`} />
      <span className={`absolute top-0 left-0 bg-slate-700 dark:bg-slate-200 ${tileSize} animate-puzzle-c`} />
    </span>
  );
};
