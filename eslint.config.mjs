import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // The 3D course map drives three.js imperatively: useFrame callbacks and
    // TransformControls handlers mutate meshes, materials and camera state
    // directly every frame, which is how react-three-fiber is meant to be
    // used. The React Compiler immutability and ref rules cannot model that,
    // so they are off for the scene only. Everything else still applies here,
    // and both rules stay on for the rest of the app.
    files: ["src/components/map/**/*.tsx", "src/components/map/**/*.ts"],
    rules: {
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
