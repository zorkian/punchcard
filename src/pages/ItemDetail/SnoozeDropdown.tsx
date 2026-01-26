import { useState, useEffect, useRef } from 'react';

interface SnoozeDropdownProps {
  onSnooze: (days: number) => void;
  isPending: boolean;
}

export function SnoozeDropdown({ onSnooze, isPending }: SnoozeDropdownProps) {
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMenu]);

  const handleSnooze = (days: number) => {
    onSnooze(days);
    setShowMenu(false);
  };

  return (
    <div className="snooze-dropdown" ref={menuRef}>
      <button
        className="btn btn-small btn-secondary"
        onClick={() => setShowMenu(!showMenu)}
        disabled={isPending}
      >
        {isPending ? '...' : 'Snooze'}
      </button>
      {showMenu && (
        <div className="snooze-dropdown-menu">
          <button onClick={() => handleSnooze(7)}>7 days</button>
          <button onClick={() => handleSnooze(14)}>14 days</button>
          <button onClick={() => handleSnooze(30)}>30 days</button>
          <button onClick={() => handleSnooze(90)}>90 days</button>
        </div>
      )}
    </div>
  );
}
