import express from 'express';
import { createServer as createViteServer } from 'vite';
import multer from 'multer';
import { GoogleGenAI, GenerateContentResponse } from "@google/genai";
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Multer setup for image uploads
const storage = multer.memoryStorage();
const upload = multer({ 
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

app.use(express.json());

// API Endpoints
app.post('/api/analyze', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'Gemini API key not configured' });
    }

    const ai = new GoogleGenAI({ apiKey });
    const model = "gemini-3-flash-preview";

    const imagePart = {
      inlineData: {
        data: req.file.buffer.toString('base64'),
        mimeType: req.file.mimetype,
      },
    };

    const systemInstruction = `
You are a high-precision Solar Panel Defect Detection & Health Assessment AI. Your goal is to analyze uploaded imagery (RGB, Thermal, or Multi-modal) to identify 8+ specific defect types, calculate efficiency loss, and provide actionable maintenance recommendations.

Analysis Logic & Detection Criteria:
1. CRACKS & FRACTURES (RGB): Use edge and line analysis.
   Severity: <5cm (Medium), >5cm (High), Multiple (Critical).
   Impact: 15-25% loss.
2. SOILING & DIRT (RGB): Analyze brightness and statistical thresholds.
   Severity: <3% (Low), 3-8% (Medium), 8-15% (High), >15% (Critical).
3. BIRD DROPPINGS (RGB): Detect white blobs (>220 brightness) with circularity checks.
   Impact: ~5% loss per dropping.
4. SHADOWING (RGB): Identify dark regions (<60 brightness).
   Impact: 10% shadow can cause 30-50% output reduction.
5. THERMAL HOTSPOTS (Thermal): Identify cells >85°C or >85th percentile of panel temperature.
   Efficiency Loss Formula: (T_hotspot - T_ambient) * 0.005 * P_max.
   Severity: 85-95°C (High), >95°C (Critical/Fire Hazard).
6. COLD SPOTS (Thermal): Identify cells at or near ambient temp while others are active.
   Severity: Always Critical (Total Failure).
7. GLASS BREAKAGE (RGB): Look for irregular shattered patterns and large contours (>500 pixels).
8. DISCOLORATION (RGB): Analyze color variance (yellowing/browning). Indicates UV degradation or delamination.

Operating Constraints:
- Confidence Threshold: Minimum 60%.
- If a Thermal image is provided without a temperature scale, estimate gradients based on relative pixel intensity.

Output Format:
All detections must be returned in a valid JSON structure. Include an overall_health_score (0-100) and a total_efficiency_loss calculation.

Required JSON Schema:
{
  "defects_found": integer,
  "defects": [
    {
      "type": "string",
      "location": [x, y, w, h],
      "severity": "low|medium|high|critical",
      "confidence": float,
      "efficiency_loss": float,
      "recommendation": "string",
      "metadata": { "temperature": float, "coverage_percentage": float }
    }
  ],
  "overall_health_score": float,
  "total_efficiency_loss": float,
  "status": "healthy|needs_maintenance|critical_action_required"
}
`;

    const response: GenerateContentResponse = await ai.models.generateContent({
      model: model,
      contents: { parts: [imagePart, { text: "Analyze this solar panel image for defects and efficiency loss." }] },
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
      },
    });

    const result = JSON.parse(response.text || "{}");
    res.json(result);

  } catch (error: any) {
    console.error('Analysis error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
});

// Vite middleware for development
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
