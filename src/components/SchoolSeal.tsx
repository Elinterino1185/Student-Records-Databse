import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { SCHOOL_SEAL_URL } from '../types';

interface SchoolSealProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<SchoolSealProps['size']>, string> = {
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
  xl: 'w-20 h-20',
};

export function SchoolSeal({ size = 'md', className = '' }: SchoolSealProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} ${className} rounded-full bg-school-900 text-gold-100 flex items-center justify-center shrink-0 border border-gold-500/40`}
        aria-label="Tinawagan National High School Seal"
      >
        <ShieldCheck className="w-1/2 h-1/2" />
      </div>
    );
  }

  return (
    <img
      src={SCHOOL_SEAL_URL}
      alt="Tinawagan National High School Official Seal"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} ${className} rounded-full object-contain bg-white shrink-0`}
    />
  );
}
