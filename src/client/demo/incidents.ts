import type { Category, IncidentStatus, Level, Severity } from "../api/types.ts";

// Invented incidents for a fictional company. Nothing here was produced by a model.
// "@5" inside a log line becomes the clock time five minutes after the incident was reported.

type Fix = [action: string, verification: string, risk: Level];
export type Seed = {
  n: number;
  workspace: "platform" | "data";
  title: string;
  services: string[];
  severity: Severity;
  category: Category;
  status: IncidentStatus;
  hoursAgo: number;
  resolvedAfter?: number;
  report: string;
  /** Each log excerpt, and the fact it shows. */
  logs: [content: string, fact: string][];
  impact: string;
  cause: string;
  why: string;
  confirm: string;
  confidence: Level;
  alternative?: [cause: string, why: string, confirm: string];
  fixes: { immediate: Fix[]; short_term: Fix[]; preventive: Fix[] };
  missing: string;
  /** What a run that is waiting for input asks. */
  question?: string;
  run?: "running" | "waiting" | "failed" | "retried" | "cancelled";
};

export const seeds: Seed[] = [
  {
    n: 1048,
    workspace: "platform",
    title: "Checkout requests time out after the 4.18 release",
    services: ["checkout-api", "orders-db"],
    severity: "sev1",
    category: "deployment",
    status: "investigating",
    hoursAgo: 0.15,
    report:
      "Checkout started timing out a few minutes after we released 4.18. Around a third of payment attempts fail and support is getting calls.",
    logs: [
      [
        "@-9 INFO  deploy   checkout-api 4.17.2 -> 4.18.0 complete",
        "Release 4.18.0 finished about nine minutes before the report.",
      ],
      [
        "@-4 ERROR checkout-api TimeoutError acquiring connection pool=orders size=10 waiting=214",
        "The orders connection pool is full, with 214 requests waiting.",
      ],
    ],
    impact: "About 30% of checkout attempts fail with a timeout.",
    cause: "The 4.18 release holds database connections while it calls the fraud service",
    why: "Timeouts began minutes after the release, and every failure is a wait for a connection. The pool size did not change, so each request must now hold its connection for longer.",
    confirm: "Compare connection hold time before and after the release.",
    confidence: "high",
    fixes: {
      immediate: [
        [
          "Roll back checkout-api to 4.17.2",
          "Waiting connections fall to zero within five minutes",
          "low",
        ],
      ],
      short_term: [
        [
          "Move the fraud check outside the database transaction",
          "Hold time returns to the 4.17 level under load",
          "medium",
        ],
      ],
      preventive: [
        ["Alert when a pool has waiting requests for a minute", "A test alert fires", "low"],
      ],
    },
    missing: "Whether the fraud service also became slower",
    run: "running",
  },
  {
    n: 1047,
    workspace: "platform",
    title: "Webhook deliveries to one partner are failing",
    services: ["webhook-dispatcher"],
    severity: "sev3",
    category: "dependency",
    status: "investigating",
    hoursAgo: 1.4,
    report:
      "One partner says they have not received any webhooks since this morning. Other partners look fine.",
    logs: [
      [
        "@-22 ERROR webhook-dispatcher POST https://hooks.partner.example x509: certificate has expired",
        "The partner's endpoint presents an expired certificate.",
      ],
    ],
    impact: "One partner receives no webhooks. 1,840 deliveries are waiting to be retried.",
    cause: "The partner's TLS certificate expired",
    why: "Every failure is a certificate error from one host. The partner runs that host, so only they can renew it.",
    confirm: "Check the expiry date of the certificate on the partner's endpoint.",
    confidence: "high",
    fixes: {
      immediate: [
        [
          "Contact the partner, and extend the retry window for their queue",
          "Queued deliveries are kept past 24 hours",
          "low",
        ],
      ],
      short_term: [
        ["Replay the queued deliveries after renewal", "The partner confirms receipt", "low"],
      ],
      preventive: [
        [
          "Warn partners 14 days before their certificate expires",
          "A test endpoint triggers the warning",
          "low",
        ],
      ],
    },
    missing: "When the partner can renew the certificate",
    question: "When can the partner renew the certificate?",
    run: "waiting",
  },
  {
    n: 1046,
    workspace: "data",
    title: "Nightly revenue export stopped at 61%",
    services: ["export-worker", "warehouse"],
    severity: "sev3",
    category: "data",
    status: "open",
    hoursAgo: 5.2,
    report:
      "The finance export that normally lands at 03:00 did not finish. The job shows as running but the row count has not moved for hours.",
    logs: [
      [
        "@-168 WARN  export-worker batch=611 retry=40 row rejected: amount is null",
        "Batch 611 has been retried 40 times because of one row with no amount.",
      ],
    ],
    impact: "Finance does not have yesterday's revenue file. No customer impact.",
    cause: "One row with a missing amount blocks the whole export",
    why: "The job retries the same batch without a limit, so a single bad row stops everything behind it.",
    confirm: "Open batch 611 and find the row with no amount.",
    confidence: "high",
    fixes: {
      immediate: [
        [
          "Set the bad row aside and let the export continue",
          "The batch number increases past 611",
          "low",
        ],
      ],
      short_term: [
        [
          "Limit retries, and send rejected rows to a review table",
          "A test row lands there",
          "low",
        ],
      ],
      preventive: [
        ["Reject orders that have no amount when they are written", "Such a write fails", "medium"],
      ],
    },
    missing: "How an order was saved without an amount",
    run: "failed",
  },
  {
    n: 1045,
    workspace: "platform",
    title: "Search latency doubled after the index rebuild",
    services: ["search-api"],
    severity: "sev2",
    category: "performance",
    status: "mitigated",
    hoursAgo: 11,
    report: "Search feels slow since last night. p95 went from around 180 ms to more than 400 ms.",
    logs: [
      [
        "@-95 INFO  search-api index products_v12 active segments=418 (v11: 24)",
        "The new index has 418 segments. The previous one had 24.",
      ],
      [
        "@-12 WARN  search-api slow query p95=431ms cache_hit=0.31",
        "Cache hits are low and p95 latency is 431 ms.",
      ],
    ],
    impact: "Search results take about twice as long. No errors.",
    cause: "The rebuilt index was never merged, so each query reads 418 segments",
    why: "Latency rose when the new index became active, and it has 17 times as many segments as the old one.",
    confirm: "Merge one replica and compare its latency with the others.",
    confidence: "high",
    alternative: [
      "The cache was emptied by the index change",
      "A cold cache explains part of the slowdown, but it should have recovered within hours.",
      "Check whether the cache hit rate is still rising.",
    ],
    fixes: {
      immediate: [["Send search traffic back to index v11", "p95 returns below 200 ms", "low"]],
      short_term: [
        ["Merge v12 on an idle replica, then switch", "Segments are below 30", "medium"],
      ],
      preventive: [
        ["Add a merge step to the rebuild job", "The next rebuild ends with few segments", "low"],
      ],
    },
    missing: "Whether the merge step was skipped on purpose",
  },
  {
    n: 1044,
    workspace: "platform",
    title: "Admin session used from an unknown address",
    services: ["identity", "admin-console"],
    severity: "sev1",
    category: "security",
    status: "resolved",
    hoursAgo: 29,
    resolvedAfter: 3.1,
    report:
      "Three admin accounts were created overnight by an engineer who was asleep at the time. We think their session was stolen.",
    logs: [
      [
        "@-31 INFO  identity  login user=admin.sample ip=203.0.113.77 method=session-cookie mfa=none",
        "The session was reused from a new address, with no second factor.",
      ],
      [
        "@-28 INFO  admin-console export customers.csv rows=1204 by=admin.sample",
        "The same session exported 1,204 customer rows.",
      ],
    ],
    impact: "1,204 customer records were exported. Three unauthorised admin accounts existed.",
    cause: "A stolen session cookie was replayed from another address",
    why: "The sign-in used an existing session rather than a password, so no second factor was requested.",
    confirm: "Compare the session's device and address history.",
    confidence: "high",
    fixes: {
      immediate: [
        [
          "Revoke every session of the affected admin, and disable the three new accounts",
          "The stolen session is refused",
          "low",
        ],
        ["Save identity and admin logs before any clean-up", "Logs are in locked storage", "low"],
      ],
      short_term: [
        ["Ask for a second factor before any export", "An export without it is refused", "medium"],
      ],
      preventive: [
        ["Tie admin sessions to a device", "A copied cookie fails on another device", "medium"],
      ],
    },
    missing: "How the cookie was stolen",
  },
  {
    n: 1043,
    workspace: "data",
    title: "Recommendation model returns empty results",
    services: ["recommendations", "feature-store"],
    severity: "sev2",
    category: "data",
    status: "resolved",
    hoursAgo: 47,
    resolvedAfter: 5.5,
    report: "Product pages show no recommendations for logged-in users since the weekend deploy.",
    logs: [
      [
        "@-14 WARN  feature-store key user:v3:* miss_rate=0.998",
        "Almost every feature lookup misses.",
      ],
      [
        "@-13 INFO  feature-store writer prefix=user:v2",
        "The writer still uses the old v2 key prefix.",
      ],
    ],
    impact: "Logged-in shoppers see no recommendations.",
    cause: "The reader moved to v3 keys while the writer still writes v2 keys",
    why: "Lookups miss almost every time, and the two log lines show different key versions.",
    confirm: "Read one user's features under both prefixes.",
    confidence: "high",
    fixes: {
      immediate: [["Point the reader back to v2 keys", "The miss rate falls below 2%", "low"]],
      short_term: [
        ["Write both versions, then move the reader", "v3 keys cover all active users", "low"],
      ],
      preventive: [
        ["Share the key version between reader and writer", "A mismatch fails the build", "low"],
      ],
    },
    missing: "Whether other readers also moved to v3",
  },
  {
    n: 1042,
    workspace: "platform",
    title: "Duplicate order confirmations sent",
    services: ["notifications", "orders-queue"],
    severity: "sev3",
    category: "availability",
    status: "resolved",
    hoursAgo: 74,
    resolvedAfter: 2.2,
    report: "Some customers received the same order confirmation two or three times.",
    logs: [
      [
        "@-40 WARN  orders-queue message redelivered: visibility timeout 30s exceeded (took 41s)",
        "Messages are delivered again because processing takes longer than 30 seconds.",
      ],
    ],
    impact: "About 900 customers received duplicate emails.",
    cause: "Emails take longer to send than the queue's visibility timeout",
    why: "The queue hands the message to a second worker after 30 seconds, while the first is still sending.",
    confirm: "Compare send times with the visibility timeout.",
    confidence: "high",
    fixes: {
      immediate: [["Raise the visibility timeout to two minutes", "Redeliveries stop", "low"]],
      short_term: [
        [
          "Record each sent confirmation and skip repeats",
          "Replaying a message sends nothing",
          "low",
        ],
      ],
      preventive: [["Alert on the redelivery rate", "A test alert fires", "low"]],
    },
    missing: "Why sending became slower",
  },
  {
    n: 1041,
    workspace: "platform",
    title: "EU sign-ins rejected with clock errors",
    services: ["identity"],
    severity: "sev2",
    category: "availability",
    status: "resolved",
    hoursAgo: 98,
    resolvedAfter: 1.3,
    report: "Users in Europe cannot sign in. The error says the token is not valid yet.",
    logs: [
      [
        "@-8 ERROR identity-eu-2 token rejected: nbf is 94s in the future",
        "One EU host sees tokens as issued 94 seconds in the future.",
      ],
    ],
    impact: "About half of EU sign-ins failed for 80 minutes.",
    cause: "The clock on one EU host was 94 seconds slow",
    why: "Only one host rejects tokens, and the error describes a time difference.",
    confirm: "Compare the host's clock with a trusted time source.",
    confidence: "high",
    fixes: {
      immediate: [["Remove identity-eu-2 from the load balancer", "Sign-in errors stop", "low"]],
      short_term: [["Restart time sync, then return the host", "Drift is below one second", "low"]],
      preventive: [["Alert when clock drift exceeds five seconds", "A test alert fires", "low"]],
    },
    missing: "Why time sync stopped on that host",
    run: "retried",
  },
  {
    n: 1040,
    workspace: "platform",
    title: "Image uploads fail above 5 MB",
    services: ["media-api"],
    severity: "sev4",
    category: "deployment",
    status: "resolved",
    hoursAgo: 121,
    resolvedAfter: 4.4,
    report: "Sellers cannot upload large product photos. Small ones work.",
    logs: [
      [
        "@-61 WARN  media-api 413 body=5312004 limit=5242880",
        "Requests over 5 MB are refused. The limit used to be 20 MB.",
      ],
    ],
    impact: "Sellers cannot upload photos larger than 5 MB.",
    cause: "A configuration change reset the upload limit to its default",
    why: "The refused size is just above the default limit, and the setting is missing from the new configuration.",
    confirm: "Compare the gateway configuration with last week's version.",
    confidence: "medium",
    fixes: {
      immediate: [["Set the upload limit back to 20 MB", "A 10 MB upload succeeds", "low"]],
      short_term: [["Show the size limit on the upload form", "The form states the limit", "low"]],
      preventive: [["Test a large upload after each release", "The check runs in CI", "low"]],
    },
    missing: "Who removed the setting",
  },
  {
    n: 1039,
    workspace: "data",
    title: "Event pipeline lag above 40 minutes",
    services: ["event-consumer"],
    severity: "sev2",
    category: "performance",
    status: "resolved",
    hoursAgo: 150,
    resolvedAfter: 6.7,
    report: "Dashboards are behind by more than half an hour and the gap is growing.",
    logs: [
      [
        "@-35 ERROR event-consumer partition=7 offset=99120 parse error, retrying",
        "Partition 7 is stuck on one message that cannot be parsed.",
      ],
    ],
    impact: "Internal dashboards were up to 70 minutes behind.",
    cause: "One malformed event blocks partition 7",
    why: "The consumer retries the same offset forever, so later events on that partition wait.",
    confirm: "Read the event at offset 99120.",
    confidence: "high",
    fixes: {
      immediate: [
        ["Move offset 99120 to a holding queue and continue", "Lag on partition 7 falls", "low"],
      ],
      short_term: [["Send unreadable events to a holding queue", "A bad event lands there", "low"]],
      preventive: [["Validate events when they are produced", "A bad event is refused", "medium"]],
    },
    missing: "Which producer wrote the malformed event",
  },
  {
    n: 1038,
    workspace: "platform",
    title: "Mobile app shows prices in the wrong currency",
    services: ["pricing", "cdn"],
    severity: "sev2",
    category: "data",
    status: "resolved",
    hoursAgo: 172,
    resolvedAfter: 1.8,
    report: "Some customers in Canada see US prices in the app.",
    logs: [
      [
        "@-18 INFO  cdn HIT /v2/prices vary=accept-encoding age=3120",
        "Price responses are cached without varying by country.",
      ],
    ],
    impact: "Canadian customers saw US prices for about two hours.",
    cause: "The CDN shared one cached price response between countries",
    why: "The cache key does not include the country, so the first visitor decides what others see.",
    confirm: "Request the same URL from two countries and compare.",
    confidence: "high",
    fixes: {
      immediate: [
        ["Turn off caching for the price route, and purge it", "Prices are correct", "low"],
      ],
      short_term: [["Add the country to the cache key", "Each country gets its own entry", "low"]],
      preventive: [["Test cached routes from two regions", "The check runs after release", "low"]],
    },
    missing: "Whether any order was charged the wrong amount",
  },
  {
    n: 1037,
    workspace: "platform",
    title: "Customer portal returns 502 in short bursts",
    services: ["portal", "gateway"],
    severity: "sev3",
    category: "availability",
    status: "resolved",
    hoursAgo: 205,
    resolvedAfter: 8.2,
    report: "The portal shows a gateway error for a few seconds, several times an hour.",
    logs: [
      [
        "@-25 INFO  portal worker exited code=137 rss=512MB",
        "The portal process is stopped when it reaches 512 MB of memory.",
      ],
    ],
    impact: "Short outages of 5 to 10 seconds, about six times an hour.",
    cause: "A memory leak makes the portal hit its limit and restart",
    why: "Exit code 137 with memory at the limit means the process was stopped for using too much.",
    confirm: "Take two heap snapshots an hour apart and compare them.",
    confidence: "medium",
    alternative: [
      "Traffic spikes need more memory than the limit allows",
      "Possible, but the restarts are evenly spaced rather than following traffic.",
      "Compare the restarts with the request rate.",
    ],
    fixes: {
      immediate: [["Run one more instance so restarts do not cause errors", "502s stop", "low"]],
      short_term: [["Find and fix the leak from heap snapshots", "Memory stays level", "medium"]],
      preventive: [["Alert when memory grows for six hours", "A test alert fires", "low"]],
    },
    missing: "Which release introduced the growth",
  },
  {
    n: 1036,
    workspace: "data",
    title: "Invoice PDFs missing tax lines",
    services: ["billing-export"],
    severity: "sev3",
    category: "data",
    status: "resolved",
    hoursAgo: 262,
    resolvedAfter: 20,
    report: "Invoices generated this week have no tax line for German customers.",
    logs: [
      [
        "@-300 WARN  billing-export tax_region=null for country=DE, skipping line",
        "The tax region is empty for Germany, so the line is skipped.",
      ],
    ],
    impact: "312 invoices were sent without a tax line.",
    cause: "The tax region table lost its German entry in a data import",
    why: "The export skips the line when no region is found, and only Germany is affected.",
    confirm: "Compare the tax region table with last week's backup.",
    confidence: "medium",
    fixes: {
      immediate: [["Restore the German tax region", "A new invoice shows the line", "low"]],
      short_term: [["Issue corrected invoices", "All 312 customers are notified", "medium"]],
      preventive: [["Fail the export when a region is missing", "A test export stops", "low"]],
    },
    missing: "Which import removed the entry",
  },
  {
    n: 1035,
    workspace: "platform",
    title: "API rate limits triggered for normal traffic",
    services: ["gateway"],
    severity: "sev3",
    category: "deployment",
    status: "resolved",
    hoursAgo: 318,
    resolvedAfter: 1.1,
    report: "Customers behind office networks get 429 responses during normal use.",
    logs: [
      [
        "@-20 INFO  gateway limiter key=ip limit=100/min (was key=api_key)",
        "The limiter now counts by address instead of by API key.",
      ],
    ],
    impact: "Customers who share one address were refused at busy times.",
    cause: "The rate limiter was changed to count by address",
    why: "Offices share one address, so their combined traffic passes the limit.",
    confirm: "Group the refused requests by address.",
    confidence: "high",
    fixes: {
      immediate: [["Count by API key again", "429 responses return to normal", "low"]],
      short_term: [["Add a separate, higher limit by address", "Office traffic passes", "low"]],
      preventive: [["Try limiter changes in report-only mode", "The mode logs only", "low"]],
    },
    missing: "Why the key was changed",
  },
  {
    n: 1034,
    workspace: "platform",
    title: "Orders database storage at 97%",
    services: ["orders-db"],
    severity: "sev2",
    category: "performance",
    status: "resolved",
    hoursAgo: 402,
    resolvedAfter: 2.9,
    report: "Storage on the orders database is almost full and growing quickly.",
    logs: [
      [
        "@-70 WARN  orders-db replication slot analytics_old inactive, retained_wal=412GB",
        "An unused replication slot keeps 412 GB of log files.",
      ],
    ],
    impact: "No outage. Writes would have stopped within about three hours.",
    cause: "An abandoned replication slot keeps old log files",
    why: "The slot has no reader, so the database keeps every log file for it.",
    confirm: "Check that nothing reads from analytics_old.",
    confidence: "high",
    fixes: {
      immediate: [
        ["Confirm the slot is unused, then remove it", "Free space rises within minutes", "medium"],
      ],
      short_term: [["Cap how much log a slot can keep", "The setting is active", "low"]],
      preventive: [["Alert on inactive slots", "A test slot triggers the alert", "low"]],
    },
    missing: "Who created the slot",
  },
  {
    n: 1033,
    workspace: "data",
    title: "Scheduled reports sent at the wrong hour",
    services: ["scheduler"],
    severity: "sev4",
    category: "other",
    status: "resolved",
    hoursAgo: 490,
    resolvedAfter: 30,
    report: "Weekly reports arrived an hour early for customers in Europe.",
    logs: [
      [
        "@-60 INFO  scheduler next_run computed offset=+02:00 zone=fixed",
        "The scheduler uses a fixed offset instead of a time zone.",
      ],
    ],
    impact: "Reports arrived an hour early. No data was wrong.",
    cause: "The schedule stores a fixed offset, so it ignores clock changes",
    why: "The reports moved by exactly one hour after the clocks changed.",
    confirm: "Compare the stored offset with the customer's time zone.",
    confidence: "high",
    fixes: {
      immediate: [["Correct the next run for European customers", "The next run is right", "low"]],
      short_term: [["Store the time zone name", "A clock change keeps the hour", "medium"]],
      preventive: [["Test schedules across a clock change", "The test runs in CI", "low"]],
    },
    missing: "How many customers rely on the exact hour",
    run: "cancelled",
  },
  {
    n: 1032,
    workspace: "platform",
    title: "Card payments declined by the provider",
    services: ["payments"],
    severity: "sev1",
    category: "dependency",
    status: "resolved",
    hoursAgo: 596,
    resolvedAfter: 1.6,
    report: "All card payments fail. We did not change anything today.",
    logs: [
      [
        "@-6 ERROR payments POST https://api.payments-vendor.example/charge -> 503",
        "The payment provider returns 503 for every charge.",
      ],
    ],
    impact: "All card payments failed for 96 minutes. Wallet payments worked.",
    cause: "An outage at the payment provider",
    why: "Every failure is a 503 from the provider, and nothing changed on our side.",
    confirm: "Check the provider's status page.",
    confidence: "high",
    fixes: {
      immediate: [
        ["Offer wallet payments first, and explain the problem", "Orders resume", "low"],
        ["Open an urgent ticket with the provider", "The provider acknowledges it", "low"],
      ],
      short_term: [["Queue card payments for later", "Queued payments complete", "medium"]],
      preventive: [["Add a second card provider", "A test charge uses the second one", "high"]],
    },
    missing: "When the provider expects to recover",
  },
  {
    n: 1031,
    workspace: "platform",
    title: "Inventory counts drift after restarts",
    services: ["inventory"],
    severity: "sev3",
    category: "data",
    status: "resolved",
    hoursAgo: 745,
    resolvedAfter: 26,
    report: "Stock levels are slightly wrong after each inventory service restart.",
    logs: [
      [
        "@-90 INFO  inventory shutdown: 37 buffered updates discarded",
        "Updates held in memory are lost when the service stops.",
      ],
    ],
    impact: "Stock was wrong by up to 40 units for popular items.",
    cause: "Buffered updates are lost when the service stops",
    why: "The log shows updates discarded at shutdown, and counts drift only after restarts.",
    confirm: "Restart a test instance while it holds updates.",
    confidence: "high",
    fixes: {
      immediate: [["Recount stock for affected items", "Counts match the warehouse", "low"]],
      short_term: [["Write buffered updates before stopping", "No updates are discarded", "low"]],
      preventive: [["Store updates in a durable queue", "A forced stop loses nothing", "medium"]],
    },
    missing: "How long this has been happening",
  },
  {
    n: 1030,
    workspace: "platform",
    title: "Password reset emails delayed by hours",
    services: ["notifications"],
    severity: "sev2",
    category: "performance",
    status: "resolved",
    hoursAgo: 860,
    resolvedAfter: 3.4,
    report: "Customers wait hours for password reset emails.",
    logs: [
      [
        "@-130 INFO  notifications queue depth=184220 campaign=spring_sale",
        "A marketing campaign added 184,220 messages to the same queue.",
      ],
    ],
    impact: "Password resets took up to four hours.",
    cause: "A marketing campaign filled the queue that resets also use",
    why: "Both kinds of email share one queue, and the delay began when the campaign started.",
    confirm: "Compare the queue depth with the campaign's start time.",
    confidence: "high",
    fixes: {
      immediate: [
        ["Pause the campaign until the queue clears", "Resets arrive in a minute", "low"],
      ],
      short_term: [
        ["Give account emails their own queue", "Campaigns do not delay them", "medium"],
      ],
      preventive: [["Alert when a reset waits over two minutes", "A test alert fires", "low"]],
    },
    missing: "How many customers gave up",
  },
  {
    n: 1029,
    workspace: "data",
    title: "Warehouse queries fail with memory errors",
    services: ["warehouse"],
    severity: "sev3",
    category: "performance",
    status: "resolved",
    hoursAgo: 1010,
    resolvedAfter: 9,
    report: "Several analysts report that their usual queries now fail.",
    logs: [
      [
        "@-45 ERROR warehouse out of memory: join on events_raw (no partition filter)",
        "A new report joins a full table without a date filter.",
      ],
    ],
    impact: "Analyst queries failed at busy times for most of a day.",
    cause: "A new report reads the whole events table",
    why: "The failing query has no date filter, and others fail only while it runs.",
    confirm: "Stop the report and rerun a failed query.",
    confidence: "medium",
    fixes: {
      immediate: [["Pause the new report", "Other queries succeed", "low"]],
      short_term: [["Add a date filter to the report", "It reads one day of data", "low"]],
      preventive: [
        ["Require a date filter on large tables", "A query without one fails", "medium"],
      ],
    },
    missing: "Who owns the new report",
  },
];
