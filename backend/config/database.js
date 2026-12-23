import mongoose from "mongoose";
import { env } from "./env.js";

export async function connectToDatabase() {
  await mongoose.connect(env.mongoUri);
  console.log("Connected to MongoDB.");
}
