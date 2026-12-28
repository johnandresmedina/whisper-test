interface Segment {
  start: number; // ms
  end: number; // ms
  text: string;
}

interface Transcript {
  language: string | null;
  segments: Segment[];
}

interface AudioSummary {
  duration: number; // ms
  peaks: number[]; // 0 to 1
}

// What the page receives while a transcription runs, one JSON object per line.
type TranscriptionEvent =
  | { type: 'progress'; stage: 'download' | 'listen'; percent: number }
  | ({ type: 'audio' } & AudioSummary)
  | ({ type: 'result' } & Transcript)
  | { type: 'error'; message: string };

export type { Segment, Transcript, AudioSummary, TranscriptionEvent };
