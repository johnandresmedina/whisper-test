interface SpeechModel {
  file: string;
  url: string;
  size: number;
  sha256: string;
}

enum Quality {
  Fast = "fast",
  Balanced = "balanced",
  Best = "best",
}

const WHISPER = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/";

const QUALITIES: Record<Quality, SpeechModel & { label: string }> = {
  [Quality.Fast]: {
    label: "Fast",
    file: "ggml-base.bin",
    url: `${WHISPER}ggml-base.bin`,
    size: 147951465,
    sha256: "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe",
  },
  [Quality.Balanced]: {
    label: "Balanced",
    file: "ggml-large-v3-turbo-q5_0.bin",
    url: `${WHISPER}ggml-large-v3-turbo-q5_0.bin`,
    size: 574041195,
    sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
  },
  [Quality.Best]: {
    label: "Best",
    file: "ggml-large-v3-q5_0.bin",
    url: `${WHISPER}ggml-large-v3-q5_0.bin`,
    size: 1081140203,
    sha256: "d75795ecff3f83b5faa89d1900604ad8c780abd5739fae406de19f23ecd98ad1",
  },
};

// Finds the parts of a recording that contain speech, so Whisper doesn't invent words in silence.
const SPEECH_DETECTOR: SpeechModel = {
  file: "ggml-silero-v6.2.0.bin",
  url: "https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v6.2.0.bin",
  size: 885098,
  sha256: "2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987",
};

export { Quality, QUALITIES, SPEECH_DETECTOR };
export type { SpeechModel };
