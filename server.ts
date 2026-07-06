import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

// Initialize Gemini client lazily to prevent crashing on boot if key is missing
let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("រកមិនឃើញ GEMINI_API_KEY នៅក្នុងប្រព័ន្ធទេ។ សូមកំណត់ API Key របស់អ្នកនៅក្នុង Settings > Secrets ឬបញ្ចូលក្នុង Settings ផ្ទាល់ខ្លួន។");
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

function getGeminiClientForRequest(req: express.Request): GoogleGenAI {
  const customApiKey = req.headers['x-api-key'];
  if (customApiKey && typeof customApiKey === 'string' && customApiKey.trim() !== '') {
    return new GoogleGenAI({
      apiKey: customApiKey.trim(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return getGeminiClient();
}

// Utility for calling with retries
async function callWithRetry<T>(fn: () => Promise<T>, retries = 3, delay = 2000): Promise<T> {
  try {
    return await fn();
  } catch (error: any) {
    let is429 = false;
    let errorMsg = "";

    try {
      const errorJson = JSON.stringify(error);
      errorMsg = errorJson;
      if (
        errorJson.includes("429") || 
        errorJson.includes("RESOURCE_EXHAUSTED") || 
        errorJson.includes("quota")
      ) {
        is429 = true;
      }
    } catch (e) {
      // ignore serialization issues
    }

    const status = error?.status || error?.code || error?.error?.code || error?.status_code;
    const msg = error?.message || error?.error?.message || "";
    if (errorMsg === "") {
      errorMsg = String(msg || error);
    }

    if (
      status === 429 || 
      String(status) === "429" ||
      msg.includes("429") || 
      msg.includes("RESOURCE_EXHAUSTED") ||
      msg.includes("quota")
    ) {
      is429 = true;
    }

    if (is429 && retries > 0) {
      console.warn(`429/RESOURCE_EXHAUSTED encountered. Retrying in ${delay}ms... (${retries} retries left).`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return callWithRetry(fn, retries - 1, delay * 1.5);
    }
    throw error;
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Use large body limits for transcribing and processing audio files
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // API Route: Translate Subtitles Chunk
  app.post("/api/translate", async (req, res) => {
    try {
      const { subtitles, modelName, targetLanguage, options } = req.body;
      
      if (!subtitles || !Array.isArray(subtitles)) {
        return res.status(400).json({ error: "មិនមានទិន្នន័យអត្ថបទសម្រាប់បកប្រែទេ" });
      }

      const client = getGeminiClientForRequest(req);
      
      // Reduce payload size to save tokens
      const inputList = subtitles.map((s: any) => ({
        id: s.id,
        t: s.text
      }));

      let systemInstruction = `
        You are an elite professional video translator and localizer. 
        TASK: Translate the "t" field into natural, highly fluent, and accurate ${targetLanguage || 'Khmer'}.
        RULES:
        1. Output MUST be a valid JSON array of objects.
        2. Each object MUST have keys: "id" (original id) and "t" (translated text).
        3. Keep the "id" exactly the same as provided.
        4. Translate idioms, expressions, and culture-specific phrases into their most natural equivalents in the target language rather than word-for-word translation.
        5. Maintain cohesive flow, appropriate formality, and context across subtitle segments.
        6. Keep subtitle lines reasonably concise to ensure they fit well within standard screen reading limits.
        7. Return purely valid JSON adhering to the specified schema, with no markdown backticks, explanations, or leading/trailing text.
      `;

      if (options?.tone) {
        systemInstruction += `\n8. TONE: Please use a style/tone that is: ${options.tone}.`;
      }

      if (options?.glossary && options.glossary.trim()) {
        systemInstruction += `\n9. GLOSSARY/TERMINOLOGY: You MUST respect the following translation glossary mappings exactly if they match terms in the source text:\n${options.glossary.trim()}`;
      }

      const response = await callWithRetry(() => client.models.generateContent({
        model: modelName || 'gemini-3.5-flash',
        contents: { parts: [{ text: `Translate this JSON array to ${targetLanguage || 'Khmer'}:\n${JSON.stringify(inputList)}` }] },
        config: {
          systemInstruction,
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                t: { type: Type.STRING }
              },
              required: ["id", "t"]
            }
          }
        },
      }));

      let responseText = response.text || '';
      responseText = responseText.trim();
      if (responseText.startsWith('```')) {
        responseText = responseText.replace(/^```(json)?/i, '').replace(/```$/i, '').trim();
      }

      const translatedData = JSON.parse(responseText);
      
      const results = subtitles.map((original: any) => {
        const match = translatedData.find((t: any) => String(t.id) === String(original.id));
        return {
          ...original,
          text: match ? match.t : original.text,
          originalText: original.text
        };
      });

      return res.json({ subtitles: results });
    } catch (error: any) {
      console.error("Server translation error:", error);
      const is429 = error?.message?.includes("429") || error?.message?.includes("RESOURCE_EXHAUSTED") || error?.message?.includes("quota");
      return res.status(500).json({ 
        error: is429 
          ? "បានកកស្ទះ ឬអស់កម្រិតកូតា (Quota/Rate Limit Exceeded)៖ សូមរង់ចាំមួយស្របក់ រួចចុចព្យាយាមម្តងទៀត។" 
          : `ការបកប្រែមានបញ្ហា៖ ${error.message || 'JSON Parsing Error'}` 
      });
    }
  });

  // API Route: Transcribe Audio File to SRT
  app.post("/api/transcribe", async (req, res) => {
    try {
      const { base64Audio, mimeType, modelName, targetLanguage } = req.body;

      if (!base64Audio) {
        return res.status(400).json({ error: "មិនមានឯកសារសំឡេងឡើយ" });
      }

      const client = getGeminiClientForRequest(req);

      const systemInstruction = `
        You are an elite AI audio-to-SRT engine.
        1. TIMING: Start first timestamp ALWAYS at 00:00:00,000.
        2. VERBATIM: Transcribe EVERY audible word.
        3. LANGUAGE: Generate output in ${targetLanguage || 'Khmer'}.
        4. GENDER DETECTION: For EACH segment, detect if the speaker is "male" or "female".
        5. ECHO/THINKING DETECTION: Detect if the speaker's voice has an echo effect (often used for thinking or inner monologue).
        6. FORMAT: You MUST return a JSON object with:
           - "segments": An array of objects, each with "startTime", "endTime", "text", "gender" ("male", "female", or "unknown"), and "isEcho" (boolean).
           - "overallGender": The primary gender of the entire clip ("male", "female", "mixed", or "unknown").
      `;

      const response = await callWithRetry(() => client.models.generateContent({
        model: modelName || 'gemini-3.5-flash',
        contents: {
          parts: [
            { inlineData: { mimeType: mimeType || 'audio/mpeg', data: base64Audio } },
            { text: `Transcribe this audio clip into ${targetLanguage || 'Khmer'} segments with speaker gender and echo/thinking effect detection.` }
          ]
        },
        config: {
          systemInstruction,
          temperature: 0.0,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    startTime: { type: Type.STRING },
                    endTime: { type: Type.STRING },
                    text: { type: Type.STRING },
                    gender: { 
                      type: Type.STRING,
                      enum: ["male", "female", "unknown"]
                    },
                    isEcho: { type: Type.BOOLEAN }
                  },
                  required: ["startTime", "endTime", "text", "gender", "isEcho"]
                }
              },
              overallGender: { 
                type: Type.STRING,
                enum: ["male", "female", "mixed", "unknown"]
              }
            },
            required: ["segments", "overallGender"]
          }
        },
      }));

      const responseText = response.text || '{}';
      const data = JSON.parse(responseText);
      
      const subtitles = (data.segments || []).map((seg: any, index: number) => ({
        id: String(index + 1),
        startTime: seg.startTime,
        endTime: seg.endTime,
        text: seg.text,
        originalText: seg.text,
        speakerGender: seg.gender,
        isEcho: seg.isEcho
      }));

      return res.json({
        subtitles,
        overallGender: data.overallGender || 'unknown'
      });
    } catch (error: any) {
      console.error("Server transcription error:", error);
      const is429 = error?.message?.includes("429") || error?.message?.includes("RESOURCE_EXHAUSTED") || error?.message?.includes("quota");
      return res.status(500).json({ 
        error: is429 
          ? "បានកកស្ទះ ឬអស់កម្រិតកូតា (Quota/Rate Limit Exceeded)៖ ឯកសារធំពេក ឬចំនួនសំណើច្រើនហួសកំណត់។ សូមបំបែកឯកសារជាបំណែកតូចៗ (៦០វិនាទី) រួចព្យាយាមម្តងទៀត។" 
          : `ការបំប្លែងមានបញ្ហា៖ ${error.message || error}` 
      });
    }
  });

  // Vite development server / static assets
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
