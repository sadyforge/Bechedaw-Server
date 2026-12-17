import { app } from "./app.js";
import { connectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
try {
    await connectDatabase();
    app.listen(env.PORT, () => console.log(`Bechedaw API listening on port ${env.PORT}`));
}
catch (error) {
    console.error("Bechedaw API startup failed:", error instanceof Error ? error.message : error);
    process.exit(1);
}
