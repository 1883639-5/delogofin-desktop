import React from 'react';

interface BottomSheetProps {
  aberto: boolean;
  onFechar: () => void;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  aberto,
  onFechar,
  children,
}) => {
  if (!aberto) return null;

  return (
    <div className="sheet-backdrop" onClick={onFechar} role="dialog" aria-modal="true">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        {children}
      </div>
    </div>
  );
};
