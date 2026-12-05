// A stand-in for the Gemini API, for the local rehearsal of the production
// stack (scripts/smoke-local.sh). It answers every generateContent call with
// 8 canned gift ideas, so the whole create -> gifts -> play flow can run with
// no real API key and no network. Never used in production.
import { createServer } from "node:http";

const categories = [
  "Books & Stationery",
  "Food & Drink",
  "Beauty & Self-care",
  "Tech & Gadgets",
  "Fashion & Accessories",
  "Experience & Activity",
  "Home & Living",
  "Art & Craft",
];
const emojis = ["📓", "🍵", "🧴", "🎧", "🧣", "🎟️", "🕯️", "🎨"];

const suggestions = categories.map((category, i) => ({
  name: `Smoke gift ${i + 1}`,
  reason: `A canned reason for smoke gift ${i + 1}.`,
  priceRange: "Rp 100.000 - Rp 200.000",
  category,
  emoji: emojis[i],
}));

const body = JSON.stringify({
  candidates: [
    {
      content: {
        role: "model",
        parts: [{ text: JSON.stringify({ suggestions }) }],
      },
      finishReason: "STOP",
      index: 0,
    },
  ],
  modelVersion: "fake-gemini",
});

createServer((req, res) => {
  // Drain and ignore the request body: the prompt is not logged anywhere.
  req.resume();
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(body);
  });
}).listen(8089, "0.0.0.0", () => {
  console.log("fake gemini listening on 8089");
});
