import { app } from "./app.js";

const DEFAULT_PORT = 3000;
const HOST = "0.0.0.0";
const SHUTDOWN_TIMEOUT_MS = 10_000;

function resolvePort(value: string | undefined): number {
  if (value === undefined) {
    return DEFAULT_PORT;
  }

  const port = Number(value);

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }

  return port;
}

const port = resolvePort(process.env["PORT"]);
const server = app.listen(port, HOST, () => {
  console.info(`API listening on http://${HOST}:${port}`);
});

server.on("error", (error: NodeJS.ErrnoException) => {
  console.error("API server failed", {
    code: error.code ?? "UNKNOWN",
    name: error.name,
  });
  process.exitCode = 1;
});

let shutdownStarted = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shutdownStarted) {
    return;
  }

  shutdownStarted = true;
  console.info(`${signal} received; closing API server`);

  const forceShutdown = setTimeout(() => {
    console.error("API server shutdown timed out");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceShutdown.unref();

  server.close((error) => {
    clearTimeout(forceShutdown);

    if (error !== undefined) {
      console.error("API server shutdown failed", { name: error.name });
      process.exitCode = 1;
      return;
    }

    console.info("API server closed");
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
