import { z } from "zod";

// Zod normally generates code for its schemas. The Content-Security-Policy blocks that, and each
// attempt is reported as an error. Zod decides while a schema is being defined, so main.tsx
// imports this file first.
z.config({ jitless: true });
