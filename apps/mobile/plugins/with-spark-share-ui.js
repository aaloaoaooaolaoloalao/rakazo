const fs = require("node:fs");
const path = require("node:path");
const { withFinalizedMod } = require("expo/config-plugins");

const TARGET = "expo-sharing-extension";
const SOURCE = "ShareIntoViewController.swift";

/**
 * Overwrites expo-sharing's share controller after that plugin writes its template.
 * List this plugin before `expo-sharing`: finalized mods run in reverse order.
 */
function withSparkShareUi(config) {
  return withFinalizedMod(config, [
    "ios",
    (config) => {
      const from = path.join(__dirname, "..", "ios-share-extension", SOURCE);
      const to = path.join(config.modRequest.platformProjectRoot, TARGET, SOURCE);
      if (!fs.existsSync(to)) {
        throw new Error(`${TARGET} is missing ${SOURCE}; keep expo-sharing enabled on iOS.`);
      }
      fs.copyFileSync(from, to);
      return config;
    },
  ]);
}

module.exports = withSparkShareUi;
