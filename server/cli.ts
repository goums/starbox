import { main } from "./index";
import { feedMain } from "./feed/cli";
const run = process.argv[2] === "feed" ? feedMain(process.argv.slice(3)) : main();
run.catch((e) => { console.error(String((e as Error).message ?? e)); process.exit(1); });
