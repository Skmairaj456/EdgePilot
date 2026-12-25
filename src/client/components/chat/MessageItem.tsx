import { CircleAlert, CircleHelp, Check, Copy } from "lucide-react";
import { useState } from "react";
import type { Message } from "../../api/types.ts";
import { usePreferences } from "../../app/preferences.tsx";
import { copyText } from "../../lib/browser.ts";
import { cx } from "../../lib/cx.ts";
import { dateTime } from "../../lib/format.ts";
import { LogoMark } from "../layout/Logo.tsx";
import { IconButton } from "../ui/Button.tsx";
import { Markdown } from "../ui/Markdown.tsx";
import { useToast } from "../ui/Toasts.tsx";
import { InvestigationCard } from "./InvestigationCard.tsx";

function CopyMessage({ content }: { content: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      label={copied ? "Copied" : "Copy message"}
      icon={copied ? Check : Copy}
      onClick={() =>
        void copyText(content).then((ok) => {
          if (!ok) return toast("The browser blocked copying");
          setCopied(true);
          setTimeout(() => setCopied(false), 1_500);
        })
      }
    />
  );
}

const notices = {
  clarification: { icon: CircleHelp, title: "EdgePilot needs an answer", tone: "text-sev3" },
  error: { icon: CircleAlert, title: "The investigation stopped", tone: "text-sev1" },
};

export function MessageItem({ message }: { message: Message }) {
  const { timezone } = usePreferences().preferences;
  const fromUser = message.role === "user";
  const footer = (
    <div className={cx("flex items-center gap-1 text-xs text-fg-3", !fromUser && "-ml-2")}>
      <CopyMessage content={message.content} />
      <time>{dateTime(message.createdAt, timezone)}</time>
    </div>
  );

  if (fromUser) {
    return (
      <article aria-label="You" className="flex flex-col items-end gap-1">
        <div className="max-w-[min(36rem,90%)] rounded-lg bg-raised px-4 py-3 [&_p]:whitespace-pre-line">
          <Markdown>{message.content}</Markdown>
        </div>
        {footer}
      </article>
    );
  }

  const notice =
    message.kind === "clarification" || message.kind === "error" ? notices[message.kind] : null;
  return (
    <article aria-label="EdgePilot" className="flex gap-3.5">
      <LogoMark className="mt-0.5 size-5 shrink-0 max-sm:hidden" />
      <div className="min-w-0 flex-1 space-y-3">
        {notice && (
          <p className="flex items-center gap-2 font-medium">
            <notice.icon aria-hidden="true" className={`size-4 ${notice.tone}`} />
            {notice.title}
          </p>
        )}
        <Markdown>{message.content}</Markdown>
        {message.incidentId && (
          <InvestigationCard incidentId={message.incidentId} runId={message.investigationId} />
        )}
        {footer}
      </div>
    </article>
  );
}
