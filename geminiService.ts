
import { GoogleGenAI, Type } from "@google/genai";
import { UserProfile, WeeklyPlan, TrafficRule, RoadSign, QuizQuestion } from "./types";

export class FitLogicService {
  constructor() {}

  private getAI() {
    return new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  async getWeeklyPlan(profile: UserProfile): Promise<WeeklyPlan> {
    const ai = this.getAI();
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: `Generate a high-performance 7-day fitness and nutrition protocol.
      Target Environment: ${profile.location} (Essential: use ${profile.location === 'Home' ? 'bodyweight and home items' : 'full gym equipment'}).
      Objective: ${profile.goal}
      Cultural/Religious Restrictions: ${profile.religion} (Strictly avoid forbidden foods).
      Dietary Style: ${profile.dietType}.
      OUTPUT JSON STRUCTURE: { "days": [{ "day": "Monday", "workout": { "title": "Title", "isRestDay": false, "exercises": [{"name": "Name", "sets": "3", "reps": "12", "instructions": "Steps..."}] }, "meals": [{"name": "Name", "calories": 500, "macros": {"p": 30, "c": 50, "f": 15}}] }] }`,
      config: {
        responseMimeType: "application/json",
      }
    });
    return JSON.parse(response.text || '{"days":[]}');
  }

  async getTrafficContent(): Promise<{ rules: TrafficRule[], signs: RoadSign[] }> {
    const ai = this.getAI();
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: "Generate a list of 5 essential traffic rules and 6 road signs (2 of each type: Warning, Mandatory, Informatory). For symbols, use simple ASCII or emoji representations.",
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            rules: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  content: { type: Type.STRING },
                  imagePrompt: { type: Type.STRING }
                }
              }
            },
            signs: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  type: { type: Type.STRING },
                  name: { type: Type.STRING },
                  meaning: { type: Type.STRING },
                  symbol: { type: Type.STRING }
                }
              }
            }
          }
        }
      }
    });
    return JSON.parse(response.text || '{"rules":[], "signs":[]}');
  }

  async getQuiz(): Promise<QuizQuestion[]> {
    const ai = this.getAI();
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: "Generate 10 multiple choice questions about road safety and traffic rules. Include the correct answer index.",
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctAnswer: { type: Type.NUMBER }
            }
          }
        }
      }
    });
    return JSON.parse(response.text || '[]');
  }

  async chatWithCoach(message: string, context: string) {
    const ai = this.getAI();
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Assistant Coach Role. Context: ${context}. User Query: ${message}`,
    });
    return response.text;
  }

  async generateVideo(prompt: string): Promise<{ url: string, blob: Blob }> {
    const ai = this.getAI();
    let operation = await ai.models.generateVideos({
      model: 'veo-3.1-fast-generate-preview',
      prompt: prompt,
      config: {
        numberOfVideos: 1,
        resolution: '720p',
        aspectRatio: '9:16'
      }
    });

    while (!operation.done) {
      await new Promise(resolve => setTimeout(resolve, 10000));
      operation = await ai.operations.getVideosOperation({ operation: operation });
    }

    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
    const response = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
    const blob = await response.blob();
    return { 
      url: URL.createObjectURL(blob),
      blob: blob
    };
  }

  async scanFood(base64Image: string) {
    const ai = this.getAI();
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          { inlineData: { mimeType: 'image/jpeg', data: base64Image } },
          { text: "Estimate calories and macros for this meal." }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            calories: { type: Type.NUMBER },
            macros: {
              type: Type.OBJECT,
              properties: {
                p: { type: Type.NUMBER },
                c: { type: Type.NUMBER },
                f: { type: Type.NUMBER }
              }
            }
          }
        }
      }
    });
    return JSON.parse(response.text || '{}');
  }
}
