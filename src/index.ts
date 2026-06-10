#!/usr/bin/env node
import { run } from "./cli/index.js";

run(process.argv).then((code) => {
  process.exitCode = code;
});
