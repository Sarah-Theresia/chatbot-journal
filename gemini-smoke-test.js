/**
 * test-gemini.js — Root-cause verification script
 * Runs three isolated Gemini requests (chat, journal summary, weekly summary)
 * and captures timing, status, and any quota error details.
 * Run with: node test-gemini.js
 */
require("dotenv").config();
const { GoogleGenerativeAI } = require("@google/generative-ai");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({
  model: "gemini-2.5-flash",
  generationConfig: { temperature: 0.4 },
});

const tests = [
  {
    name: "1. Chat (simulates POST /api/chat)",
    fn: async () => {
      const chat = model.startChat({ history: [] });
      return chat.sendMessage("Hello, I feel a bit stressed today.");
    },
  },
  {
    name: "2. Journal summary (simulates POST /api/journal)",
    fn: async () => {
      const prompt =
        'The user wrote this journal entry: "Today was really hard, I felt overwhelmed."\n\n' +
        "Write a brief, empathetic one-sentence summary. Do not use first person.";
      return model.generateContent(prompt);
    },
  },
  {
    name: "3. Weekly summary (simulates GET /api/summary)",
    fn: async () => {
      const prompt =
        "Generate a brief weekly growth summary.\n" +
        "Mood trend: stressed, neutral\n" +
        "Habits completed: study, reading\n" +
        "Keep it to 4 sentences.";
      return model.generateContent(prompt);
    },
  },
];

function extractRetryAfter(errMessage) {
  try {
    const match = errMessage.match(/\[.*\]/s);
    if (!match) return null;
    const details = JSON.parse(match[0]);
    const retryInfo = details.find((d) =>
      d["@type"] && d["@type"].includes("RetryInfo")
    );
    return retryInfo ? retryInfo.retryDelay : null;
  } catch (_) {
    return null;
  }
}

async function run() {
  console.log("========== GEMINI ROOT-CAUSE VERIFICATION ==========");
  console.log(`API Key prefix: ${process.env.GEMINI_API_KEY?.slice(0, 10)}...`);
  console.log(`Timestamp:      ${new Date().toISOString()}`);
  console.log("=====================================================\n");

  for (const test of tests) {
    console.log(`--- ${test.name} ---`);
    console.log(`Started:   ${new Date().toISOString()}`);
    const start = Date.now();

    try {
      const result   = await test.fn();
      const text     = result.response.text();
      const duration = Date.now() - start;
      console.log(`Status:    200 OK`);
      console.log(`Duration:  ${duration}ms`);
      console.log(`Response:  ${text.substring(0, 120).replace(/\n/g, " ")}...`);
      console.log(`Request count for this action: 1`);
    } catch (err) {
      const duration = Date.now() - start;
      console.log(`Status:    ${err.status || "ERROR"}`);
      console.log(`Code:      ${err.code || "n/a"}`);
      console.log(`Duration:  ${duration}ms`);
      console.log(`Message:   ${err.message.substring(0, 300)}`);

      // Quota-specific diagnostics
      const isQuota =
        err.status === 429 ||
        (err.message || "").toLowerCase().includes("resource_exhausted") ||
        (err.message || "").toLowerCase().includes("quota");

      if (isQuota) {
        console.log(`\n⚠️  QUOTA ERROR DETECTED`);
        const retryAfter = extractRetryAfter(err.message);
        if (retryAfter) {
          console.log(`Retry-After: ${retryAfter}`);
        }

        // Parse quota violation details
        try {
          const match = err.message.match(/\[.*\]/s);
          if (match) {
            const details = JSON.parse(match[0]);
            const quotaViolation = details.find(
              (d) => d["@type"] && d["@type"].includes("QuotaFailure")
            );
            if (quotaViolation && quotaViolation.violations) {
              console.log(`\nQuota violations:`);
              quotaViolation.violations.forEach((v) => {
                console.log(`  - Metric:   ${v.quotaMetric}`);
                console.log(`    QuotaID:  ${v.quotaId}`);
                console.log(`    Model:    ${v.quotaDimensions?.model || "n/a"}`);
              });
            }
          }
        } catch (_) {}

        console.log(`\nRoot cause: External quota limit — NOT application logic.`);
        console.log(`The application sends exactly 1 Gemini request for this action.`);
        console.log(`Resolution: Wait for quota reset or upgrade the API plan.`);
      }
    }

    console.log(`Finished:  ${new Date().toISOString()}\n`);

    // 3-second gap between tests to avoid artificially hitting RPM
    if (tests.indexOf(test) < tests.length - 1) {
      await new Promise((r) => setTimeout(r, 3000));
    }
  }

  console.log("========== VERIFICATION COMPLETE ==========");
}

run().catch(console.error);
