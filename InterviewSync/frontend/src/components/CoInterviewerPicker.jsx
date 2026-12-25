import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, MapPin, UserPlus } from 'lucide-react';

export default function CoInterviewerPicker({ options = [], value = '', onChange, onAdd }) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState({});
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const selected = options.find((iv) => String(iv._id) === String(value)) || null;

  const updateMenuPosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < 240 && rect.top > spaceBelow;

    setMenuStyle({
      position: 'fixed',
      left: `${rect.left}px`,
      width: `${Math.max(rect.width, 250)}px`,
      ...(openUpward
        ? { bottom: `${window.innerHeight - rect.top + 6}px` }
        : { top: `${rect.bottom + 6}px` }),
      zIndex: 9999,
    });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    updateMenuPosition();

    const handleOutside = (e) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        menuRef.current &&
        !menuRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener('scroll', updateMenuPosition, true);
    window.addEventListener('resize', updateMenuPosition);
    document.addEventListener('mousedown', handleOutside);

    return () => {
      window.removeEventListener('scroll', updateMenuPosition, true);
      window.removeEventListener('resize', updateMenuPosition);
      document.removeEventListener('mousedown', handleOutside);
    };
  }, [open, updateMenuPosition]);

  return (
    <div className="mt-3 rounded-xl border border-[#E5E7EB] bg-slate-50/80 p-2.5">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          <UserPlus className="h-3 w-3 text-[#4F46E5]" />
          Add Co-Interviewer
        </span>
        <span className="text-[10px] font-semibold text-[#059669]">
          {options.length} free
        </span>
      </div>

      <div className="flex gap-1.5">
        <button
          ref={triggerRef}
          type="button"
          disabled={options.length === 0}
          onClick={() => setOpen((prev) => !prev)}
          className="flex flex-1 items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-left text-xs shadow-sm transition hover:border-indigo-300 focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/15 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {selected ? (
            <span className="flex min-w-0 items-center gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#059669] to-teal-600 text-[10px] font-bold text-white">
                {String(selected.fullName || 'I').slice(0, 1).toUpperCase()}
              </span>
              <span className="truncate font-semibold text-slate-900">{selected.fullName}</span>
              <span className="hidden truncate text-[10px] text-slate-400 sm:inline">
                F{selected.floor}-{selected.cabin}
              </span>
            </span>
          ) : (
            <span className="truncate text-slate-400">
              {options.length === 0
                ? 'No free interviewers available'
                : 'Select available interviewer...'}
            </span>
          )}
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${
              open ? 'rotate-180 text-[#4F46E5]' : ''
            }`}
          />
        </button>

        <button
          type="button"
          disabled={!value}
          onClick={() => {
            onAdd();
            setOpen(false);
          }}
          className="btn-primary !px-3.5 !py-2 text-xs"
        >
          Add
        </button>
      </div>

      {open &&
        options.length > 0 &&
        createPortal(
          <div
            ref={menuRef}
            style={menuStyle}
            className="animate-popup-in max-h-60 overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white p-1.5 shadow-2xl"
          >
            {options.map((iv) => {
              const isSelected = String(iv._id) === String(value);
              const isHr =
                (iv.eligibleRounds || []).includes('GENERAL_HR') &&
                !(iv.eligibleRounds || []).some((r) => r === 'TECH_1' || r === 'TECH_2');
              return (
                <button
                  key={iv._id}
                  type="button"
                  onClick={() => {
                    onChange(iv._id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                    isSelected
                      ? 'bg-indigo-50 text-[#4F46E5]'
                      : 'text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative shrink-0">
                      <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-[11px] font-bold text-white">
                        {String(iv.fullName || 'I').slice(0, 1).toUpperCase()}
                      </div>
                      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#059669]" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{iv.fullName}</p>
                      <p className="flex items-center gap-1 text-[10px] text-slate-500">
                        <MapPin className="h-2.5 w-2.5" />
                        Floor {iv.floor}, Cabin {iv.cabin}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                        isHr
                          ? 'bg-teal-50 text-teal-700 ring-1 ring-teal-200'
                          : 'bg-blue-50 text-blue-700 ring-1 ring-blue-200'
                      }`}
                    >
                      {isHr ? 'HR' : 'TECH'}
                    </span>
                    {isSelected && <Check className="h-3.5 w-3.5 text-[#4F46E5]" />}
                  </div>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}
