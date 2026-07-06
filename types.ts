
export interface Subtitle {
  id: string;
  startTime: string;
  endTime: string;
  text: string;
  originalText?: string;
  speakerGender?: 'male' | 'female' | 'unknown';
  isEcho?: boolean;
}

export interface UsageData {
  date: string;
  flashRequests: number;
  proRequests: number;
}

export const API_LIMITS = {
  FLASH: 1500, // Approximate free tier requests per day
  PRO: 50      // Approximate free tier requests per day
};

export interface TranslationStatusState {
  isTranslating: boolean;
  progress: number;
  total: number;
  currentChunk: number;
  totalChunks: number;
  error: string | null;
}

export enum TranslationStatus {
  IDLE = 'IDLE',
  LOADING = 'LOADING',
  TRANSLATING = 'TRANSLATING',
  GENERATING_AUDIO = 'GENERATING_AUDIO',
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR'
}

export const AVAILABLE_MODELS = [
  { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash (លឿនបំផុត)', description: 'ស័ក្តិសមសម្រាប់ឯកសារវែង និងចង់បានល្បឿន', limitType: 'FLASH' },
  { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro (គុណភាពខ្ពស់)', description: 'បកប្រែបានល្អិតល្អន់ និងយល់ពីបរិបទបានច្បាស់', limitType: 'PRO' }
];

export const SUPPORTED_LANGUAGES = [
  { id: 'Khmer', name: 'ភាសាខ្មែរ', flag: '🇰🇭' },
  { id: 'English', name: 'English', flag: '🇺🇸' },
  { id: 'Thai', name: 'ภาษาไทย', flag: '🇹🇭' },
  { id: 'Chinese', name: '中文 (Chinese)', flag: '🇨🇳' },
  { id: 'Vietnamese', name: 'Tiếng Việt', flag: '🇻🇳' },
  { id: 'Korean', name: '한국어 (Korean)', flag: '🇰🇷' },
  { id: 'Japanese', name: '日本語 (Japanese)', flag: '🇯🇵' },
  { id: 'French', name: 'Français', flag: '🇫🇷' },
  { id: 'Spanish', name: 'Español', flag: '🇪🇸' },
  { id: 'German', name: 'Deutsch', flag: '🇩🇪' }
];
