import { useEffect, useRef } from "react";
import type { Conversation } from "../../api/types.ts";
import { LogoMark } from "../layout/Logo.tsx";
import { MessageItem } from "./MessageItem.tsx";

type Props = { conversation: Conversation; waiting: boolean };

/**
 * Opens at the latest question and keeps it at the top while the reply arrives below it. The last
 * turn fills the height of the list, so there is always room to scroll that far.
 */
export function MessageList({ conversation, waiting }: Props) {
  const { messages } = conversation;
  const scroller = useRef<HTMLDivElement>(null);
  const lastTurn = useRef<HTMLDivElement>(null);
  const lastQuestion = messages.findLastIndex((message) => message.role === "user");
  const split = Math.max(0, lastQuestion);

  useEffect(() => {
    const box = scroller.current;
    const turn = lastTurn.current;
    if (!box || !turn) return;
    const toTurn = () => turn.scrollIntoView({ block: "start" });
    toTurn();
    // Cards above the turn change height as they load. Hold the position until the reader acts.
    const observer = new ResizeObserver(toTurn);
    for (const child of box.children) observer.observe(child);
    const release = () => observer.disconnect();
    const actions = ["wheel", "pointerdown", "keydown", "touchstart"] as const;
    for (const action of actions) box.addEventListener(action, release, { passive: true });
    return () => {
      release();
      for (const action of actions) box.removeEventListener(action, release);
    };
  }, [conversation.id, lastQuestion]);

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto [container-type:size]">
      <div role="log" aria-label="Conversation" className="mx-auto max-w-3xl px-4 sm:px-6">
        {conversation.sample && (
          <p className="pt-6 text-sm text-fg-3">
            Sample conversation, written by hand. No AI model produced it.
          </p>
        )}
        {split > 0 && (
          <div className="space-y-8 pt-6">
            {messages.slice(0, split).map((message) => (
              <MessageItem key={message.id} message={message} />
            ))}
          </div>
        )}
        <div ref={lastTurn} className="min-h-[calc(100cqh-3rem)] space-y-8 py-6">
          {messages.slice(split).map((message) => (
            <MessageItem key={message.id} message={message} />
          ))}
          {waiting && (
            <p role="status" className="flex animate-fade items-center gap-3.5 text-fg-3">
              <LogoMark className="size-5 animate-breathe" />
              Getting a reply
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
