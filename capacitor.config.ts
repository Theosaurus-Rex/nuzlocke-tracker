import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "dev.theoharris.nuzlocketracker",
  appName: "Nuzlocke Tracker",
  webDir: "dist",
  ios: {
    contentInset: "always",
    backgroundColor: "#faf9f5",
  },
};

export default config;
