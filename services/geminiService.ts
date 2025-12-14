import { GoogleGenAI, Type } from "@google/genai";
import { ScriptBlock } from "../types";

// We don't initialize it globally to avoid issues if key is missing initially
const getAI = () => new GoogleGenAI({ apiKey: process.env.API_KEY });

export const generateScriptBlocks = async (
  prompt: string,
  style: string
): Promise<ScriptBlock[]> => {
  try {
    const ai = getAI();
    
    const systemInstruction = `You are an assistant for a Ren'Py visual novel writer. 
    Your task is to generate a sequence of game script blocks based on the user's request.
    
    The blocks should be structured to fit into a JSON schema used by the editor.
    
    Available Block Types:
    - 'scene': Sets the background. Field 'image' is required (e.g., 'bg room').
    - 'show': Shows a character. Field 'image' (e.g., 'eileen') is required. Field 'expression' is optional (e.g. 'happy').
    - 'dialogue': Character speaks. Field 'character' (e.g., 'e') is optional (if narrating). Field 'text' is required.
    - 'menu': A choice. Field 'choices' is an array of objects with 'text' and 'jumpLabel'.
    
    Return ONLY a JSON array of blocks.
    Use generic placeholders for images (e.g., 'bg classroom', 'bg park') and characters (e.g., 'girl', 'boy') if not specified.
    `;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Style: ${style}. Task: ${prompt}`,
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              type: { type: Type.STRING, enum: ['scene', 'show', 'dialogue', 'menu'] },
              text: { type: Type.STRING },
              character: { type: Type.STRING },
              image: { type: Type.STRING },
              expression: { type: Type.STRING },
              choices: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    jumpLabel: { type: Type.STRING }
                  }
                }
              }
            },
            required: ['type']
          }
        }
      }
    });

    if (response.text) {
      const blocks = JSON.parse(response.text);
      // Client-side mapping to ensure IDs are added (AI doesn't need to generate UUIDs)
      return blocks.map((b: any) => ({
        ...b,
        id: crypto.randomUUID(), // Add ID on client side
        choices: b.choices?.map((c: any) => ({ ...c, id: crypto.randomUUID() })) || []
      }));
    }
    return [];
  } catch (error) {
    console.error("Gemini Generation Error:", error);
    throw error;
  }
};