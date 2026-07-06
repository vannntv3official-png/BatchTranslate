import { Subtitle, UsageData } from "../types";

const getUsage = (): UsageData => {
  const today = new Date().toISOString().split('T')[0];
  const stored = localStorage.getItem('gemini_usage');
  if (stored) {
    try {
      const data: UsageData = JSON.parse(stored);
      if (data.date === today) return data;
    } catch (e) {
      // ignore JSON issues
    }
  }
  return { date: today, flashRequests: 0, proRequests: 0 };
};

const getHeaders = (): Record<string, string> => {
  const headers: Record<string, string> = {
    "Content-Type": "application/json"
  };
  const customApiKey = localStorage.getItem('user_gemini_api_key');
  if (customApiKey && customApiKey.trim() !== '') {
    headers['x-api-key'] = customApiKey.trim();
  }
  return headers;
};

const incrementUsage = (modelId: string) => {
  const usage = getUsage();
  if (modelId.includes('pro')) {
    usage.proRequests += 1;
  } else {
    usage.flashRequests += 1;
  }
  localStorage.setItem('gemini_usage', JSON.stringify(usage));
  window.dispatchEvent(new CustomEvent('usage-updated'));
};

export const translateChunk = async (
  subtitles: Subtitle[], 
  modelName: string, 
  targetLanguage: string,
  options?: { tone?: string; glossary?: string }
): Promise<Subtitle[]> => {
  incrementUsage(modelName);

  try {
    const res = await fetch("/api/translate", {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({
        subtitles,
        modelName,
        targetLanguage,
        options
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Error ${res.status}: មិនអាចបកប្រែបានទេ`);
    }

    const data = await res.json();
    return data.subtitles || [];
  } catch (error: any) {
    console.error("Client translation error:", error);
    throw error;
  }
};

export interface TranscriptionResult {
  subtitles: Subtitle[];
  overallGender: 'male' | 'female' | 'mixed' | 'unknown';
}

export const transcribeAudioToSRT = async (
  base64Audio: string, 
  mimeType: string, 
  modelName: string, 
  targetLanguage: string
): Promise<TranscriptionResult> => {
  incrementUsage(modelName);

  try {
    const res = await fetch("/api/transcribe", {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({
        base64Audio,
        mimeType,
        modelName,
        targetLanguage
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Error ${res.status}: មិនអាចបំប្លែងសម្លេងបានទេ`);
    }

    return await res.json();
  } catch (error: any) {
    console.error("Client transcription error:", error);
    throw error;
  }
};

export const getCurrentUsage = (): UsageData => getUsage();
