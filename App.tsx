
import React, { useState, useRef, useEffect } from 'react';
import { Subtitle, TranslationStatus, AVAILABLE_MODELS, SUPPORTED_LANGUAGES, UsageData, API_LIMITS } from './types';
import { parseSRT, chunkSubtitles, stringifySRT, offsetSubtitles, secondsToSRTTime, srtTimeToSeconds } from './utils/srtHelper';
import { translateChunk, transcribeAudioToSRT, getCurrentUsage } from './services/geminiService';
import { getAudioDuration, splitAudio } from './utils/audioHelper';
import { 
  Upload, 
  FileText, 
  Music, 
  Scissors, 
  Check, 
  Download, 
  Trash2, 
  RefreshCw, 
  CreditCard, 
  Lightbulb, 
  X, 
  Sparkles, 
  Languages, 
  ChevronDown, 
  ChevronUp, 
  Play, 
  AlertCircle,
  Clock,
  Mic,
  Smile,
  Sliders,
  Settings,
  CornerDownRight,
  Info,
  BookOpen,
  Key
} from 'lucide-react';

interface FileItem {
  id: string;
  file: File;
  status: TranslationStatus;
  progress: number;
  resultSubs: Subtitle[];
  resultAudioUrl: string | null;
  error: string | null;
  type: 'srt' | 'audio';
  duration?: number;
  isSplitting?: boolean;
  startTimeOffsetSeconds: number;
  selected: boolean;
  detectedGender?: 'male' | 'female' | 'mixed' | 'unknown';
}

const UsageCard = ({ title, current, limit, color }: { title: string, current: number, limit: number, color: string }) => {
  const percent = Math.min(Math.round((current / limit) * 100), 100);
  const isNearLimit = percent >= 80;
  
  return (
    <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm hover:shadow-md transition duration-200">
      <div className="flex justify-between items-center mb-3">
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full ${isNearLimit ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
          <span className="text-xs font-bold text-gray-500 khmer-font uppercase tracking-wider">{title}</span>
        </div>
        <span className="text-xs font-bold text-gray-700 bg-gray-50 px-2.5 py-1 rounded-lg">
          {current} <span className="text-gray-300">/</span> {limit}
        </span>
      </div>
      <div className="space-y-1.5">
        <div className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden">
          <div className={`h-full rounded-full transition-all duration-1000 ${color}`} style={{ width: `${percent}%` }}></div>
        </div>
        <div className="flex justify-between text-[10px] text-gray-400 font-medium">
          <span>រង្វាស់ប្រើប្រាស់ (Usage)</span>
          <span>{percent}%</span>
        </div>
      </div>
    </div>
  );
};

export default function App() {
  const [fileQueue, setFileQueue] = useState<FileItem[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>(AVAILABLE_MODELS[0].id);
  const [targetLang, setTargetLang] = useState<string>(SUPPORTED_LANGUAGES[0].id);
  const [customGlossary, setCustomGlossary] = useState<string>('');
  const [selectedTone, setSelectedTone] = useState<string>('natural');
  const [usage, setUsage] = useState<UsageData>(getCurrentUsage());
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const [previewItem, setPreviewItem] = useState<FileItem | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showTips, setShowTips] = useState(true);
  
  // Custom API Key states
  const [customApiKey, setCustomApiKey] = useState<string>(() => {
    return localStorage.getItem('user_gemini_api_key') || '';
  });
  const [showApiKeySettings, setShowApiKeySettings] = useState(false);

  const handleApiKeyChange = (key: string) => {
    setCustomApiKey(key);
    if (key.trim()) {
      localStorage.setItem('user_gemini_api_key', key.trim());
    } else {
      localStorage.removeItem('user_gemini_api_key');
    }
  };
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isProcessingQueue) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (isProcessingQueue) return;

    const droppedFiles = Array.from(e.dataTransfer.files || []) as File[];
    const newItems: FileItem[] = [];

    for (const file of droppedFiles) {
      const isSrt = file.name.toLowerCase().endsWith('.srt');
      const isAudio = /\.(mp3|wav|m4a|ogg|mpeg)$/i.test(file.name);
      
      if (!isSrt && !isAudio) continue;

      let duration = 0;
      if (isAudio) {
        try {
          duration = await getAudioDuration(file);
        } catch (e) {
          console.error(e);
        }
      }

      newItems.push({
        id: Math.random().toString(36).substr(2, 9),
        file,
        type: isSrt ? 'srt' : 'audio',
        status: TranslationStatus.IDLE,
        progress: 0,
        resultSubs: [],
        resultAudioUrl: null,
        error: null,
        duration,
        startTimeOffsetSeconds: 0,
        selected: true
      });
    }

    setFileQueue(prev => [...prev, ...newItems]);
  };

  useEffect(() => {
    const updateUsage = () => setUsage(getCurrentUsage());
    window.addEventListener('usage-updated', updateUsage);
    return () => window.removeEventListener('usage-updated', updateUsage);
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const pickedFiles = Array.from(e.target.files || []) as File[];
    const newItems: FileItem[] = [];

    for (const file of pickedFiles) {
      const isSrt = file.name.toLowerCase().endsWith('.srt');
      const isAudio = /\.(mp3|wav|m4a|ogg|mpeg)$/i.test(file.name);
      
      if (!isSrt && !isAudio) continue;

      let duration = 0;
      if (isAudio) {
        try {
          duration = await getAudioDuration(file);
        } catch (e) {
          console.error(e);
        }
      }

      newItems.push({
        id: Math.random().toString(36).substr(2, 9),
        file,
        type: isSrt ? 'srt' : 'audio',
        status: TranslationStatus.IDLE,
        progress: 0,
        resultSubs: [],
        resultAudioUrl: null,
        error: null,
        duration,
        startTimeOffsetSeconds: 0,
        selected: true
      });
    }

    setFileQueue(prev => [...prev, ...newItems]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSplitAudio = async (item: FileItem) => {
    updateFileStatus(item.id, { isSplitting: true });
    try {
      const targetChunkSize = 60; 
      const chunks = await splitAudio(item.file, targetChunkSize); 
      
      let cumulativeStartTime = 0;
      const newItems: FileItem[] = chunks.map((chunk) => {
        const itemStartTime = cumulativeStartTime;
        cumulativeStartTime += chunk.actualDuration;

        return {
          id: Math.random().toString(36).substr(2, 9),
          file: chunk.file,
          type: 'audio',
          status: TranslationStatus.IDLE,
          progress: 0,
          resultSubs: [],
          resultAudioUrl: null,
          error: null,
          duration: chunk.actualDuration,
          startTimeOffsetSeconds: itemStartTime,
          selected: true
        };
      });
      
      setFileQueue(prev => {
        const index = prev.findIndex(f => f.id === item.id);
        const next = [...prev];
        next.splice(index, 1, ...newItems);
        return next;
      });
    } catch (err: any) {
      updateFileStatus(item.id, { isSplitting: false, error: "មិនអាចបំបែកឯកសារបាន៖ " + err.message });
    }
  };

  const removeFile = (id: string) => {
    setFileQueue(prev => prev.filter(f => f.id !== id));
  };

  const toggleSelection = (id: string) => {
    setFileQueue(prev => prev.map(f => f.id === id ? { ...f, selected: !f.selected } : f));
  };

  const toggleSelectAll = () => {
    const allSelected = fileQueue.every(f => f.selected);
    setFileQueue(prev => prev.map(f => ({ ...f, selected: !allSelected })));
  };

  const updateFileStatus = (id: string, updates: Partial<FileItem>) => {
    setFileQueue(prev => prev.map(f => f.id === id ? { ...f, ...updates } : f));
  };

  const processFile = async (item: FileItem) => {
    updateFileStatus(item.id, { status: TranslationStatus.TRANSLATING, progress: 5, error: null });

    try {
      if (item.type === 'audio') {
        const reader = new FileReader();
        const base64Promise = new Promise<string>((resolve) => {
          reader.onload = () => resolve((reader.result as string).split(',')[1]);
          reader.readAsDataURL(item.file);
        });
        const base64 = await base64Promise;
        
        let simProgress = 5;
        const interval = setInterval(() => {
          simProgress += Math.random() * 8;
          if (simProgress >= 90) {
            clearInterval(interval);
            simProgress = 90;
          }
          updateFileStatus(item.id, { progress: Math.round(simProgress) });
        }, 1200);

        const transcriptionResult = await transcribeAudioToSRT(
          base64, 
          item.file.type || 'audio/mpeg', 
          selectedModel, 
          targetLang
        );
        clearInterval(interval);
        
        const syncedSubs = offsetSubtitles(transcriptionResult.subtitles, item.startTimeOffsetSeconds);
        updateFileStatus(item.id, { 
          status: TranslationStatus.COMPLETED, 
          progress: 100, 
          resultSubs: syncedSubs,
          detectedGender: transcriptionResult.overallGender
        });
      } else {
        // SRT File translation logic
        const content = await item.file.text();
        const subs = parseSRT(content);
        
        if (subs.length === 0) {
          throw new Error("មិនអាចអាន file SRT បានទេ។ សូមពិនិត្យមើល format របស់វាឡើងវិញ។");
        }

        const chunks = chunkSubtitles(subs, 20);
        const results: Subtitle[] = [];

        for (let i = 0; i < chunks.length; i++) {
          const translated = await translateChunk(chunks[i], selectedModel, targetLang, {
            tone: selectedTone,
            glossary: customGlossary
          });
          results.push(...translated);
          const percent = Math.round(((i + 1) / chunks.length) * 100);
          updateFileStatus(item.id, { progress: percent });
          // Rate limiting protection
          if (i < chunks.length - 1) await new Promise(r => setTimeout(r, 800));
        }
        updateFileStatus(item.id, { status: TranslationStatus.COMPLETED, progress: 100, resultSubs: results });
      }
    } catch (err: any) {
      updateFileStatus(item.id, { status: TranslationStatus.ERROR, error: err.message || "មានបញ្ហាដំណើរការ" });
    }
  };

  const processQueue = async () => {
    setIsProcessingQueue(true);
    const pending = fileQueue.filter(f => f.selected && (f.status === TranslationStatus.IDLE || f.status === TranslationStatus.ERROR));
    
    for (const item of pending) {
      await processFile(item);
    }
    setIsProcessingQueue(false);
  };

  const handleManualRetry = async (item: FileItem) => {
    updateFileStatus(item.id, { status: TranslationStatus.IDLE, progress: 0, error: null });
    setTimeout(() => {
      processFile(item);
    }, 200);
  };

  const downloadSRT = (item: FileItem) => {
    const content = stringifySRT(item.resultSubs);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `translated_${item.file.name.replace(/\.[^/.]+$/, "")}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatTime = (seconds?: number) => {
    if (seconds === undefined) return "--:--";
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const handleEditSubtitle = (itemId: string, subIndex: number, newText: string) => {
    setFileQueue(prev => prev.map(item => {
      if (item.id === itemId) {
        const updatedSubs = [...item.resultSubs];
        updatedSubs[subIndex] = { ...updatedSubs[subIndex], text: newText };
        return { ...item, resultSubs: updatedSubs };
      }
      return item;
    }));
    setPreviewItem(prev => {
      if (prev && prev.id === itemId) {
        const updatedSubs = [...prev.resultSubs];
        updatedSubs[subIndex] = { ...updatedSubs[subIndex], text: newText };
        return { ...prev, resultSubs: updatedSubs };
      }
      return prev;
    });
  };

  const handleEditTime = (itemId: string, subIndex: number, field: 'startTime' | 'endTime', newTime: string) => {
    setFileQueue(prev => prev.map(item => {
      if (item.id === itemId) {
        const updatedSubs = [...item.resultSubs];
        updatedSubs[subIndex] = { ...updatedSubs[subIndex], [field]: newTime };
        return { ...item, resultSubs: updatedSubs };
      }
      return item;
    }));
    setPreviewItem(prev => {
      if (prev && prev.id === itemId) {
        const updatedSubs = [...prev.resultSubs];
        updatedSubs[subIndex] = { ...updatedSubs[subIndex], [field]: newTime };
        return { ...prev, resultSubs: updatedSubs };
      }
      return prev;
    });
  };

  const selectedCount = fileQueue.filter(f => f.selected && (f.status === TranslationStatus.IDLE || f.status === TranslationStatus.ERROR)).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 antialiased selection:bg-blue-100 pb-16">
      {/* Premium Header Nav */}
      <div className="bg-white border-b border-slate-100 sticky top-0 z-40 shadow-sm backdrop-blur-md bg-white/90">
        <div className="max-w-5xl mx-auto px-4 py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-to-tr from-blue-600 to-indigo-600 p-2.5 rounded-2xl text-white shadow-md shadow-blue-100">
              <Languages className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight khmer-font flex items-center gap-2">
                BatchTranslate <span className="text-xs bg-blue-50 text-blue-700 font-bold px-2 py-0.5 rounded-full border border-blue-100 uppercase">Pro</span>
              </h1>
              <p className="text-xs text-slate-500 khmer-font">កម្មវិធីបកប្រែ Subtitle & MP3 ឆ្លាតវៃដោយប្រើ Gemini AI</p>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-600 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              ប្រព័ន្ធ AI រួចរាល់
            </span>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Page Hero Banner */}
        <div className="text-center mb-8 max-w-2xl mx-auto">
          <h2 className="text-3xl font-extrabold text-slate-900 mb-2 khmer-font tracking-tight leading-tight sm:text-4xl">
            បំប្លែង និងបកប្រែរហ័សទាន់ចិត្ត
          </h2>
          <p className="text-sm sm:text-base text-slate-500 khmer-font leading-relaxed">
            បកប្រែឯកសារ SRT ឬបញ្ចូលឯកសារសម្លេង MP3 ដើម្បីបំប្លែងទៅជាអត្ថបទ និងបកប្រែជាភាសាខ្មែរ ឬភាសាផ្សេងទៀតយ៉ាងរហ័ស
          </p>
        </div>

        {/* Usage Dashboard */}
        <div className="mb-8">
          <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-5 pb-4 border-b border-slate-50">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600">
                  <CreditCard className="w-4 h-4" />
                </div>
                <h3 className="text-xs font-bold text-slate-500 khmer-font uppercase tracking-wider">
                  ស្ថិតិប្រើប្រាស់ប្រចាំថ្ងៃ (Daily Limit API)
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button 
                  onClick={() => setShowApiKeySettings(!showApiKeySettings)}
                  className={`text-xs font-bold flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition cursor-pointer select-none border
                    ${customApiKey.trim() 
                      ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200/50' 
                      : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-100/50'}`}
                >
                  <Key className="w-3.5 h-3.5" /> 
                  <span>{customApiKey.trim() ? '🔑 API Key ផ្ទាល់ខ្លួន (សកម្ម)' : 'កំណត់ API Key ផ្ទាល់ខ្លួន'}</span>
                </button>
                <a 
                  href="https://aistudio.google.com/app/billing" 
                  target="_blank" 
                  rel="noreferrer"
                  className="text-xs text-slate-500 font-bold flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100 transition px-3.5 py-2 rounded-xl w-max border border-slate-200/60"
                >
                  <Settings className="w-3.5 h-3.5" /> Billing Settings
                </a>
              </div>
            </div>

            {showApiKeySettings && (
              <div className="mb-5 p-4 sm:p-5 bg-slate-50 border border-slate-100 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-slate-800 font-extrabold text-xs sm:text-sm khmer-font">
                    <Key className="w-4 h-4 text-indigo-600" />
                    <span>កំណត់សោរ API Key ផ្ទាល់ខ្លួនរបស់អ្នក</span>
                  </div>
                  {customApiKey.trim() && (
                    <button 
                      onClick={() => handleApiKeyChange('')}
                      className="text-[11px] font-bold text-red-500 hover:text-red-600 hover:underline bg-transparent border-none cursor-pointer"
                    >
                      លុបចោល (Clear)
                    </button>
                  )}
                </div>
                <p className="text-[11px] sm:text-xs text-slate-500 khmer-font leading-relaxed">
                  ប្រសិនបើអ្នកចង់ប្រើប្រាស់គណនី Gemini ផ្ទាល់ខ្លួន ដើម្បីជៀសវាងការកំណត់កម្រិតប្រើប្រាស់ (Limit) សូមបញ្ចូល API Key របស់អ្នកខាងក្រោម។ វាត្រូវបានរក្សាទុកតែនៅក្នុងកម្មវិធីរុករករបស់អ្នក (Local Storage) ប៉ុណ្ណោះ។
                </p>
                <div className="relative">
                  <input 
                    type="password"
                    value={customApiKey}
                    onChange={(e) => handleApiKeyChange(e.target.value)}
                    placeholder="AIzaSy..."
                    className="w-full bg-white border border-slate-200 text-slate-800 text-xs sm:text-sm rounded-xl p-3 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition pr-10"
                  />
                  <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none text-slate-400">
                    <Key className="w-4 h-4" />
                  </div>
                </div>
                {customApiKey.trim() ? (
                  <p className="text-[11px] text-emerald-600 font-bold khmer-font flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    បានដំឡើង API Key ផ្ទាល់ខ្លួនរួចរាល់។ រាល់សំណើទាំងអស់នឹងប្រើប្រាស់កូតាគណនីរបស់អ្នក។
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-400 khmer-font">
                    មិនទាន់បានបញ្ចូល API Key ផ្ទាល់ខ្លួនទេ (បច្ចុប្បន្នប្រើប្រាស់ប្រព័ន្ធរួម)។ អ្នកអាចបង្កើតសោរដោយឥតគិតថ្លៃនៅ{' '}
                    <a href="https://aistudio.google.com/" target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline font-bold">Google AI Studio</a>។
                  </p>
                )}
              </div>
            )}
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <UsageCard title="Gemini 2.5 Flash Usage" current={usage.flashRequests} limit={API_LIMITS.FLASH} color="bg-gradient-to-r from-blue-500 to-cyan-500" />
              <UsageCard title="Gemini 2.5 Pro Usage" current={usage.proRequests} limit={API_LIMITS.PRO} color="bg-gradient-to-r from-indigo-500 to-purple-500" />
            </div>
          </div>
        </div>

        {/* Drag & Drop Main Area */}
        <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden mb-8">
          <div className="p-6 sm:p-8">
            <div 
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => !isProcessingQueue && fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 sm:p-12 text-center cursor-pointer transition-all duration-300 relative overflow-hidden group
                ${isDragging 
                  ? 'border-indigo-500 bg-indigo-50/40 scale-[1.01]' 
                  : !isProcessingQueue 
                    ? 'border-slate-200 hover:border-blue-400 bg-slate-50/30 hover:bg-blue-50/10' 
                    : 'border-slate-100 bg-slate-50 opacity-50 pointer-events-none'}`}
            >
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileChange} 
                className="hidden" 
                accept=".srt,audio/*" 
                multiple 
              />
              
              <div className="flex flex-col items-center relative z-10">
                <div className={`p-4 rounded-full mb-4 transition-all duration-300 shadow-inner
                  ${isDragging 
                    ? 'bg-indigo-100 text-indigo-600 scale-110' 
                    : 'bg-blue-50 text-blue-500 group-hover:scale-110 group-hover:bg-blue-100/50'}`}
                >
                  <Upload className="w-8 h-8" />
                </div>
                
                <h4 className="text-lg sm:text-xl font-bold mb-1.5 khmer-font text-slate-800">
                  {isDragging ? 'ទម្លាក់ឯកសារនៅទីនេះដើម្បីបញ្ចូល' : 'ជ្រើសរើសឯកសារ SRT ឬ AUDIO'}
                </h4>
                
                <p className="text-xs sm:text-sm text-slate-500 khmer-font max-w-md leading-relaxed">
                  គាំទ្ររាល់ឯកសារ Subtitle (.srt) និងឯកសារសំឡេង MP3, WAV, M4A, OGG ។ <br />
                  <span className="text-slate-400">អ្នកអាចអូសទម្លាក់ (Drag & Drop) ឬចុចដើម្បីជ្រើសរើសឯកសារច្រើន</span>
                </p>
              </div>

              {/* Decorative accent backgrounds */}
              <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 rounded-full blur-2xl -mr-16 -mt-16 pointer-events-none"></div>
              <div className="absolute bottom-0 left-0 w-32 h-32 bg-blue-500/5 rounded-full blur-2xl -ml-16 -mb-16 pointer-events-none"></div>
            </div>

            {/* Collapsible Info/Tips Panel */}
            <div className="mt-6">
              <div className="bg-gradient-to-r from-blue-50/50 to-indigo-50/50 border border-blue-100/60 rounded-2xl overflow-hidden transition-all duration-300">
                <button 
                  onClick={() => setShowTips(!showTips)}
                  className="w-full flex items-center justify-between p-4 text-left outline-none focus:bg-slate-100/30"
                >
                  <div className="flex items-center gap-2.5 text-blue-900 font-bold khmer-font text-sm sm:text-base">
                    <Lightbulb className="w-5 h-5 text-amber-500 flex-shrink-0 animate-bounce" />
                    <span>បច្ចេកវិទ្យាបកប្រែថ្មី និងការណែនាំ (Optimized Translate Engine)</span>
                  </div>
                  {showTips ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </button>
                
                {showTips && (
                  <div className="px-4 pb-4 space-y-3 text-xs sm:text-sm text-slate-600 border-t border-blue-100/20 pt-3">
                    <p className="khmer-font leading-relaxed">
                      ឥឡូវនេះការបកប្រែ <b>File SRT</b> ត្រូវបានកែសម្រួលឱ្យកាន់តែមានសុវត្ថិភាពខ្ពស់។ ប្រសិនបើមានបញ្ហា <b>JSON Parsing</b> ពី AI កម្មវិធីនឹងព្យាយាមកែតម្រូវ និងសម្អាតអត្ថបទដោយស្វ័យប្រវត្តិកុំឱ្យមានបញ្ហាគាំង ឬបាត់ពេលវេលា។
                    </p>
                    <div className="pt-1">
                      <div className="bg-white/80 p-3.5 rounded-xl border border-slate-100 shadow-sm">
                        <div className="flex items-center gap-1.5 text-slate-800 font-bold text-xs khmer-font mb-1">
                          <Check className="w-3.5 h-3.5 text-emerald-500" /> ដំណោះស្រាយពេលមាន Error៖
                        </div>
                        <p className="text-[11px] text-slate-500 khmer-font leading-relaxed">
                          ប្រសិនបើបកប្រែបរាជ័យ សូមចុចប៊ូតុង <b>"ព្យាយាមម្ដងទៀត"</b>។ ប្រព័ន្ធនឹងប្រើ AI ឱ្យកែទម្រង់ format ស្វ័យប្រវត្តិ។
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Translation Settings Block */}
            {fileQueue.length > 0 && (
              <div className="mt-8 pt-6 border-t border-slate-100 space-y-5">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4.5 h-4.5 text-slate-500" />
                  <h3 className="text-xs font-bold text-slate-500 khmer-font uppercase tracking-wider">
                    ការកំណត់ការបកប្រែ (Translation Settings)
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Lang Choice */}
                  <div className="p-4 bg-slate-50 hover:bg-slate-50/80 transition rounded-2xl border border-slate-100/80 flex flex-col justify-between gap-1.5">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase khmer-font tracking-widest">
                      ភាសាគោលដៅ
                    </label>
                    <div className="relative">
                      <select 
                        value={targetLang} 
                        onChange={(e) => setTargetLang(e.target.value)} 
                        className="w-full bg-white border border-slate-200 text-slate-800 text-xs sm:text-sm rounded-xl p-3 khmer-font outline-none cursor-pointer hover:border-slate-300 transition focus:ring-1 focus:ring-blue-500"
                      >
                        {SUPPORTED_LANGUAGES.map(l => (
                          <option key={l.id} value={l.id}>{l.flag} {l.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Model Choice */}
                  <div className="p-4 bg-slate-50 hover:bg-slate-50/80 transition rounded-2xl border border-slate-100/80 flex flex-col justify-between gap-1.5">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase khmer-font tracking-widest">
                      ម៉ូឌែល AI ជំនួយការ
                    </label>
                    <select 
                      value={selectedModel} 
                      onChange={(e) => setSelectedModel(e.target.value)} 
                      className="w-full bg-white border border-slate-200 text-slate-800 text-xs sm:text-sm rounded-xl p-3 khmer-font outline-none cursor-pointer hover:border-slate-300 transition focus:ring-1 focus:ring-blue-500"
                    >
                      {AVAILABLE_MODELS.map(m => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Tone Choice */}
                  <div className="p-4 bg-slate-50 hover:bg-slate-50/80 transition rounded-2xl border border-slate-100/80 flex flex-col justify-between gap-1.5">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase khmer-font tracking-widest">
                      កម្រិតវោហារស័ព្ទ / ទឹកដមសំឡេង (Tone)
                    </label>
                    <select 
                      value={selectedTone} 
                      onChange={(e) => setSelectedTone(e.target.value)} 
                      className="w-full bg-white border border-slate-200 text-slate-800 text-xs sm:text-sm rounded-xl p-3 khmer-font outline-none cursor-pointer hover:border-slate-300 transition focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="natural">🗣️ បែបធម្មជាតិ / និយាយទូទៅ</option>
                      <option value="formal">🎓 បែបផ្លូវការ / គួរសមខ្ពស់</option>
                      <option value="casual">☕ បែបស្និទ្ធស្នាល / ធម្មតា</option>
                      <option value="energetic">🔥 បែបមានថាមពល / គោះកញ្ជ្រោល</option>
                      <option value="artistic">🎭 បែបសិល្បៈ / កំណាព្យពិរោះ</option>
                    </select>
                  </div>
                </div>

                {/* Custom Glossary Mapping */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-2 khmer-font tracking-widest flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1">
                    <span className="flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" /> វចនានុក្រមបកប្រែផ្ទាល់ខ្លួន (Custom Glossary Mapping)</span>
                    <span className="text-[9px] text-slate-400 lowercase italic">ទម្រង់៖ original {"->"} translation</span>
                  </label>
                  <textarea
                    value={customGlossary}
                    onChange={(e) => setCustomGlossary(e.target.value)}
                    placeholder="ឧទាហរណ៍៖&#10;AI -> បញ្ញាសិប្បនិម្មិត&#10;hello -> សួស្តី"
                    className="w-full bg-white border border-slate-200 text-slate-700 text-xs rounded-xl p-3 h-20 khmer-font outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400 transition"
                  />
                </div>
              </div>
            )}

            {/* Batch Action Button */}
            {fileQueue.some(f => f.status === TranslationStatus.IDLE || f.status === TranslationStatus.ERROR) && (
              <div className="mt-8 flex flex-col items-center justify-center pt-4 border-t border-slate-50">
                <button 
                  onClick={processQueue}
                  disabled={isProcessingQueue || selectedCount === 0}
                  className="w-full sm:w-auto bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-extrabold py-3.5 px-10 rounded-2xl transition shadow-lg shadow-blue-200 disabled:opacity-50 disabled:shadow-none khmer-font flex items-center justify-center gap-2 text-sm sm:text-base cursor-pointer"
                >
                  {isProcessingQueue ? (
                    <>
                      <RefreshCw className="w-5 h-5 animate-spin" />
                      <span>កំពុងដំណើរការបកប្រែ...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5" />
                      <span>បំប្លែង/បកប្រែឯកសារដែលជ្រើសរើស ({selectedCount})</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* File Queue / Batch Items */}
        {fileQueue.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 px-2">
              <div className="flex items-center gap-2">
                <div className="w-1.5 h-6 bg-blue-600 rounded-full" />
                <h3 className="text-sm font-bold text-slate-500 khmer-font uppercase tracking-wider">
                  បញ្ជីឯកសារក្នុងកម្រង ({fileQueue.length})
                </h3>
              </div>
              <button 
                onClick={toggleSelectAll} 
                className="text-xs font-bold text-blue-600 bg-blue-50 px-3.5 py-1.5 rounded-xl hover:bg-blue-100 transition khmer-font border border-blue-100 w-max"
              >
                {fileQueue.every(f => f.selected) ? 'បោះបង់ការជ្រើសរើសទាំងអស់' : 'ជ្រើសរើសទាំងអស់'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {fileQueue.map((item) => (
                <div 
                  key={item.id} 
                  className={`bg-white rounded-3xl border transition-all duration-300 overflow-hidden shadow-sm flex flex-col
                    ${item.selected ? 'border-blue-200/80 bg-blue-50/5' : 'border-slate-100 bg-white opacity-75'} 
                    ${item.status === TranslationStatus.COMPLETED ? 'border-emerald-200 bg-emerald-50/5' : ''} 
                    ${item.status === TranslationStatus.ERROR ? 'border-red-200 bg-red-50/5' : ''}`}
                >
                  <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    {/* Item header: Checkbox, Icon, Meta details */}
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="pt-1 flex-shrink-0">
                        <input 
                          type="checkbox" 
                          checked={item.selected} 
                          onChange={() => toggleSelection(item.id)}
                          disabled={item.status === TranslationStatus.TRANSLATING && item.progress < 90}
                          className="w-5 h-5 rounded-lg border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                        />
                      </div>

                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`p-3 rounded-2xl flex-shrink-0 ${item.type === 'audio' ? 'bg-purple-50 text-purple-600' : 'bg-blue-50 text-blue-600'}`}>
                          {item.type === 'audio' ? <Music className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
                        </div>
                        
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`text-sm font-bold truncate khmer-font max-w-[180px] sm:max-w-[320px] block ${item.status === TranslationStatus.ERROR ? 'text-red-700' : 'text-slate-800'}`}>
                              {item.file.name}
                            </span>
                            {item.duration !== undefined && item.duration > 0 && (
                              <span className="text-[10px] font-bold bg-slate-100 text-slate-500 px-2 py-0.5 rounded-lg flex items-center gap-1">
                                <Clock className="w-3 h-3" /> {formatTime(item.duration)}
                              </span>
                            )}
                            {item.detectedGender && item.detectedGender !== 'unknown' && (
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg flex items-center gap-1
                                ${item.detectedGender === 'male' ? 'bg-blue-50 text-blue-700 border border-blue-100' : 
                                  item.detectedGender === 'female' ? 'bg-pink-50 text-pink-700 border border-pink-100' : 
                                  'bg-purple-50 text-purple-700 border border-purple-100'}`}>
                                {item.detectedGender === 'male' ? '♂️ ប្រុស (Male)' : item.detectedGender === 'female' ? '♀️ ស្រី (Female)' : '👥 ចម្រុះ (Mixed)'}
                              </span>
                            )}
                          </div>
                          
                          <div className="flex items-center gap-2 mt-1">
                            <span className={`inline-flex items-center gap-1 text-[10px] khmer-font font-bold uppercase px-2 py-0.5 rounded-md
                              ${item.status === TranslationStatus.IDLE ? 'bg-slate-100 text-slate-500' : ''}
                              ${item.status === TranslationStatus.TRANSLATING ? 'bg-blue-100 text-blue-700 animate-pulse' : ''}
                              ${item.status === TranslationStatus.COMPLETED ? 'bg-emerald-100 text-emerald-700' : ''}
                              ${item.status === TranslationStatus.ERROR ? 'bg-red-100 text-red-700' : ''}`}>
                              {item.isSplitting && 'កំពុងបំបែកឯកសារ...'}
                              {!item.isSplitting && item.status === TranslationStatus.IDLE && 'រង់ចាំការបកប្រែ'}
                              {item.status === TranslationStatus.TRANSLATING && `កំពុងដំណើរការ ${item.progress}%`}
                              {item.status === TranslationStatus.COMPLETED && 'បកប្រែជោគជ័យ'}
                              {item.status === TranslationStatus.ERROR && 'បរាជ័យ'}
                            </span>
                            {item.status === TranslationStatus.ERROR && (
                              <span className="text-[10px] text-red-500 truncate max-w-[200px] sm:max-w-xs">{item.error}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Actions Panel */}
                    <div className="flex flex-wrap items-center gap-2 sm:self-center">
                      {(item.status === TranslationStatus.ERROR || (item.status === TranslationStatus.TRANSLATING && item.progress >= 90)) && (
                        <button 
                          onClick={() => handleManualRetry(item)} 
                          className="px-3 py-2 bg-amber-50 text-amber-700 border border-amber-200 rounded-xl hover:bg-amber-100 transition text-[11px] font-bold flex items-center gap-1 w-full sm:w-auto justify-center cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> ព្យាយាមម្ដងទៀត
                        </button>
                      )}

                      {item.status === TranslationStatus.COMPLETED && (
                        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                          <button 
                            onClick={() => setPreviewItem(item)} 
                            className="flex-1 sm:flex-initial px-3.5 py-2 bg-blue-50 text-blue-700 border border-blue-100 rounded-xl hover:bg-blue-100 transition text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            👁️ មើល & កែសម្រួល
                          </button>
                          
                          <button 
                            onClick={() => downloadSRT(item)} 
                            className="flex-1 sm:flex-initial px-3.5 py-2 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-xl hover:bg-emerald-100 transition text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" /> SRT
                          </button>
                        </div>
                      )}
                      
                      {item.status !== TranslationStatus.TRANSLATING && (
                        <button 
                          onClick={() => removeFile(item.id)} 
                          className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition cursor-pointer self-end md:self-auto ml-auto sm:ml-0"
                          title="លុបចេញ"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      )}
                    </div>
                  </div>
                  
                  {/* Progress Line */}
                  {(item.status === TranslationStatus.TRANSLATING || item.isSplitting) && (
                    <div className="w-full bg-slate-100 h-1.5 overflow-hidden">
                      <div 
                        className={`h-full transition-all duration-500 
                          ${item.isSplitting ? 'bg-amber-400 animate-pulse w-full' : 'bg-gradient-to-r from-blue-500 to-indigo-600'}`} 
                        style={!item.isSplitting ? { width: `${item.progress}%` } : {}}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <footer className="mt-20 text-center text-slate-400 text-xs sm:text-sm px-4 pb-12 khmer-font border-t border-slate-100 pt-8 max-w-5xl mx-auto">
        <p className="font-medium text-slate-500">© ២០២៦ SRT Batch Translator - រៀបចំដោយ ឡេង សៀកម៉េង</p>
        <p className="text-[10px] text-slate-300 mt-1">ថាមពលដោយប្រព័ន្ធ AI Studio & Gemini 2.5 models</p>
      </footer>

      {/* Editor & Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 animate-fade-in">
          <div className="bg-white rounded-3xl w-full max-w-5xl h-[95vh] sm:h-[85vh] overflow-hidden flex flex-col shadow-2xl border border-slate-100">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-extrabold text-slate-800 khmer-font text-base sm:text-lg">
                    កែសម្រួល & ពិនិត្យអត្ថបទបកប្រែ
                  </h3>
                  <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                    {previewItem.type}
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-400 khmer-font mt-0.5 truncate">
                  {previewItem.file.name} - កែប្រែពេលវេលា ឬអត្ថបទបកប្រែតាមផ្នែកនីមួយៗ
                </p>
              </div>
              <button 
                onClick={() => {
                  setPreviewItem(null);
                }} 
                className="p-2 hover:bg-slate-200/60 rounded-full transition text-slate-400 hover:text-slate-600 ml-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content Column Grid */}
            <div className="flex-grow overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50/50">
              {/* Header Titles (Desktop only) */}
              <div className="hidden lg:grid grid-cols-12 gap-4 mb-1 text-[10px] font-bold text-slate-400 uppercase tracking-widest px-4">
                <div className="col-span-1 text-center">ល.រ</div>
                <div className="col-span-5">អត្ថបទដើម (Original Text)</div>
                <div className="col-span-6">អត្ថបទបកប្រែ និងការកំណត់ (Translated & Time Editor)</div>
              </div>

              {previewItem.resultSubs.map((sub, idx) => {
                return (
                  <div 
                    key={sub.id || idx} 
                    className="bg-white p-4 rounded-2xl border border-slate-100 hover:border-slate-200 transition duration-150 flex flex-col lg:grid lg:grid-cols-12 gap-3 sm:gap-4 items-start"
                  >
                    {/* Index & Gender Badge */}
                    <div className="flex lg:flex-col lg:items-center gap-2 lg:col-span-1 w-full lg:w-auto pb-2 lg:pb-0 border-b lg:border-none border-slate-50 justify-between items-center lg:pt-2">
                      <span className="text-xs font-bold text-slate-400 font-mono">
                        #{(idx + 1).toString().padStart(2, '0')}
                      </span>
                      {sub.speakerGender && (
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1
                          ${sub.speakerGender === 'male' ? 'bg-blue-50 text-blue-600 border border-blue-100' : 
                            sub.speakerGender === 'female' ? 'bg-pink-50 text-pink-600 border border-pink-100' : 
                            'bg-slate-50 text-slate-500 border border-slate-100'}`}>
                          {sub.speakerGender === 'male' ? '♂️ ប្រុស' : sub.speakerGender === 'female' ? '♀️ ស្រី' : '❓ មិនស្គាល់'}
                        </span>
                      )}
                    </div>

                    {/* Original subtitle text box */}
                    <div className="lg:col-span-5 bg-slate-50/80 p-3 rounded-xl border border-slate-100/60 self-stretch flex flex-col justify-between w-full min-h-[50px]">
                      <p className="text-xs sm:text-sm text-slate-600 khmer-font leading-relaxed whitespace-pre-wrap">
                        {sub.originalText || sub.text || <span className="italic text-slate-300">គ្មានអត្ថបទដើម</span>}
                      </p>
                      {sub.isEcho && (
                        <div className="mt-2">
                          <span className="text-[9px] font-bold text-indigo-600 bg-indigo-50/80 px-2 py-0.5 rounded border border-indigo-100 flex items-center gap-1 w-max">
                            💭 គិតក្នុងចិត្ត (Echo Mode)
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Translated text and Timing Settings */}
                    <div className="lg:col-span-6 space-y-3 w-full">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b sm:border-none pb-2 sm:pb-0 border-slate-50">
                        {/* Time editors */}
                        <div className="flex items-center gap-1">
                          <input 
                            type="text" 
                            value={sub.startTime}
                            onChange={(e) => handleEditTime(previewItem.id, idx, 'startTime', e.target.value)}
                            className="text-xs font-mono text-blue-600 bg-blue-50/50 px-2.5 py-1.5 rounded-xl border border-blue-100 outline-none w-28 text-center focus:border-blue-300 focus:bg-white focus:ring-1 focus:ring-blue-100 transition"
                            placeholder="00:00:00,000"
                          />
                          <span className="text-slate-300 text-xs font-mono">→</span>
                          <input 
                            type="text" 
                            value={sub.endTime}
                            onChange={(e) => handleEditTime(previewItem.id, idx, 'endTime', e.target.value)}
                            className="text-xs font-mono text-blue-600 bg-blue-50/50 px-2.5 py-1.5 rounded-xl border border-blue-100 outline-none w-28 text-center focus:border-blue-300 focus:bg-white focus:ring-1 focus:ring-blue-100 transition"
                            placeholder="00:00:00,000"
                          />
                        </div>
                      </div>

                      <textarea
                        value={sub.text}
                        onChange={(e) => handleEditSubtitle(previewItem.id, idx, e.target.value)}
                        className="w-full text-xs sm:text-sm text-slate-800 khmer-font border border-slate-200 rounded-xl p-3 outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 bg-white transition resize-y min-h-[50px]"
                        rows={2}
                        placeholder="បញ្ចូលអត្ថបទបកប្រែ..."
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Modal Actions Footer */}
            <div className="p-4 sm:p-6 border-t border-slate-100 bg-white flex flex-col sm:flex-row justify-between sm:items-center gap-3">
              <p className="text-[11px] text-slate-400 khmer-font text-center sm:text-left">
                ការកែប្រែទាំងអស់ត្រូវបានរក្សាទុកដោយស្វ័យប្រវត្តិទៅក្នុងបញ្ជីបកប្រែ
              </p>
              <button 
                onClick={() => {
                  setPreviewItem(null);
                }} 
                className="w-full sm:w-auto bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 px-8 rounded-xl transition khmer-font text-xs sm:text-sm shadow-md cursor-pointer text-center"
              >
                រួចរាល់
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
