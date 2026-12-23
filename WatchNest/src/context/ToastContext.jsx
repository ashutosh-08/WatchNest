import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

const ToastContext = createContext(null);
const MAX_TOASTS = 4;
const TOAST_DURATION_MS = 3500;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const dismiss = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (type, message) => {
      if (!message) return;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      setToasts((prev) => {
        const next = [...prev, { id, type, message }];
        if (next.length > MAX_TOASTS) {
          const overflow = next.slice(0, next.length - MAX_TOASTS);
          overflow.forEach((removed) => {
            const oldTimer = timersRef.current.get(removed.id);
            if (oldTimer) {
              window.clearTimeout(oldTimer);
              timersRef.current.delete(removed.id);
            }
          });
          return next.slice(next.length - MAX_TOASTS);
        }
        return next;
      });

      const timer = window.setTimeout(() => {
        dismiss(id);
      }, TOAST_DURATION_MS);
      timersRef.current.set(id, timer);
    },
    [dismiss]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const toast = useMemo(
    () => ({
      success: (message) => pushToast('success', message),
      error: (message) => pushToast('error', message),
      info: (message) => pushToast('info', message),
      dismiss,
    }),
    [pushToast, dismiss]
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((item) => {
          const toneClass =
            item.type === 'success'
              ? 'border-[#00FF94]/50 text-[#00FF94]'
              : item.type === 'error'
                ? 'border-rose-400/50 text-rose-300'
                : 'border-[#00F0FF]/50 text-[#00F0FF]';
          return (
            <div
              key={item.id}
              className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#12161C]/95 border backdrop-blur-xl shadow-[0_14px_34px_rgba(0,0,0,0.55)] text-sm ${toneClass}`}
            >
              <span className="text-white/95">{item.message}</span>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="text-xs text-white/55 hover:text-white shrink-0"
                aria-label="Dismiss notification"
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
