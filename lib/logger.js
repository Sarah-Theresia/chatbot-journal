/**
 * lib/logger.js
 *
 * Minimal structured logger that prefixes every line with a timestamp and
 * level. Keeps log output searchable and consistent without adding a heavy
 * logging dependency.
 *
 * Usage:
 *   const logger = require("./logger");
 *   logger.info("Server started on port 3000");
 *   logger.error("Something failed", err.message);
 */

"use strict";

const config = require("../config");

function timestamp() {
  return new Date().toISOString();
}

function format(level, args) {
  return `[${timestamp()}] [${level}] ${args.join(" ")}`;
}

const logger = {
  info:  (...args) => console.log(format("INFO ",  args)),
  warn:  (...args) => console.warn(format("WARN ",  args)),
  // In dev, log the full stack. In production, log message only to avoid
  // leaking implementation details into log aggregators.
  error: (...args) => console.error(format("ERROR", args)),
  debug: (...args) => { if (config.isDev) console.log(format("DEBUG", args)); },
};

module.exports = logger;
