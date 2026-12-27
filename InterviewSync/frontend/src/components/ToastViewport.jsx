import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export default function ToastViewport({ error, toast, onDismissError, onDismissToast }) {
  if (!error && !toast) return null;

  return createPortal(
    <div className="pointer-events-none fixed bottom-5 right-5 z-[10000] flex max-w-sm flex-col gap-2.5">
      {error && (
        <div
          role="alert"
          className="animate-popup-in pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-white px-4 py-3 text-sm text-rose-700 shadow-2xl ring-1 ring-rose-100"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
          <p className="flex-1 leading-snug font-medium">{error}</p>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              className="rounded-md p-0.5 text-rose-400 transition hover:bg-rose-50 hover:text-rose-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="animate-popup-in pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-white px-4 py-3 text-sm text-emerald-700 shadow-2xl ring-1 ring-emerald-100"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
          <p className="flex-1 leading-snug font-medium">{toast}</p>
          {onDismissToast && (
            <button
              type="button"
              onClick={onDismissToast}
              aria-label="Dismiss notification"
              className="rounded-md p-0.5 text-emerald-400 transition hover:bg-emerald-50 hover:text-emerald-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}
