import { loadEnvFile } from "../env";
import { ALLOWED_HOSTS } from "./guard";
import { serveFeed } from "./http";
import { createFeedProducerFromEnv } from "./producer";

const HELP = `starbox feed: publish an anonymous sandbox activity feed (sandbox-activity-feed/v1)

Usage: starbox feed [--port N] [--host ADDR] [--env FILE] [--hosts]

  --port N    listen port (default FEED_PORT or 8787)
  --host A    bind address (default FEED_HOST or 127.0.0.1)
  --env FILE  also read keys from this .env file (process env wins)
  --hosts     print the provider hostnames this producer may call, then exit

Keys come from the environment (BOAT_API_KEY, MUNITO_API_KEY, ... plus MUNITO_API_KEY__PROD for a second key set, or FEED_KEYS JSON).
Serves GET /feed.json and GET /healthz only. See FEED.md.`;

export async function feedMain(argv: string[], baseEnv: Record<string, string | undefined> = process.env): Promise<void> {
  const val = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  if (argv.includes("--help") || argv.includes("-h")) { console.log(HELP); return; }
  if (argv.includes("--hosts")) { console.log(ALLOWED_HOSTS.join("\n")); return; }
  const envFile = val("--env");
  const env = { ...(envFile ? loadEnvFile(envFile) : undefined), ...baseEnv };
  const producer = createFeedProducerFromEnv(env);
  const counts = producer.providersWithKeys();
  const host = val("--host") ?? env.FEED_HOST ?? "127.0.0.1";
  const port = Number(val("--port") ?? env.FEED_PORT ?? 8787);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("feed: bad port");
  if (!Object.keys(counts).length) throw new Error("feed: no provider keys found in the environment (see starbox feed --help)");
  const srv = await serveFeed(producer, { host, port });
  console.log(`feed: serving http://${host}:${srv.port}/feed.json (providers: ${Object.entries(counts).map(([p, n]) => `${p}${n > 1 ? `x${n}` : ""}`).join(", ")}; interval ${producer.intervalSeconds}s)`);
  void producer.start();
  const quit = () => { producer.stop(); void srv.close().then(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); };
  process.on("SIGINT", quit); process.on("SIGTERM", quit);
}
