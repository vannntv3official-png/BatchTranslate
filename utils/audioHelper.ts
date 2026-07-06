
/**
 * Utility to process audio files in the browser using Web Audio API with silence detection
 */

export const getAudioDuration = async (file: File): Promise<number> => {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    audio.src = URL.createObjectURL(file);
    audio.onloadedmetadata = () => {
      resolve(audio.duration);
      URL.revokeObjectURL(audio.src);
    };
    audio.onerror = () => reject("មិនអាចអានប្រវែងសំឡេងបានទេ។");
  });
};

/**
 * Finds the quietest point in a given search window to avoid cutting mid-speech
 */
const findBestSplitPoint = (buffer: AudioBuffer, targetTime: number, searchWindowSeconds: number): number => {
  const sampleRate = buffer.sampleRate;
  const searchStartSample = Math.max(0, Math.floor((targetTime - searchWindowSeconds) * sampleRate));
  const searchEndSample = Math.floor(targetTime * sampleRate);
  const data = buffer.getChannelData(0); // Analyze first channel

  let minVolume = Infinity;
  let bestSplitSample = searchEndSample;

  const frameSize = Math.floor(0.05 * sampleRate); // 50ms analysis frame
  const step = Math.floor(0.01 * sampleRate);   // 10ms step

  for (let i = searchStartSample; i < searchEndSample - frameSize; i += step) {
    let sum = 0;
    for (let j = 0; j < frameSize; j++) {
      sum += Math.abs(data[i + j]);
    }
    const avgVolume = sum / frameSize;
    
    // We look for the absolute minimum volume in the window
    if (avgVolume < minVolume) {
      minVolume = avgVolume;
      bestSplitSample = i + Math.floor(frameSize / 2);
    }
  }

  return bestSplitSample / sampleRate;
};

export interface AudioChunk {
  file: File;
  actualDuration: number;
}

export const splitAudio = async (file: File, targetChunkDuration: number): Promise<AudioChunk[]> => {
  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  const arrayBuffer = await file.arrayBuffer();
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
  
  const totalDuration = audioBuffer.duration;
  const chunks: AudioChunk[] = [];
  let currentStart = 0;

  let partCounter = 1;
  while (currentStart < totalDuration) {
    let currentEnd = Math.min(currentStart + targetChunkDuration, totalDuration);
    
    // If we're not at the very end, try to find a silence point to cut
    if (currentEnd < totalDuration) {
      // Look back up to 3 seconds for a quiet point
      currentEnd = findBestSplitPoint(audioBuffer, currentEnd, 3);
    }

    const duration = currentEnd - currentStart;
    if (duration <= 0) break;

    const chunkBuffer = audioCtx.createBuffer(
      audioBuffer.numberOfChannels,
      Math.floor(duration * audioBuffer.sampleRate),
      audioBuffer.sampleRate
    );

    for (let channel = 0; channel < audioBuffer.numberOfChannels; channel++) {
      const originalData = audioBuffer.getChannelData(channel);
      const chunkData = chunkBuffer.getChannelData(channel);
      const startSample = Math.floor(currentStart * audioBuffer.sampleRate);
      for (let j = 0; j < chunkBuffer.length; j++) {
        chunkData[j] = originalData[startSample + j];
      }
    }

    const wavBlob = bufferToWav(chunkBuffer);
    const chunkFile = new File(
      [wavBlob], 
      `${file.name.replace(/\.[^/.]+$/, "")}_part${partCounter}.wav`, 
      { type: 'audio/wav' }
    );

    chunks.push({
      file: chunkFile,
      actualDuration: duration
    });

    currentStart = currentEnd;
    partCounter++;
  }

  await audioCtx.close();
  return chunks;
};

// Simple WAV encoder
function bufferToWav(abuffer: AudioBuffer) {
  const numOfChan = abuffer.numberOfChannels,
    length = abuffer.length * numOfChan * 2 + 44,
    buffer = new ArrayBuffer(length),
    view = new DataView(buffer),
    channels = [],
    sampleRate = abuffer.sampleRate;
  let offset = 0, i, sample;

  // write WAVE header
  setUint32(0x46464952); // "RIFF"
  setUint32(length - 8); // file length - 8
  setUint32(0x45564157); // "WAVE"

  setUint32(0x20746d66); // "fmt " chunk
  setUint32(16); // length = 16
  setUint16(1); // PCM (uncompressed)
  setUint16(numOfChan);
  setUint32(sampleRate);
  setUint32(sampleRate * 2 * numOfChan); // avg. bytes/sec
  setUint16(numOfChan * 2); // block-align
  setUint16(16); // 16-bit

  setUint32(0x61746164); // "data" - chunk
  setUint32(length - offset - 4); // chunk length

  for (i = 0; i < numOfChan; i++) channels.push(abuffer.getChannelData(i));

  while (offset < length) {
    for (i = 0; i < numOfChan; i++) {
      sample = Math.max(-1, Math.min(1, channels[i][offset / (numOfChan * 2) - 22]));
      sample = (sample < 0 ? sample * 0x8000 : sample * 0x7fff);
      view.setInt16(offset, sample, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: "audio/wav" });

  function setUint16(data: number) {
    view.setUint16(offset, data, true);
    offset += 2;
  }
  function setUint32(data: number) {
    view.setUint32(offset, data, true);
    offset += 4;
  }
}
