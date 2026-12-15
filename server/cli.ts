import { main } from "./index";
main().catch((e) => { console.error(String((e as Error).message ?? e)); process.exit(1); });
