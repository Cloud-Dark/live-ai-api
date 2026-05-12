require("dotenv").config();
const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const path = require("path");

const API_KEY = process.env.GEMINI_API_KEY;
const PORT = process.env.PORT || 3000;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`;

// Warna terminal
const C = {
  reset: "\x1b[0m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
};

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// WebSocket proxy logic
wss.on("connection", (clientWs) => {
  const sendDebug = (level, message, data) => {
    clientWs.send(JSON.stringify({ debug: { level, message, data, time: new Date().toISOString() } }));
  };

  console.log(`${C.cyan}Client connected${C.reset}`);
  sendDebug("info", "Client connected to local server");

  if (!API_KEY || API_KEY === "YOUR_API_KEY_HERE" || API_KEY.startsWith("YOUR_")) {
    console.error(`${C.red}API Key is missing or invalid!${C.reset}`);
    sendDebug("error", "API Key is missing or invalid");
    clientWs.send(JSON.stringify({ error: "API Key belum diisi atau tidak valid di file .env" }));
    clientWs.close();
    return;
  }

  const history = [];
  sendDebug("success", `Ready to chat with Gemini model ${MODEL}`);

  clientWs.on("message", async (data) => {
    try {
      const parsed = JSON.parse(data.toString());
      if (!parsed.text) return;

      history.push({ role: "user", parts: [{ text: parsed.text }] });
      const payload = {
        systemInstruction: {
          parts: [
            {
              text: "Kamu adalah asisten AI yang ramah dan helpful. Jawab dalam Bahasa Indonesia dengan natural dan singkat, seperti ngobrol biasa dengan teman.",
            },
          ],
        },
        contents: history,
      };

      sendDebug("out", "Sending user message to Gemini", payload);
      const response = await fetch(GEMINI_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      sendDebug(response.ok ? "in" : "error", "Received Gemini response", result);

      if (!response.ok) {
        const message = result.error?.message || "Gemini API error";
        clientWs.send(JSON.stringify({ error: message }));
        return;
      }

      const parts = result.candidates?.[0]?.content?.parts || [];
      const text = parts.map((part) => part.text || "").join("");
      if (!text) {
        clientWs.send(JSON.stringify({ error: "Gemini tidak mengirim jawaban teks." }));
        return;
      }

      history.push({ role: "model", parts: [{ text }] });
      clientWs.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ text }] }, turnComplete: true } }));
    } catch (e) {
      console.error("Error handling client message:", e);
      sendDebug("error", `Error handling client message: ${e.message}`);
      clientWs.send(JSON.stringify({ error: `Server error: ${e.message}` }));
    }
  });

  clientWs.on("close", () => {
    console.log("Client disconnected");
  });
});

server.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
