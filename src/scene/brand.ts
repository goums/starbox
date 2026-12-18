import type { ProviderId } from "../types";

interface Brand {
  name: string;
  chip: string;
  hull: string;
  trim: string;
  glow: string;
  label: string;
  motif: string;
  tagline: string;
}

export const brands: Record<ProviderId, Brand> = {
  boat: {
    name: "Boat", chip: "#929FD3", hull: "#263FA9", trim: "#E0E3F2", glow: "#A6DFFF",
    label: "Solar Cutter", motif: "A curved ocean-blue solar sail above a silver waterline.",
    tagline: "Most powerful & affordable cloud VMs for agents",
  },
  munito: {
    name: "Munito", chip: "#B897FF", hull: "#702CF6", trim: "#211629", glow: "#D7FA4A",
    label: "Pixel Cube", motif: "A sealed violet cube with a lime pixel at its core.",
    tagline: "Open-model AI cloud for Europe.",
  },
  briq: {
    name: "briq", chip: "#FF7D4F", hull: "#F06A3C", trim: "#381D21", glow: "#FFF6E7",
    label: "Brick Courier", motif: "Two stacked bricks with a studded cap and square robot eyes.",
    tagline: "Cloud sandboxes for your agents",
  },
  instabox: {
    name: "InstaBox", chip: "#3ECF8E", hull: "#3ECF8E", trim: "#102F31", glow: "#B9F7D8",
    label: "Power Cell", motif: "A clipped emerald battery pack with a lightning bolt on its lid.",
    tagline: "Cloud Computers for AI Agents",
  },
  luxor: {
    name: "Luxor", chip: "#FFC547", hull: "#FFC547", trim: "#352938", glow: "#09EB86",
    label: "Sunlance", motif: "Two rising gold fins frame a needle prow and mint drives.",
    tagline: "Cloud infrastructure for your code and agents",
  },
  agents37: {
    name: "Agent37", chip: "#A8C38E", hull: "#819B68", trim: "#1A2726", glow: "#D9FF87",
    label: "Crescent Skiff", motif: "An open crescent of sage armor with a luminous inner eye.",
    tagline: "The Cheapest Sandbox for Agents.",
  },
  runcloud: {
    name: "run.cloud", chip: "#6EE7F9", hull: "#6EE7F9", trim: "#275783", glow: "#CDEFFF",
    label: "Nimbus Lab", motif: "A cluster of cyan cloud cells suspended above a dark flight deck.",
    tagline: "Infrastructure that agents love",
  },
  lizard: {
    name: "Lizard", chip: "#10B981", hull: "#10B981", trim: "#103939", glow: "#A7FFDB",
    label: "Gecko", motif: "Four splayed stabilizers balance a long, curling tail.",
    tagline: "The fastest cloud VMs for AI-generated code",
  },
  celesto: {
    name: "Celesto", chip: "#FF7959", hull: "#F04C24", trim: "#281E27", glow: "#FFD278",
    label: "Shell Disk", motif: "A vermilion saucer with a command prompt set into its shell.",
    tagline: "Ship faster at agent-scale",
  },
  superserve: {
    name: "Superserve", chip: "#B2FAB4", hull: "#B2FAB4", trim: "#233B35", glow: "#9DE89F",
    label: "Vault Tug", motif: "Two broad mint storage bays flank a three-blade cooling fan.",
    tagline: "Virtual machines for long-running agents",
  },
  orble: {
    name: "Orble", chip: "#AB9BFF", hull: "#5B3FD9", trim: "#19172F", glow: "#DFDAFF",
    label: "Box Scout", motif: "A round-eyed violet scout above twin cargo skids.",
    tagline: "Secure infrastructure for AI agents",
  },
  depot: {
    name: "Depot", chip: "#00AAFF", hull: "#00AAFF", trim: "#A033FF", glow: "#BB97FF",
    label: "Relay Runner", motif: "A folded electric-blue ribbon with a violet racing stripe.",
    tagline: "Software delivery built for machine scale",
  },
  styne: {
    name: "Styne", chip: "#D9A07A", hull: "#D9A07A", trim: "#372A30", glow: "#FFD8A1",
    label: "Survey Iris", motif: "Four apricot vanes sweep around a square research sensor.",
    tagline: "Company records and RL environments",
  },
  avrea: {
    name: "Avrea", chip: "#DEA752", hull: "#D88D26", trim: "#5D3B20", glow: "#D9FA99",
    label: "Sprint Courier", motif: "A golden runner with twin ear intakes, swept fins and green check lights.",
    tagline: "From code to production, faster",
  },
  archil: {
    name: "Archil", chip: "#F4A59B", hull: "#CA5551", trim: "#1E1918", glow: "#FFF4EF",
    label: "Archive Ark", motif: "A coral vault spans twin disk platters and a spinning read head.",
    tagline: "The serverless runtime for intelligence.",
  },
  groundbox: {
    name: "Groundbox", chip: "#EC9168", hull: "#E27D4E", trim: "#23211F", glow: "#FAF9F7",
    label: "Ground Hauler", motif: "A copper cab rides twin crawler skids behind a wide grading blade.",
    tagline: "CI runners and Linux VMs for coding agents",
  },
};

export const colors = Object.fromEntries(
  Object.entries(brands).map(([id, brand]) => [id, brand.chip]),
) as Record<ProviderId, string>;
