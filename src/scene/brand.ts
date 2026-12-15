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
    name: "Boat", chip: "#FEFEFE", hull: "#FEFEFE", trim: "#060606", glow: "#FFFFFF",
    label: "Solar Cutter", motif: "A stepped waterline, a split solar sail and a white ion wake.",
    tagline: "Most powerful & affordable cloud VMs for agents",
  },
  munito: {
    name: "Munito", chip: "#A783FF", hull: "#7C3AED", trim: "#ECEFFF", glow: "#D6BBFF",
    label: "Pixel Cube", motif: "A sealed violet core with pixel corners and a luminous logic gate.",
    tagline: "Open-model AI cloud for Europe.",
  },
  briq: {
    name: "briq", chip: "#A8CBD2", hull: "#FFF6E7", trim: "#E96D52", glow: "#A8CBD2",
    label: "Brick Courier", motif: "A robot-eyed bridge flanked by two offset brick pods.",
    tagline: "Cloud sandboxes for your agents",
  },
  instabox: {
    name: "InstaBox", chip: "#3ECF8E", hull: "#0A0A0A", trim: "#3ECF8E", glow: "#3ECF8E",
    label: "Power Cell", motif: "A planar computer chassis with a mint power rail and amber pilot light.",
    tagline: "Cloud Computers for AI Agents",
  },
  luxor: {
    name: "Luxor", chip: "#FFC547", hull: "#0A0A0A", trim: "#FFC547", glow: "#09EB86",
    label: "Sunlance", motif: "Two rising gold fins frame a needle prow and mint drives.",
    tagline: "Cloud infrastructure for your code and agents",
  },
  agents37: {
    name: "Agent37", chip: "#BBC3B3", hull: "#FFFFFF", trim: "#6F7568", glow: "#EAF6FF",
    label: "Compute Skiff", motif: "A stripped-back flying wing with sage insets and a single drive.",
    tagline: "The Cheapest Sandbox for Agents.",
  },
  runcloud: {
    name: "run.cloud", chip: "#D5DAE1", hull: "#17191D", trim: "#FFFFFF", glow: "#CDEFFF",
    label: "Nimbus Lab", motif: "A stack of simulator decks rides a cluster of cloud-white nacelles.",
    tagline: "Infrastructure that agents love",
  },
  lizard: {
    name: "Lizard", chip: "#10B981", hull: "#070707", trim: "#10B981", glow: "#48FFC0",
    label: "Gecko", motif: "Four splayed stabilizers balance a sweeping, scale-dotted tail.",
    tagline: "The fastest cloud VMs for AI-generated code",
  },
  celesto: {
    name: "Celesto", chip: "#50E3C2", hull: "#0A0A0A", trim: "#50E3C2", glow: "#F5A623",
    label: "Disk Tender", motif: "A pixel terminal tows a detachable disk with amber activity lights.",
    tagline: "Ship faster at agent-scale",
  },
  superserve: {
    name: "Superserve", chip: "#90B091", hull: "#141414", trim: "#5B7C5C", glow: "#A0ED9C",
    label: "Vault Tug", motif: "Modular forest-green storage bays surround a radial cooling fan.",
    tagline: "Virtual machines for long-running agents",
  },
  orble: {
    name: "Orble", chip: "#9988FF", hull: "#FBFAF7", trim: "#27282B", glow: "#5B3FD9",
    label: "Box Scout", motif: "A rounded sensor head peers over twin silver cargo doors.",
    tagline: "Secure infrastructure for AI agents",
  },
  depot: {
    name: "Depot", chip: "#00AAFF", hull: "#EAECF0", trim: "#00AAFF", glow: "#A033FF",
    label: "Relay Runner", motif: "Three blue ribbon rails carry a stepped violet energy channel.",
    tagline: "Software delivery built for machine scale",
  },
  styne: {
    name: "Styne", chip: "#D9A07A", hull: "#0A0A0A", trim: "#F5F5F5", glow: "#D9A07A",
    label: "Survey Iris", motif: "Four swept vanes shield a square, sand-lit research sensor.",
    tagline: "Company records and RL environments",
  },
};

export const colors = Object.fromEntries(
  Object.entries(brands).map(([id, brand]) => [id, brand.chip]),
) as Record<ProviderId, string>;
