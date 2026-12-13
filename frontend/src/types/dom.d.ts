export interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecLike;
    webkitSpeechRecognition?: new () => SpeechRecLike;
  }

  interface Element {
    setHTML?(html: string): void;
  }
}

declare module "@solidjs/web/types/jsx.js" {
  namespace JSX {
    interface DialogHtmlAttributes<T> {
      closedby?: "any" | "closerequest" | "none";
    }
  }
}
