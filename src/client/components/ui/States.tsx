import { CircleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ApiError } from "../../api/client.ts";
import type { Resource } from "../../api/context.ts";
import { cx } from "../../lib/cx.ts";
import { Button, ButtonLink } from "./Button.tsx";

type EmptyProps = { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode };
export function EmptyState({ icon: Icon, title, children, action }: EmptyProps) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <Icon aria-hidden="true" className="size-5 text-fg-3" />
      <p className="mt-3 font-medium">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-fg-3">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cx("animate-breathe rounded-md bg-raised", className)} />
  );
}

type LoadProps<T> = {
  resource: Resource<T>;
  /** Where to send someone when the record does not exist. */
  back?: { to: string; label: string };
  skeleton?: ReactNode;
  children: (data: T) => ReactNode;
};
/** Shows loading, failure, or the loaded data. */
export function Load<T>({ resource, back, skeleton, children }: LoadProps<T>) {
  const { data, error, retry } = resource;
  if (error) {
    const code = error instanceof ApiError ? error.code : null;
    const missing = code === "not_found";
    if (code === "unauthenticated") {
      return (
        <div role="alert">
          <EmptyState
            icon={CircleAlert}
            title="You are signed out"
            action={<Button onClick={() => location.reload()}>Sign in again</Button>}
          >
            Your session has ended. Everything you sent is saved.
          </EmptyState>
        </div>
      );
    }
    return (
      <div role="alert">
        <EmptyState
          icon={CircleAlert}
          title={missing ? error.message : "This could not be loaded"}
          action={
            missing && back ? (
              <ButtonLink to={back.to}>{back.label}</ButtonLink>
            ) : (
              <Button onClick={retry}>Try again</Button>
            )
          }
        >
          {missing ? "It may have been deleted, or the link may be wrong." : "Nothing was changed."}
        </EmptyState>
      </div>
    );
  }
  if (data === undefined) {
    return (
      <div role="status">
        <span className="sr-only">Loading</span>
        {skeleton ?? (
          <div className="space-y-3">
            <Skeleton className="h-24" />
            <Skeleton className="h-56" />
          </div>
        )}
      </div>
    );
  }
  return children(data);
}
