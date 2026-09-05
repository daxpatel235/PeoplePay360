export type PaletteId =
  | "violet"
  | "azure"
  | "emerald"
  | "amber"
  | "rose"
  | "slate";

export interface PaletteTokens {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
}

export interface Palette {
  id: PaletteId;
  label: string;
  swatch: string; // representative hex for the picker dot
  dark: PaletteTokens;
  light: PaletteTokens;
}

// Each palette defines both modes explicitly so no combination can render
// one mode's text on the other mode's background.
export const PALETTES: Palette[] = [
  {
    id: "violet",
    label: "Violet (Default)",
    swatch: "#a78bfa",
    dark: {
      primary: "#d2bbff",
      onPrimary: "#3f008e",
      primaryContainer: "#7c3aed",
      onPrimaryContainer: "#ede0ff",
      secondary: "#b4c5ff",
      secondaryContainer: "#0053db",
      onSecondaryContainer: "#cdd7ff",
      tertiary: "#68dba9",
      tertiaryContainer: "#007551",
      onTertiaryContainer: "#88fbc6",
    },
    light: {
      primary: "#6d28d9",
      onPrimary: "#ffffff",
      primaryContainer: "#ede0ff",
      onPrimaryContainer: "#3f008e",
      secondary: "#2f5fdc",
      secondaryContainer: "#dbe1ff",
      onSecondaryContainer: "#001c6b",
      tertiary: "#0f8a5f",
      tertiaryContainer: "#c1f5db",
      onTertiaryContainer: "#003825",
    },
  },
  {
    id: "azure",
    label: "Azure",
    swatch: "#5aa9ff",
    dark: {
      primary: "#9fcaff",
      onPrimary: "#00325a",
      primaryContainer: "#0a5fb4",
      onPrimaryContainer: "#d6e8ff",
      secondary: "#93e0ff",
      secondaryContainer: "#005a6e",
      onSecondaryContainer: "#c6f1ff",
      tertiary: "#8fdba0",
      tertiaryContainer: "#1c6b3a",
      onTertiaryContainer: "#c3f5cd",
    },
    light: {
      primary: "#0b5fb4",
      onPrimary: "#ffffff",
      primaryContainer: "#d6e8ff",
      onPrimaryContainer: "#00325a",
      secondary: "#00697e",
      secondaryContainer: "#bdefff",
      onSecondaryContainer: "#003641",
      tertiary: "#1c7a41",
      tertiaryContainer: "#c3f5cd",
      onTertiaryContainer: "#04431e",
    },
  },
  {
    id: "emerald",
    label: "Emerald",
    swatch: "#34d399",
    dark: {
      primary: "#7fe6bd",
      onPrimary: "#003824",
      primaryContainer: "#0f7a52",
      onPrimaryContainer: "#c1f5db",
      secondary: "#b4c5ff",
      secondaryContainer: "#0053db",
      onSecondaryContainer: "#cdd7ff",
      tertiary: "#ffcb80",
      tertiaryContainer: "#8a5a00",
      onTertiaryContainer: "#ffe4b0",
    },
    light: {
      primary: "#0d7f56",
      onPrimary: "#ffffff",
      primaryContainer: "#c1f5db",
      onPrimaryContainer: "#003824",
      secondary: "#2f5fdc",
      secondaryContainer: "#dbe1ff",
      onSecondaryContainer: "#001c6b",
      tertiary: "#9a6300",
      tertiaryContainer: "#ffe4b0",
      onTertiaryContainer: "#3a2400",
    },
  },
  {
    id: "amber",
    label: "Amber",
    swatch: "#fbbf24",
    dark: {
      primary: "#ffcb80",
      onPrimary: "#472a00",
      primaryContainer: "#8a5a00",
      onPrimaryContainer: "#ffe4b0",
      secondary: "#ffb4a8",
      secondaryContainer: "#93000a",
      onSecondaryContainer: "#ffdad2",
      tertiary: "#93d4ff",
      tertiaryContainer: "#004b73",
      onTertiaryContainer: "#c9e7ff",
    },
    light: {
      primary: "#8a5a00",
      onPrimary: "#ffffff",
      primaryContainer: "#ffe4b0",
      onPrimaryContainer: "#472a00",
      secondary: "#a53d34",
      secondaryContainer: "#ffdad2",
      onSecondaryContainer: "#410100",
      tertiary: "#00618e",
      tertiaryContainer: "#c9e7ff",
      onTertiaryContainer: "#001e2e",
    },
  },
  {
    id: "rose",
    label: "Rose",
    swatch: "#fb7185",
    dark: {
      primary: "#ffb2bb",
      onPrimary: "#650021",
      primaryContainer: "#93003d",
      onPrimaryContainer: "#ffd9dd",
      secondary: "#e3bdff",
      secondaryContainer: "#5c0dcf",
      onSecondaryContainer: "#f1dcff",
      tertiary: "#ffd08c",
      tertiaryContainer: "#7a4b00",
      onTertiaryContainer: "#ffdfb5",
    },
    light: {
      primary: "#b3004a",
      onPrimary: "#ffffff",
      primaryContainer: "#ffd9dd",
      onPrimaryContainer: "#3f0016",
      secondary: "#7327c2",
      secondaryContainer: "#f1dcff",
      onSecondaryContainer: "#2c0058",
      tertiary: "#8a5300",
      tertiaryContainer: "#ffdfb5",
      onTertiaryContainer: "#2c1800",
    },
  },
  {
    id: "slate",
    label: "Slate Mono",
    swatch: "#94a3b8",
    dark: {
      primary: "#c7d2e2",
      onPrimary: "#263140",
      primaryContainer: "#48576b",
      onPrimaryContainer: "#dde5f5",
      secondary: "#b9c6d6",
      secondaryContainer: "#3d4a5a",
      onSecondaryContainer: "#d5e2f2",
      tertiary: "#a9d0c6",
      tertiaryContainer: "#2e5349",
      onTertiaryContainer: "#c5ece1",
    },
    light: {
      primary: "#47566a",
      onPrimary: "#ffffff",
      primaryContainer: "#dde5f5",
      onPrimaryContainer: "#101c2b",
      secondary: "#4d5c6e",
      secondaryContainer: "#d5e2f2",
      onSecondaryContainer: "#0c1c2c",
      tertiary: "#3c6357",
      tertiaryContainer: "#c5ece1",
      onTertiaryContainer: "#00201a",
    },
  },
];

export function getPalette(id: PaletteId): Palette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}
