import { Check } from "lucide-react";
import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from "react";

const ToastContext = createContext<(message: string) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((message: string) => {
    clearTimeout(timer.current);
    setToast((previous) => ({ id: (previous?.id ?? 0) + 1, message }));
    timer.current = setTimeout(() => setToast(null), 4_000);
  }, []);
  return (
    <ToastContext value={show}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-5 z-50 flex justify-center"
      >
        {toast && (
          <div
            key={toast.id}
            className="flex animate-rise items-center gap-2 rounded-md border border-line-strong bg-raised px-3.5 py-2 text-sm shadow-pop"
          >
            <Check aria-hidden="true" className="size-3.5 text-ok" />
            {toast.message}
          </div>
        )}
      </div>
    </ToastContext>
  );
}
