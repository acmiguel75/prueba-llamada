import { GoogleGenAI, Type, Modality } from "@google/genai";
import { LoanData, LoanSystem, ExtractedDataResponse } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// Shared AudioContext
let audioContext: AudioContext | null = null;
// Track current source to allow stopping it
let currentAudioSource: AudioBufferSourceNode | null = null;

export const initializeAudioContext = () => {
  if (!audioContext) {
    audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
  }
  // Check if suspended and try to resume
  if (audioContext.state === 'suspended') {
    audioContext.resume().catch(err => console.error("Failed to resume audio context:", err));
  }
  return audioContext;
};

export const stopCurrentAudio = () => {
  if (currentAudioSource) {
    try {
      currentAudioSource.stop();
    } catch (e) {
      // Ignore errors if already stopped
    }
    currentAudioSource = null;
  }
  window.speechSynthesis.cancel();
};

const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const base64 = result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

export const playTextToSpeech = async (text: string, onPlayStart?: () => void): Promise<void> => {
  // Do not stop current audio immediately if we are waiting for generation (gap prevention),
  // but we must stop it before playing new one. 
  // For simplicity and safety, we stop previous streams now.
  stopCurrentAudio();

  return new Promise<void>(async (resolve) => {
    try {
      const ctx = initializeAudioContext();
      
      // Optimized prompt for speed and accent
      const textWithStyle = `Eres Miguel de Ahora Capital. Voz masculina grave. Acento: ESPAÑOL DE ESPAÑA (Castellano). Di: ${text}`;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: textWithStyle }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              // 'Fenrir' is typically a deeper male voice
              prebuiltVoiceConfig: { voiceName: 'Fenrir' }, 
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        throw new Error("No audio data returned");
      }

      const audioBuffer = await decodeAudioData(
        decode(base64Audio),
        ctx,
        24000,
        1
      );

      // Ensure context is running
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      
      currentAudioSource = source; 

      source.onended = () => {
        if (currentAudioSource === source) {
            currentAudioSource = null;
        }
        resolve();
      };
      
      // CRITICAL: Call the callback EXACTLY before starting the audio to prevent gaps/overlap
      if (onPlayStart) {
        onPlayStart();
      }
      
      source.start();

    } catch (error) {
      console.error("Error generating speech, falling back to system TTS:", error);
      
      // Fallback
      window.speechSynthesis.cancel();
      
      // Execute callback even on error to stop ringtones
      if (onPlayStart) onPlayStart();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'es-ES'; 
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve(); 
      window.speechSynthesis.speak(utterance);
    }
  });
};

export const analyzeAudio = async (audioBlob: Blob): Promise<Partial<LoanData>> => {
  const base64Audio = await blobToBase64(audioBlob);

  // Simplified prompt for speed
  const prompt = `Extrae JSON: monthlyIncome, homeValue, loanAmount, location, otherLoans, existingMortgage. Si falta, pon 0.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: audioBlob.type || 'audio/webm',
              data: base64Audio
            }
          },
          { text: prompt }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
            type: Type.OBJECT,
            properties: {
                monthlyIncome: { type: Type.NUMBER },
                homeValue: { type: Type.NUMBER },
                loanAmount: { type: Type.NUMBER },
                location: { type: Type.STRING },
                otherLoans: { type: Type.NUMBER },
                existingMortgage: { type: Type.NUMBER }
            },
            required: ["monthlyIncome", "homeValue", "loanAmount", "location", "otherLoans", "existingMortgage"]
        }
      }
    });

    const jsonText = response.text || "{}";
    const data = JSON.parse(jsonText);

    return {
      monthlyIncome: data.monthlyIncome || 0,
      homeValue: data.homeValue || 0,
      loanAmount: data.loanAmount || 0,
      location: data.location || "No especificada",
      otherLoans: data.otherLoans || 0,
      existingMortgage: data.existingMortgage || 0
    };

  } catch (error) {
    console.error("Error analyzing audio with Gemini:", error);
    throw new Error("No pude entender los datos. Por favor repite los ingresos, valor de vivienda, localidad y cargas previas.");
  }
};