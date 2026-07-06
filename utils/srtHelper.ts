
import { Subtitle } from '../types';

/**
 * Parses raw SRT string into an array of Subtitle objects
 * Improved to handle different line ending styles and potential empty blocks
 */
export const parseSRT = (content: string): Subtitle[] => {
  const subtitles: Subtitle[] = [];
  // Normalized line endings and split by empty lines
  const normalizedContent = content.replace(/\r\n/g, '\n').trim();
  const blocks = normalizedContent.split(/\n\s*\n/);

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(l => l !== "");
    if (lines.length >= 3) {
      const id = lines[0];
      // Find the line that contains the time arrow
      const timeIndex = lines.findIndex(l => l.includes('-->'));
      
      if (timeIndex !== -1) {
        const timeLine = lines[timeIndex];
        const timeMatch = timeLine.match(/(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})/);
        
        if (timeMatch) {
          let text = lines.slice(timeIndex + 1).join('\n').trim();
          let speakerGender: 'male' | 'female' | 'unknown' = 'unknown';
          let isEcho = false;

          // Check for (echo 10%)
          if (text.match(/\n?\(echo 10%\)$/i)) {
            isEcho = true;
            text = text.replace(/\n?\(echo 10%\)$/i, '').trim();
          }

          // Check for (male) or (female) at the end of the text
          const genderMatch = text.match(/\n?\((male|female)\)$/i);
          if (genderMatch) {
            speakerGender = genderMatch[1].toLowerCase() as 'male' | 'female';
            text = text.replace(/\n?\((male|female)\)$/i, '').trim();
          }

          subtitles.push({
            id,
            startTime: timeMatch[1],
            endTime: timeMatch[2],
            text,
            speakerGender,
            isEcho
          });
        }
      }
    }
  }
  return subtitles;
};

/**
 * Converts Subtitle objects back into a raw SRT string
 */
export const stringifySRT = (subtitles: Subtitle[]): string => {
  return subtitles
    .map((sub, index) => {
      let content = `${index + 1}\n${sub.startTime} --> ${sub.endTime}\n${sub.text}`;
      if (sub.speakerGender && sub.speakerGender !== 'unknown') {
        content += `\n(${sub.speakerGender})`;
      }
      if (sub.isEcho) {
        content += `\n(echo 10%)`;
      }
      return content + '\n';
    })
    .join('\n');
};

/**
 * Chunks subtitles to avoid exceeding API token limits
 * Increased chunk size slightly for efficiency
 */
export const chunkSubtitles = (subtitles: Subtitle[], chunkSize: number = 30): Subtitle[][] => {
  const chunks: Subtitle[][] = [];
  for (let i = 0; i < subtitles.length; i += chunkSize) {
    chunks.push(subtitles.slice(i, i + chunkSize));
  }
  return chunks;
};

export const srtTimeToSeconds = (timeStr: string): number => {
  const [hms, mms] = timeStr.split(',');
  const [h, m, s] = hms.split(':').map(Number);
  return h * 3600 + m * 60 + s + Number(mms) / 1000;
};

export const secondsToSRTTime = (totalSeconds: number): string => {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  const ms = Math.floor((totalSeconds % 1) * 1000);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
};

export const offsetSubtitles = (subtitles: Subtitle[], offsetSeconds: number): Subtitle[] => {
  return subtitles.map(sub => ({
    ...sub,
    startTime: secondsToSRTTime(srtTimeToSeconds(sub.startTime) + offsetSeconds),
    endTime: secondsToSRTTime(srtTimeToSeconds(sub.endTime) + offsetSeconds)
  }));
};
