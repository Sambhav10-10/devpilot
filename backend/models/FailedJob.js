import mongoose from "mongoose";

const failedJobSchema = new mongoose.Schema(
  {
    queueJobId: { type: String, required: true, unique: true },
    deliveryId: { type: String, required: true },
    headSha: { type: String, required: true },
    repository: { type: String, required: true },
    pullRequestNumber: { type: Number, required: true },
    attemptsMade: { type: Number, required: true },
    failedReason: { type: String, required: true }
  },
  { timestamps: true }
);

export default mongoose.model("FailedJob", failedJobSchema);
