/** Examples to try. The demo has a prepared result for each one. */
export const samplePrompts = [
  {
    incidentId: "INC-1044",
    label: "Suspicious admin activity",
    prompt: "Three admin accounts were created overnight by an engineer who was asleep. What now?",
  },
  {
    incidentId: "INC-1039",
    label: "Growing pipeline lag",
    prompt: "Our event pipeline is 40 minutes behind and the gap is growing. Only partition 7.",
  },
  {
    incidentId: "INC-1032",
    label: "Payments failing",
    prompt: "All card payments fail and we did not change anything today.",
  },
  {
    incidentId: "INC-1037",
    label: "Intermittent 502s",
    prompt: "The customer portal returns a 502 for a few seconds, several times an hour.",
  },
];
