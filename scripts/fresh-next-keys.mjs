// Next keeps its preview keys in the build cache for two weeks. Packages made before 30 December 2026
// held those keys and could be downloaded by anyone, so every build makes new ones.
import fs from "node:fs";

fs.rmSync(".next/cache/.previewinfo", { force: true });
