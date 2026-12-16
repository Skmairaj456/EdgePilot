import { CircleAlert } from "lucide-react";
import { Button } from "../components/ui/Button.tsx";
import { EmptyState } from "../components/ui/States.tsx";

/** Shown when a screen fails to render, for example after a bug or an interrupted update. */
export function ErrorPage() {
  return (
    <main role="alert" className="grid min-h-dvh place-items-center">
      <EmptyState
        icon={CircleAlert}
        title="This screen stopped working"
        action={<Button onClick={() => location.reload()}>Reload</Button>}
      >
        Reload the page to try again. If it keeps happening, open the overview from the address bar.
      </EmptyState>
    </main>
  );
}
