import React from 'react';
import { VaultMode } from '../types';
import { ArrowLeftRight } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';

interface NavbarProps {
  mode: VaultMode;
  onModeChange: (mode: VaultMode) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ mode, onModeChange }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const isDashboard = location.pathname === '/dashboard';
  const isPlaygroundRoute = location.pathname === '/playground';

  const handleTabClick = (targetMode: VaultMode) => {
    if (targetMode === 'playground') {
      if (!isPlaygroundRoute) navigate('/playground');
      onModeChange('playground');
      return;
    }

    if (isDashboard || isPlaygroundRoute) {
      navigate('/');
    }
    onModeChange(targetMode);
  };

  const toggleMode = () => {
    if (isDashboard || isPlaygroundRoute) {
      navigate('/');
      onModeChange(mode === 'upload' ? 'retrieve' : 'upload');
      return;
    }
    onModeChange(mode === 'upload' ? 'retrieve' : 'upload');
  };

  const activeMode: VaultMode = isPlaygroundRoute ? 'playground' : mode;

  return (
    <header className="flex flex-col">
      <nav className="flex items-center justify-between px-20 pt-6 pb-4 max-md:px-6 max-md:pt-5 relative">
        {/* Left: Wordmark Logo */}
        <div
          className="flex items-center cursor-pointer select-none"
          onClick={() => {
            navigate('/');
            onModeChange('upload');
          }}
        >
          <span className="font-display text-[40px] max-md:text-[32px] text-black leading-none tracking-tight">
            labdrop
          </span>
        </div>

        {/* Center: Absolutely centered tab group */}
        <div className="absolute left-1/2 -translate-x-1/2 flex gap-8 max-md:hidden items-center">
          <button
            type="button"
            onClick={() => handleTabClick('upload')}
            className={`font-sans text-base transition-all duration-200 pb-1 cursor-pointer select-none ${
              !isDashboard && activeMode === 'upload'
                ? 'font-bold text-vault-text border-b-2 border-black'
                : 'font-normal text-vault-text hover:opacity-55 border-b-2 border-transparent'
            }`}
          >
            Upload (Lab)
          </button>

          <button
            type="button"
            onClick={() => handleTabClick('retrieve')}
            className={`font-sans text-base transition-all duration-200 pb-1 cursor-pointer select-none ${
              !isDashboard && activeMode === 'retrieve'
                ? 'font-bold text-vault-text border-b-2 border-black'
                : 'font-normal text-vault-text hover:opacity-55 border-b-2 border-transparent'
            }`}
          >
            Retrieve (Hostel)
          </button>

          <button
            type="button"
            onClick={() => handleTabClick('playground')}
            className={`font-sans text-base transition-all duration-200 pb-1 cursor-pointer select-none flex items-center gap-1.5 ${
              !isDashboard && activeMode === 'playground'
                ? 'font-bold text-vault-text border-b-2 border-black'
                : 'font-normal text-vault-text hover:opacity-55 border-b-2 border-transparent'
            }`}
          >
            <span>Playground</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
          </button>
        </div>

        {/* Right: Mode Switch Toggle Button */}
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={toggleMode}
            className="bg-vault-dark text-[#fafafa] px-5 py-3.5 max-md:px-4 max-md:py-2.5 rounded-full uppercase tracking-[0.04em] text-[15px] max-md:text-xs font-medium hover:bg-[#333] active:scale-95 transition-all duration-200 shadow-sm flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 opacity-80" />
            <span>{activeMode === 'upload' ? 'Hostel Mode' : 'Lab Mode'}</span>
          </button>
        </div>
      </nav>

      {/* Mobile Tab Bar */}
      <div className="hidden max-md:flex items-center justify-center gap-5 px-6 pb-2">
        <button
          type="button"
          onClick={() => handleTabClick('upload')}
          className={`font-sans text-sm pb-1 transition-all ${
            !isDashboard && activeMode === 'upload'
              ? 'font-bold text-vault-text border-b-2 border-black'
              : 'text-vault-muted border-b-2 border-transparent'
          }`}
        >
          Upload
        </button>
        <button
          type="button"
          onClick={() => handleTabClick('retrieve')}
          className={`font-sans text-sm pb-1 transition-all ${
            !isDashboard && activeMode === 'retrieve'
              ? 'font-bold text-vault-text border-b-2 border-black'
              : 'text-vault-muted border-b-2 border-transparent'
          }`}
        >
          Retrieve
        </button>
        <button
          type="button"
          onClick={() => handleTabClick('playground')}
          className={`font-sans text-sm pb-1 transition-all flex items-center gap-1.5 ${
            !isDashboard && activeMode === 'playground'
              ? 'font-bold text-vault-text border-b-2 border-black'
              : 'text-vault-muted border-b-2 border-transparent'
          }`}
        >
          <span>Playground</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
        </button>
      </div>
    </header>
  );
};
