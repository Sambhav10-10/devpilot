import app from "./app.js";
import { connectToDatabase } from "./config/database.js";
import { env } from "./config/env.js";

async function startServer() {
  try {
    await connectToDatabase();
    app.listen(env.port, () => {
      console.log(`DevPilot API listening on port ${env.port}.`);
    });
  } catch (error) {
    console.error(`Failed to start DevPilot: ${error.message}`);
    process.exitCode = 1;
  }
}

startServer();
