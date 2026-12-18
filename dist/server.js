import { app } from "./app.js";
import { connectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
try {
    app.listen(env.PORT, async () => {
        console.log(`Bechedaw API listening on port ${env.PORT}`);
        try {
            await connectDatabase();
            console.log("Bechedaw database connection ready");
        }
        catch (error) {
            console.error("Bechedaw database connection failed:", error instanceof Error ? error.message : error);
        }
    });
}
catch (error) {
    console.error("Bechedaw API startup failed:", error instanceof Error ? error.message : error);
    process.exit(1);
}
