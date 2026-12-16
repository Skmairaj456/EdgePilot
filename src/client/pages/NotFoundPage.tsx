import { Compass } from "lucide-react";
import { Page } from "../components/layout/Page.tsx";
import { ButtonLink } from "../components/ui/Button.tsx";
import { EmptyState } from "../components/ui/States.tsx";

export function NotFoundPage() {
  return (
    <Page title="Page not found">
      <EmptyState
        icon={Compass}
        title="There is nothing at this address"
        action={<ButtonLink to="/">Go to the overview</ButtonLink>}
      >
        The link may be wrong, or the page may have moved.
      </EmptyState>
    </Page>
  );
}
