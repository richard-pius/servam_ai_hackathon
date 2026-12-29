"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  formatINR,
  getLanguageBcp47,
  LANGUAGE_OPTIONS,
  Language,
  Persona,
} from "@/lib/types";

type CallState = "listening" | "thinking" | "speaking" | "paused" | "ended";

interface TranscriptMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface LiveCallApiResponse {
  userTranscript: string;
  assistantText: string;
  audioBase64: string | null;
  audioMimeType: string | null;
  error?: string;
}

interface LiveBouncerCallModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  onLanguageChange: (language: Language) => void;
  itemName: string;
  price: string;
  isMockMode: boolean;
}

const MAX_USER_TURNS = 20;
const SOFT_CHECK_TURN = 12;
const MAX_TURN_SECONDS = 45;
const SILENCE_DURATION_MS = 1300;
const MIN_RECORD_DURATION_MS = 600;
const MIN_SUSTAINED_SPEECH_MS = 250;
const SPEECH_RMS_THRESHOLD = 0.025;
const POST_PLAYBACK_BUFFER_MS = 350;
const GREETING_TEXT =
  "Tell me what you're about to buy and how much it costs—let's figure out if it's worth it.";

function formatCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = String(Math.floor(safe / 60)).padStart(2, "0");
  const secs = String(safe % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export function LiveBouncerCallModal({
  open,
  onClose,
  language,
  onLanguageChange,
  itemName,
  price,
  isMockMode,
}: LiveBouncerCallModalProps) {
  const [persona, setPersona] = useState<Persona>("friend");
  const [callState, setCallState] = useState<CallState>("paused");
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [turnCount, setTurnCount] = useState(0);
  const [callSeconds, setCallSeconds] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [micBlocked, setMicBlocked] = useState(false);
  const [showTextInput, setShowTextInput] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [needsContinueConfirm, setNeedsContinueConfirm] = useState(false);

  const openRef = useRef(open);
  const callStateRef = useRef<CallState>("paused");
  const turnCountRef = useRef(0);
  const messagesRef = useRef<TranscriptMessage[]>([]);
  const languageRef = useRef<Language>(language);
  const personaRef = useRef<Persona>("friend");
  const itemNameRef = useRef(itemName);
  const priceRef = useRef(price);
  const softCheckShownRef = useRef(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const greetingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playbackFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const postPlaybackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const stopActionRef = useRef<"send" | "discard">("discard");
  const speechHeardRef = useRef(false);
  const speechAccumMsRef = useRef(0);
  const lastFrameTimeRef = useRef<number | null>(null);
  const silenceStartRef = useRef<number | null>(null);
  const recordStartRef = useRef(0);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    turnCountRef.current = turnCount;
  }, [turnCount]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    personaRef.current = persona;
  }, [persona]);

  useEffect(() => {
    itemNameRef.current = itemName;
  }, [itemName]);

  useEffect(() => {
    priceRef.current = price;
  }, [price]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, callState]);

  // Live call duration timer (00:00, 00:12, 01:04...)
  useEffect(() => {
    if (!open || callState === "ended") return;
    const id = setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [open, callState]);

  const clearPostPlaybackTimer = useCallback(() => {
    if (postPlaybackTimerRef.current) {
      clearTimeout(postPlaybackTimerRef.current);
      postPlaybackTimerRef.current = null;
    }
  }, []);

  const stopRecordingResources = useCallback((action: "send" | "discard") => {
    stopActionRef.current = action;

    if (action === "discard") {
      speechHeardRef.current = false;
      speechAccumMsRef.current = 0;
      lastFrameTimeRef.current = null;
      silenceStartRef.current = null;
    }

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }

    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // Recorder already stopping or closed.
      }
    } else if (action === "discard") {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined);
        audioCtxRef.current = null;
      }
      recorderRef.current = null;
      chunksRef.current = [];
    }

    setAudioLevel(0);
    setElapsedSeconds(0);
  }, []);

  const stopPlayback = useCallback(() => {
    clearPostPlaybackTimer();
    if (greetingTimerRef.current) {
      clearTimeout(greetingTimerRef.current);
      greetingTimerRef.current = null;
    }
    if (playbackFallbackTimerRef.current) {
      clearTimeout(playbackFallbackTimerRef.current);
      playbackFallbackTimerRef.current = null;
    }
    if (audioElRef.current) {
      try {
        audioElRef.current.onended = null;
        audioElRef.current.onerror = null;
        audioElRef.current.pause();
        audioElRef.current.currentTime = 0;
        audioElRef.current.src = "";
      } catch {
        // Ignore playback stop errors.
      }
      audioElRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis errors.
      }
    }
  }, [clearPostPlaybackTimer]);

  const stopEverything = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    stopPlayback();
    stopRecordingResources("discard");
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
  }, [stopPlayback, stopRecordingResources]);

  const startListeningRef = useRef<() => Promise<void>>(async () => undefined);

  const scheduleStartListeningAfterPlayback = useCallback(() => {
    clearPostPlaybackTimer();
    // 350ms post-playback buffer prevents speaker tail/echo from leaking into the mic.
    postPlaybackTimerRef.current = setTimeout(() => {
      postPlaybackTimerRef.current = null;
      if (!openRef.current) return;
      if (callStateRef.current !== "speaking") return;
      void startListeningRef.current();
    }, POST_PLAYBACK_BUFFER_MS);
  }, [clearPostPlaybackTimer]);

  const speakWithBrowserFallback = useCallback(
    (text: string, lang: Language, onFinished: () => void) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        playbackFallbackTimerRef.current = setTimeout(onFinished, 2200);
        return;
      }

      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        if (playbackFallbackTimerRef.current) {
          clearTimeout(playbackFallbackTimerRef.current);
          playbackFallbackTimerRef.current = null;
        }
        onFinished();
      };

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = getLanguageBcp47(lang);
        utterance.rate = 1.03;
        utterance.onend = done;
        utterance.onerror = done;
        window.speechSynthesis.speak(utterance);
        playbackFallbackTimerRef.current = setTimeout(
          done,
          Math.max(3000, Math.min(11000, text.length * 75))
        );
      } catch {
        playbackFallbackTimerRef.current = setTimeout(done, 2200);
      }
    },
    []
  );

  const handleAfterAiSpoke = useCallback(
    (updatedTurnCount: number) => {
      if (!openRef.current) return;
      if (callStateRef.current !== "speaking") return;

      if (updatedTurnCount >= MAX_USER_TURNS) {
        setCallState("ended");
        callStateRef.current = "ended";
        setNotice("Call wrap-up complete — 20 turns reached to keep your credits safe.");
        return;
      }

      if (updatedTurnCount >= SOFT_CHECK_TURN && !softCheckShownRef.current) {
        softCheckShownRef.current = true;
        setNeedsContinueConfirm(true);
        setCallState("paused");
        callStateRef.current = "paused";
        setNotice("Still there? Tap to continue chatting (or End Call anytime).");
        return;
      }

      scheduleStartListeningAfterPlayback();
    },
    [scheduleStartListeningAfterPlayback]
  );

  const sendTurn = useCallback(
    async (payload: { audio?: Blob; text?: string }) => {
      if (!openRef.current) return;
      if (turnCountRef.current >= MAX_USER_TURNS) {
        setCallState("ended");
        callStateRef.current = "ended";
        return;
      }

      setError(null);
      setNotice(null);
      setNeedsContinueConfirm(false);
      stopPlayback();
      setCallState("thinking");
      callStateRef.current = "thinking";

      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const formData = new FormData();
        if (payload.audio) {
          formData.append("audio", payload.audio, "turn.webm");
        }
        if (payload.text) {
          formData.append("text", payload.text);
        }

        const historyPayload = messagesRef.current.slice(-16).map((msg) => ({
          role: msg.role,
          content: msg.content,
        }));
        formData.append("history", JSON.stringify(historyPayload));
        formData.append("language", languageRef.current);
        formData.append("persona", personaRef.current);

        const trimmedItem = itemNameRef.current.trim();
        const numericPrice = Number(priceRef.current);
        if (trimmedItem || (Number.isFinite(numericPrice) && numericPrice > 0)) {
          formData.append(
            "itemContext",
            JSON.stringify({
              itemName: trimmedItem,
              price:
                Number.isFinite(numericPrice) && numericPrice > 0
                  ? Math.round(numericPrice)
                  : 0,
            })
          );
        }

        const response = await fetch("/api/live-call", {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });

        const data = (await response.json()) as LiveCallApiResponse;
        if (!response.ok) {
          throw new Error(data.error || "Couldn't complete this live turn.");
        }

        if (!openRef.current) return;

        const nowId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const nextMessages: TranscriptMessage[] = [
          ...messagesRef.current,
          { id: `u-${nowId}`, role: "user", content: data.userTranscript },
          { id: `a-${nowId}`, role: "assistant", content: data.assistantText },
        ];
        messagesRef.current = nextMessages;
        setMessages(nextMessages);

        const nextTurnCount = turnCountRef.current + 1;
        turnCountRef.current = nextTurnCount;
        setTurnCount(nextTurnCount);

        setCallState("speaking");
        callStateRef.current = "speaking";

        if (data.audioBase64) {
          const mime = data.audioMimeType || "audio/mpeg";
          const audioEl = new Audio(`data:${mime};base64,${data.audioBase64}`);
          audioElRef.current = audioEl;

          audioEl.onended = () => {
            if (audioElRef.current === audioEl) audioElRef.current = null;
            handleAfterAiSpoke(nextTurnCount);
          };
          audioEl.onerror = () => {
            if (audioElRef.current === audioEl) audioElRef.current = null;
            speakWithBrowserFallback(data.assistantText, languageRef.current, () =>
              handleAfterAiSpoke(nextTurnCount)
            );
          };

          try {
            await audioEl.play();
          } catch {
            if (audioElRef.current === audioEl) audioElRef.current = null;
            speakWithBrowserFallback(data.assistantText, languageRef.current, () =>
              handleAfterAiSpoke(nextTurnCount)
            );
          }
        } else {
          speakWithBrowserFallback(data.assistantText, languageRef.current, () =>
            handleAfterAiSpoke(nextTurnCount)
          );
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (!openRef.current) return;
        setError(
          err instanceof Error ? err.message : "Live turn failed. Please try again."
        );
        setCallState("paused");
        callStateRef.current = "paused";
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [handleAfterAiSpoke, speakWithBrowserFallback, stopPlayback]
  );

  const startListening = useCallback(async () => {
    if (!openRef.current) return;
    if (turnCountRef.current >= MAX_USER_TURNS) {
      setCallState("ended");
      callStateRef.current = "ended";
      return;
    }

    stopPlayback();
    stopRecordingResources("discard");
    setError(null);
    setNotice(null);
    setNeedsContinueConfirm(false);

    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicBlocked(true);
      setShowTextInput(true);
      setCallState("paused");
      callStateRef.current = "paused";
      setError("Microphone isn't supported in this browser. Type your message below.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!openRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      chunksRef.current = [];
      speechHeardRef.current = false;
      speechAccumMsRef.current = 0;
      lastFrameTimeRef.current = performance.now();
      silenceStartRef.current = null;
      stopActionRef.current = "send";
      recordStartRef.current = performance.now();
      setMicBlocked(false);

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const action = stopActionRef.current;
        const hadSpeech = speechHeardRef.current;
        const durationMs = performance.now() - recordStartRef.current;
        const rawType = recorder.mimeType || "audio/webm";
        const cleanType = rawType.split(";")[0].trim().toLowerCase() || "audio/webm";
        const recordedBlob = new Blob(chunksRef.current, { type: cleanType });

        chunksRef.current = [];
        speechHeardRef.current = false;
        speechAccumMsRef.current = 0;
        lastFrameTimeRef.current = null;
        silenceStartRef.current = null;

        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
        }
        if (audioCtxRef.current) {
          void audioCtxRef.current.close().catch(() => undefined);
          audioCtxRef.current = null;
        }
        recorderRef.current = null;

        if (!openRef.current || action !== "send") return;
        // Discard ambient clicks/silence shorter than 600ms or without sustained speech.
        if (!hadSpeech || durationMs < MIN_RECORD_DURATION_MS || recordedBlob.size < 800) {
          setCallState("paused");
          callStateRef.current = "paused";
          setNotice("Didn't catch clear speech — tap Speak Now whenever you're ready.");
          return;
        }

        void sendTurn({ audio: recordedBlob });
      };

      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;

      if (AudioContextCtor) {
        try {
          const ctx = new AudioContextCtor();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.fftSize);

          const monitorSilence = () => {
            if (!openRef.current || !recorderRef.current) return;
            if (recorderRef.current.state !== "recording") return;

            analyser.getByteTimeDomainData(dataArray);
            let sumSq = 0;
            for (let i = 0; i < dataArray.length; i += 1) {
              const normalized = (dataArray[i] - 128) / 128;
              sumSq += normalized * normalized;
            }
            const rms = Math.sqrt(sumSq / dataArray.length);
            setAudioLevel(Math.min(1, rms * 9));

            const now = performance.now();
            const dt =
              lastFrameTimeRef.current !== null
                ? Math.min(120, Math.max(0, now - lastFrameTimeRef.current))
                : 16;
            lastFrameTimeRef.current = now;

            if (rms >= SPEECH_RMS_THRESHOLD) {
              speechAccumMsRef.current += dt;
              if (speechAccumMsRef.current >= MIN_SUSTAINED_SPEECH_MS) {
                speechHeardRef.current = true;
              }
              silenceStartRef.current = null;
            } else if (
              speechHeardRef.current &&
              now - recordStartRef.current >= MIN_RECORD_DURATION_MS
            ) {
              if (silenceStartRef.current === null) {
                silenceStartRef.current = now;
              } else if (now - silenceStartRef.current >= SILENCE_DURATION_MS) {
                stopRecordingResources("send");
                return;
              }
            }

            rafRef.current = requestAnimationFrame(monitorSilence);
          };

          rafRef.current = requestAnimationFrame(monitorSilence);
        } catch {
          // If AnalyserNode fails, user can still use manual Send Turn or 45s cap.
        }
      }

      recorder.start();
      setCallState("listening");
      callStateRef.current = "listening";
      setElapsedSeconds(0);

      let elapsed = 0;
      tickTimerRef.current = setInterval(() => {
        elapsed += 1;
        setElapsedSeconds(Math.min(MAX_TURN_SECONDS, elapsed));
      }, 1000);

      maxTimerRef.current = setTimeout(() => {
        stopRecordingResources("send");
      }, MAX_TURN_SECONDS * 1000);
    } catch {
      stopRecordingResources("discard");
      setMicBlocked(true);
      setShowTextInput(true);
      setCallState("paused");
      callStateRef.current = "paused";
      setError("Microphone access is blocked. Allow mic permission or type below.");
    }
  }, [sendTurn, stopPlayback, stopRecordingResources]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Initialize greeting and auto-start listening after greeting + 350ms buffer.
  useEffect(() => {
    if (!open) {
      stopEverything();
      return;
    }

    const greetingMsg: TranscriptMessage = {
      id: "greeting-0",
      role: "assistant",
      content: GREETING_TEXT,
    };
    setMessages([greetingMsg]);
    messagesRef.current = [greetingMsg];
    setTurnCount(0);
    turnCountRef.current = 0;
    softCheckShownRef.current = false;
    setNeedsContinueConfirm(false);
    setCallSeconds(0);
    setError(null);
    setNotice(null);
    setMicBlocked(false);
    setShowTextInput(false);
    setTextDraft("");
    setCallState("speaking");
    callStateRef.current = "speaking";

    let started = false;
    const beginListeningAfterBuffer = () => {
      if (started || !openRef.current) return;
      if (callStateRef.current !== "speaking") return;
      started = true;
      if (greetingTimerRef.current) {
        clearTimeout(greetingTimerRef.current);
        greetingTimerRef.current = null;
      }
      scheduleStartListeningAfterPlayback();
    };

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(GREETING_TEXT);
        utterance.lang = "en-IN";
        utterance.rate = 1.03;
        utterance.onend = beginListeningAfterBuffer;
        utterance.onerror = beginListeningAfterBuffer;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Fallback timer below starts listening.
      }
    }

    greetingTimerRef.current = setTimeout(beginListeningAfterBuffer, 5200);

    return () => {
      stopEverything();
    };
  }, [open, scheduleStartListeningAfterPlayback, stopEverything]);

  // Close cleanly on Escape.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        stopEverything();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, stopEverything]);

  if (!open) return null;

  const handleEndCall = () => {
    stopEverything();
    setCallState("paused");
    callStateRef.current = "paused";
    onClose();
  };

  const handleInterruptOrSpeak = () => {
    if (turnCountRef.current >= MAX_USER_TURNS) return;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    stopPlayback();
    void startListening();
  };

  const handleManualSendTurn = () => {
    if (callState !== "listening") return;
    speechHeardRef.current = true;
    stopRecordingResources("send");
  };

  const handlePauseToggle = () => {
    if (callState === "listening") {
      stopRecordingResources("discard");
      setCallState("paused");
      callStateRef.current = "paused";
      setNotice("Call paused. Tap Speak Now to jump back in.");
    } else if (callState === "speaking") {
      stopPlayback();
      setCallState("paused");
      callStateRef.current = "paused";
    } else if (callState === "paused") {
      void startListening();
    }
  };

  const handleSendTextFallback = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = textDraft.trim();
    if (!cleaned) return;
    if (turnCountRef.current >= MAX_USER_TURNS) return;
    stopRecordingResources("discard");
    stopPlayback();
    setTextDraft("");
    void sendTurn({ text: cleaned });
  };

  const parsedPrice = Number(price);
  const hasCartContext =
    itemName.trim().length > 0 || (Number.isFinite(parsedPrice) && parsedPrice > 0);
  const remainingTurnSeconds = Math.max(0, MAX_TURN_SECONDS - elapsedSeconds);
  const inFinalFiveSeconds = callState === "listening" && remainingTurnSeconds <= 5;

  const statusMeta: Record<
    CallState,
    { label: string; badgeClass: string; orbRingClass: string }
  > = {
    listening: {
      label: "Listening...",
      badgeClass:
        "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]",
      orbRingClass: "border-[var(--accent)] bg-[var(--accent-soft)]",
    },
    thinking: {
      label: "Thinking...",
      badgeClass:
        "border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200",
      orbRingClass:
        "border-amber-400 bg-amber-50/70 dark:border-amber-500/70 dark:bg-amber-950/40",
    },
    speaking: {
      label: "Speaking...",
      badgeClass:
        "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]",
      orbRingClass: "border-[var(--accent)] bg-[var(--accent)]/15",
    },
    paused: {
      label: "Paused",
      badgeClass:
        "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
      orbRingClass:
        "border-zinc-300 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800/80",
    },
    ended: {
      label: "Call wrap-up",
      badgeClass:
        "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]",
      orbRingClass:
        "border-[var(--accent-border)] bg-[var(--accent-soft)]",
    },
  };

  const orbScale =
    callState === "listening"
      ? 1 + audioLevel * 0.22
      : callState === "speaking"
        ? 1.06
        : 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Talk to Bouncer Live"
    >
      <div className="flex h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-zinc-200/90 bg-white shadow-2xl sm:h-[700px] sm:max-h-[90dvh] sm:max-w-lg sm:rounded-3xl dark:border-zinc-800 dark:bg-[#151820]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200/80 px-4 py-3.5 sm:px-5 dark:border-zinc-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                Talk to Bouncer Live
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta[callState].badgeClass}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    callState === "listening" || callState === "speaking"
                      ? "animate-pulse bg-[var(--accent)]"
                      : callState === "thinking"
                        ? "animate-pulse bg-amber-500"
                        : "bg-zinc-400"
                  }`}
                />
                {statusMeta[callState].label}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">
                {formatCallDuration(callSeconds)}
              </span>{" "}
              · {isMockMode ? "Demo mode (0 credits)" : "Live Sarvam call"} ·{" "}
              <span className="tabular-nums">
                Turn {turnCount}/{MAX_USER_TURNS}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleEndCall}
            aria-label="Close live call"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        {/* Persona, language & cart context strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 bg-zinc-50/80 px-4 py-2 sm:px-5 dark:border-zinc-800/80 dark:bg-zinc-900/50">
          <div className="inline-flex shrink-0 rounded-full border border-zinc-200 bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-900" role="group" aria-label="Call persona">
            <button
              type="button"
              onClick={() => setPersona("friend")}
              aria-pressed={persona === "friend"}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                persona === "friend"
                  ? "bg-[var(--accent)] text-white"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
              }`}
            >
              Friend
            </button>
            <button
              type="button"
              onClick={() => setPersona("parent")}
              aria-pressed={persona === "parent"}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                persona === "parent"
                  ? "bg-[var(--accent)] text-white"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
              }`}
            >
              Desi Parent
            </button>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            {hasCartContext && (
              <span className="max-w-[140px] truncate rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)] sm:max-w-[180px]">
                {itemName.trim() || "Item"}
                {Number.isFinite(parsedPrice) && parsedPrice > 0
                  ? ` · ${formatINR(parsedPrice)}`
                  : ""}
              </span>
            )}

            <label className="flex shrink-0 items-center text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              <span className="sr-only">Call language</span>
              <select
                value={language}
                onChange={(e) => onLanguageChange(e.target.value as Language)}
                className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-800 focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Orb visualizer */}
        <div className="flex flex-col items-center justify-center px-4 pb-3 pt-4">
          <div className="relative flex h-24 w-24 items-center justify-center sm:h-28 sm:w-28">
            {(callState === "listening" || callState === "speaking") && (
              <span
                className="absolute inset-0 animate-ping rounded-full bg-[var(--accent)]/15"
                style={{ animationDuration: callState === "speaking" ? "1.3s" : "1.8s" }}
                aria-hidden="true"
              />
            )}
            {callState === "thinking" && (
              <span
                className="absolute inset-1 animate-spin rounded-full border-2 border-transparent border-t-amber-500"
                aria-hidden="true"
              />
            )}
            <div
              className={`relative flex h-20 w-20 items-center justify-center rounded-full border-2 transition-transform duration-150 ${statusMeta[callState].orbRingClass}`}
              style={{ transform: `scale(${orbScale})` }}
            >
              <svg
                className={`h-8 w-8 ${
                  callState === "thinking"
                    ? "text-amber-600 dark:text-amber-300"
                    : callState === "paused"
                      ? "text-zinc-500 dark:text-zinc-400"
                      : "text-[var(--accent)]"
                }`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {callState === "speaking" ? (
                  <>
                    <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </>
                ) : (
                  <>
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" x2="12" y1="19" y2="22" />
                  </>
                )}
              </svg>
            </div>
          </div>

          <p className="mt-1 text-center text-xs font-medium text-zinc-600 dark:text-zinc-300">
            {callState === "listening" &&
              (inFinalFiveSeconds ? (
                <span className="animate-pulse font-semibold text-amber-700 dark:text-amber-300">
                  Wrapping up this turn in {remainingTurnSeconds}s — keep going or pause
                </span>
              ) : (
                "Listening naturally — pause when you're done"
              ))}
            {callState === "thinking" &&
              (persona === "parent"
                ? "Desi Parent is judging your excuse..."
                : "Your friend is thinking it through...")}
            {callState === "speaking" && "Speaking — tap to interrupt anytime"}
            {callState === "paused" &&
              (needsContinueConfirm
                ? "Still there? Tap to continue whenever you're ready"
                : "Tap Speak Now or type a reply below")}
            {callState === "ended" &&
              "That's a wrap! Close the app or sleep on it for 48 hours."}
          </p>
        </div>

        {/* Transcript */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 sm:px-5">
          <div className="space-y-2.5">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      isUser
                        ? "rounded-br-md bg-[var(--accent)] text-white"
                        : "rounded-bl-md border border-zinc-200/80 bg-zinc-50 text-zinc-800 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-100"
                    }`}
                  >
                    <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide opacity-75">
                      {isUser
                        ? "You"
                        : persona === "parent"
                          ? "Desi Parent"
                          : "Friend"}
                    </p>
                    <p>{msg.content}</p>
                  </div>
                </div>
              );
            })}

            {callState === "thinking" && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 text-xs font-medium text-zinc-500 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-400">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.2s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.1s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400" />
                  Thinking
                </div>
              </div>
            )}

            <div ref={transcriptEndRef} />
          </div>
        </div>

        {/* Notices / errors */}
        {(error || notice || callState === "ended") && (
          <div className="space-y-2 px-4 pb-2 sm:px-5">
            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-rose-200/70 dark:bg-rose-950/50 dark:text-rose-200 dark:ring-rose-800/70">
                {error}
              </p>
            )}
            {notice && !error && (
              <p className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-text)]">
                {notice}
              </p>
            )}
          </div>
        )}

        {/* Controls footer */}
        <div className="border-t border-zinc-200/80 bg-zinc-50/70 px-4 py-3 sm:px-5 dark:border-zinc-800 dark:bg-zinc-900/50">
          {(showTextInput || micBlocked) && callState !== "ended" && (
            <form onSubmit={handleSendTextFallback} className="mb-2.5 flex gap-2">
              <input
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                placeholder="Type your message to Bouncer..."
                disabled={callState === "thinking"}
                className="min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              <button
                type="submit"
                disabled={!textDraft.trim() || callState === "thinking"}
                className="shrink-0 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                Send
              </button>
            </form>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {callState === "listening" ? (
              <button
                type="button"
                onClick={handleManualSendTurn}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
              >
                Send Turn
              </button>
            ) : callState === "ended" ? (
              <button
                type="button"
                onClick={handleEndCall}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
              >
                Done — Close Call
              </button>
            ) : (
              <button
                type="button"
                onClick={handleInterruptOrSpeak}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
              >
                {callState === "speaking"
                  ? "Tap to Interrupt"
                  : needsContinueConfirm
                    ? "Keep Talking"
                    : "Speak Now"}
              </button>
            )}

            {callState !== "ended" && (
              <>
                <button
                  type="button"
                  onClick={handlePauseToggle}
                  disabled={callState === "thinking"}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 transition hover:border-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  {callState === "paused" ? "Resume" : "Pause"}
                </button>

                <button
                  type="button"
                  onClick={() => setShowTextInput((prev) => !prev)}
                  title="Type instead of speaking"
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 transition hover:border-[var(--accent)] hover:text-[var(--accent-text)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  {showTextInput || micBlocked ? "Hide Type" : "Type"}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleEndCall}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91" />
                <line x1="22" x2="2" y1="2" y2="22" />
              </svg>
              End Call
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
