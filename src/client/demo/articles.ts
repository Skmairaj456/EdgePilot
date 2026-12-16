import type { Article } from "../api/types.ts";

// Invented sample articles for a fictional company.
type Seed = Omit<Article, "updatedAt"> & { daysAgo: number };

export const articles: Seed[] = [
  {
    slug: "roll-back-a-release",
    title: "Roll back a release safely",
    category: "playbook",
    services: ["checkout-api", "gateway"],
    daysAgo: 4,
    summary: "When to roll back, how to check that it is safe, and how to confirm it worked.",
    body: `Use this when an incident began shortly after a release and the previous version was healthy.

## Before you roll back

1. Check whether the release changed the database. If old code cannot read the new schema, stop and ask the owning team.
2. Note the current version and error rate, so you can compare them afterwards.
3. Tell the incident channel what you are about to do.

## Roll back

\`\`\`sh
deploy rollback checkout-api --to 4.17.2
deploy status checkout-api --watch
\`\`\`

## Confirm

- The error rate returns to its level before the release.
- Waiting requests fall to zero within five minutes.
- The new version receives no traffic.

> If nothing improves within ten minutes, the release was probably not the cause. Keep the rollback and continue investigating.`,
  },
  {
    slug: "respond-to-a-stolen-session",
    title: "Respond to a stolen session or leaked key",
    category: "playbook",
    services: ["identity", "admin-console"],
    daysAgo: 12,
    summary: "Stop access first, keep the evidence, then find out what was reached.",
    body: `**Order matters.** Remove access before you clean anything up.

## First five minutes

1. Revoke the session or key. Changing a password does not end existing sessions.
2. Disable any account or key the attacker created.
3. Copy identity and admin logs to locked storage.

## First hour

- List every action taken with the stolen access.
- Work out which records were viewed or exported.
- Bring in the security and legal contacts. They decide who must be told.

## Do not

- Delete servers or accounts before their logs are saved.
- Discuss details in public channels.`,
  },
  {
    slug: "unblock-a-stuck-queue",
    title: "Unblock a queue stuck on one message",
    category: "playbook",
    services: ["event-consumer", "orders-queue"],
    daysAgo: 20,
    summary: "Set one bad message aside without losing it or stopping the rest.",
    body: `A single message that cannot be processed can block everything behind it.

## Recognise it

- Lag grows on one partition only.
- The same offset or message ID repeats in the log.

## Fix it

1. Copy the message to the holding queue.
2. Skip that one offset. Do not pause the consumer, because the backlog would grow.
3. Watch the lag fall.

## Afterwards

Find out which producer wrote the message, and fix it there.`,
  },
  {
    slug: "connection-pool-exhaustion",
    title: "Connection pool exhaustion",
    category: "troubleshooting",
    services: ["checkout-api", "orders-db"],
    daysAgo: 7,
    summary: "Requests wait for a database connection and then time out.",
    body: `## Symptoms

- Errors such as \`TimeoutError acquiring connection\`.
- The \`waiting\` count is far above the pool size.
- Database CPU is normal.

## Common causes

| Cause | How to tell |
| --- | --- |
| Slow calls inside a transaction | Hold time rises, query time does not |
| Connections never returned | Active connections never fall |
| Traffic growth | Request rate rises together with waiting |

## What to try

1. Roll back, if a release came just before.
2. Move network calls outside the transaction.
3. Raise the pool size only after finding the cause. A larger pool can overload the database.`,
  },
  {
    slug: "slow-search-after-rebuild",
    title: "Slow search after an index rebuild",
    category: "troubleshooting",
    services: ["search-api"],
    daysAgo: 15,
    summary: "Check the segment count and cache before adding capacity.",
    body: `## Symptoms

Latency rises as soon as a rebuilt index becomes active.

## Check

\`\`\`sh
search-admin index stats products --fields segments,cache_hit
\`\`\`

A healthy index has fewer than 30 segments. Several hundred means that the merge step did not run.

## Fix

1. Send traffic back to the previous index.
2. Merge the new one on an idle replica.
3. Switch again, and compare p95 latency.`,
  },
  {
    slug: "sign-in-clock-drift",
    title: "Sign-ins fail with “token not valid yet”",
    category: "troubleshooting",
    services: ["identity"],
    daysAgo: 33,
    summary: "One host with a slow clock rejects tokens that are valid.",
    body: `Tokens contain the time from which they are valid. A host with a slow clock believes new tokens are from the future.

## Check

Group the errors by host. If one host causes them all, compare its clock with a trusted source.

## Fix

1. Remove the host from the load balancer.
2. Restart its time synchronisation.
3. Return it once drift is below one second.`,
  },
  {
    slug: "service-checkout-api",
    title: "checkout-api",
    category: "service",
    services: ["checkout-api"],
    daysAgo: 9,
    summary: "Creates orders and takes payment. Owned by Payments.",
    body: `## What it does

Validates the basket, runs the fraud check, charges the customer, and creates the order.

## Depends on

- \`orders-db\` for orders
- \`payments\` for charges
- The fraud service for risk scores

## Targets

| Measure | Target |
| --- | --- |
| Successful requests | 99.95% over 30 days |
| p95 latency | 400 ms |

## Good to know

- The connection pool holds 10 connections per instance.
- Releases go to 10% of traffic first.`,
  },
  {
    slug: "service-event-consumer",
    title: "event-consumer",
    category: "service",
    services: ["event-consumer", "warehouse"],
    daysAgo: 26,
    summary: "Moves product events into the warehouse. Owned by Data Platform.",
    body: `## What it does

Reads events from 12 partitions and loads them into the warehouse in batches.

## Targets

Lag stays below five minutes. Dashboards show a warning above ten.

## Good to know

- Events on one partition are processed in order.
- A batch is safe to repeat.
- Replaying one day takes about 40 minutes.`,
  },
];
