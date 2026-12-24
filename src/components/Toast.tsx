import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'success' | 'info' | 'error';
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="no-print fixed bottom-20 md:bottom-6 right-4 z-[100] flex flex-col gap-2 max-w-sm">
      {toasts.map((toast) => {
        const tone = toast.tone ?? 'info';
        const Icon =
          tone === 'success' ? CheckCircle2 : tone === 'error' ? AlertTriangle : Info;
        const borderClass =
          tone === 'success'
            ? 'border-emerald-500/40 bg-slate-900/95 text-emerald-100'
            : tone === 'error'
              ? 'border-rose-500/40 bg-slate-900/95 text-rose-100'
              : 'border-amber-500/40 bg-slate-900/95 text-slate-100';

        return (
          <div
            role={tone === 'error' ? 'alert' : 'status'}
            key={toast.id}
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm shadow-xl backdrop-blur ${borderClass}`}
          >
            <Icon
              className={`h-4 w-4 shrink-0 mt-0.5 ${
                tone === 'success'
                  ? 'text-emerald-400'
                  : tone === 'error'
                    ? 'text-rose-400'
                    : 'text-amber-400'
              }`}
            />
            <span className="flex-1 leading-snug">{toast.text}</span>
            <button
              onClick={() => onDismiss(toast.id)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
