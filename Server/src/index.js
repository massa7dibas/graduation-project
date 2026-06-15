const dotenv = require("dotenv");
const http = require("http");

dotenv.config();

const app = require("./app");
const bootstrapDatabase = require("./config/bootstrapDatabase");
const { initSocket } = require("./services/socketService");
const { backfillMeetingRecordingTranscripts } = require("./services/trainingMeetingTranscriptionService");

const port = Number(process.env.PORT || 4000);
const host = process.env.HOST || "0.0.0.0";
const publicUrl = process.env.SERVER_PUBLIC_URL || `http://localhost:${port}`;

async function startServer() {
  try {
    await bootstrapDatabase();
    const server = http.createServer(app);
    initSocket(server);

    server.listen(port, host, () => {
      // eslint-disable-next-line no-console
      console.log(`Internova API is running on ${publicUrl}`);
    });

    void backfillMeetingRecordingTranscripts()
      .then((count) => {
        // eslint-disable-next-line no-console
        console.log(`Meeting transcript backfill scanned ${count} audio recording(s).`);
      })
      .catch((error) => {
        // eslint-disable-next-line no-console
        console.error("Meeting transcript backfill failed:", error.message);
      });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error("Failed to start server:", error.message);
    process.exit(1);
  }
}

startServer();
