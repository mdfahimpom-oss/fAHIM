import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Square, Volume2, VolumeX } from 'lucide-react';
import { AIOrb } from './AIOrb';
import { apiPostJson } from '../lib/api';
import type { AIProviderId, OrbMode } from '../types/studio';

interface VoiceStudioProps {
  provider: AIProviderId;
  model: string;
}

interface VoiceTurn {
  role: 'user' | 'assistant';
  text: string;
  source?: string;
}

const VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];

export function VoiceStudio({ provider, model }: VoiceStudioProps) {
  const [language, setLanguage] = useState<'en-US' | 'bn-BD'>('en-US');
  const [voiceName, setVoiceName] = useState('Kore');
  const [muted, setMuted] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [typedInput, setTypedInput] = useState('');
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [statusNote, setStatusNote] = useState('Tap the microphone or type to talk in English or Bengali.');
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number>(0);
  const audioLevelRef = useRef<number>(0);
  const speakingRef = useRef<boolean>(false);

  const orbMode: OrbMode = speaking ? 'speaking' : thinking ? 'thinking' : listening ? 'listening' : 'idle';

  useEffect(() => {
    speakingRef.current = speaking;
  }, [speaking]);

  // Live waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dataArr = new Uint8Array(64);
    let phase = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      let amp = audioLevelRef.current;
      if (analyserRef.current) {
        analyserRef.current.getByteFrequencyData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
        amp = sum / (dataArr.length * 255);
        audioLevelRef.current = amp;
        setAudioLevel(amp);
      } else if (speakingRef.current) {
        amp = 0.35 + Math.abs(Math.sin(phase * 1.6)) * 0.4;
      }

      phase += 0.08;
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#8B5CF6');
      grad.addColorStop(0.5, '#A855F7');
      grad.addColorStop(1, '#2563EB');

      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const norm = x / w;
        const env = Math.sin(norm * Math.PI);
        const y =
          h / 2 +
          Math.sin(norm * 14 + phase) * env * (6 + amp * 42) +
          Math.cos(norm * 24 - phase * 1.3) * env * (2 + amp * 16);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  const stopSpeaking = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  };

  const speakText = async (text: string) => {
    if (muted || !text.trim()) return;
    stopSpeaking();
    setSpeaking(true);
    try {
      const tts = await apiPostJson<{ base64: string; mimeType: string; model: string }>('/api/voice/tts', {
        text: text.slice(0, 1200),
        voice: voiceName,
        language,
      });
      const audio = new Audio(`data:${tts.mimeType};base64,${tts.base64}`);
      audioRef.current = audio;
      audio.onended = () => setSpeaking(false);
      audio.onerror = () => setSpeaking(false);
      await audio.play();
      setStatusNote(`Speaking via ${tts.model} (${voiceName})`);
    } catch {
      // Honest fallback to browser speech synthesis
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(text.slice(0, 600));
        utter.lang = language;
        utter.onend = () => setSpeaking(false);
        utter.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(utter);
        setStatusNote('Speaking via browser voice synthesis (Gemini TTS unavailable).');
      } else {
        setSpeaking(false);
      }
    }
  };

  const askVoiceAssistant = async (userText: string) => {
    const clean = userText.trim();
    if (!clean) return;
    setError(null);
    setThinking(true);
    setStatusNote('Thinking...');
    const nextHistory: VoiceTurn[] = [...turns, { role: 'user', text: clean }];
    setTurns(nextHistory);

    try {
      const res = await apiPostJson<{ text: string; model: string }>('/api/chat', {
        provider,
        model,
        systemInstruction:
          language === 'bn-BD'
            ? 'You are 〆VIP FAHIM〆 AI voice assistant. Respond concisely, naturally, and warmly in Bengali suitable for spoken playback. No markdown tables or raw code blocks.'
            : 'You are 〆VIP FAHIM〆 AI voice assistant. Respond concisely and naturally in English suitable for spoken playback. Avoid raw markdown symbols.',
        messages: nextHistory.map((t) => ({ role: t.role, text: t.text })),
      });
      setTurns((prev) => [...prev, { role: 'assistant', text: res.text, source: res.model }]);
      setThinking(false);
      await speakText(res.text);
    } catch (err) {
      setThinking(false);
      setError(err instanceof Error ? err.message : 'Voice response failed.');
      setStatusNote('Ready.');
    }
  };

  const stopMic = () => {
    mediaRecorderRef.current?.stop();
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    analyserRef.current = null;
    setListening(false);
    setAudioLevel(0);
    audioLevelRef.current = 0;
  };

  const startMic = async () => {
    stopSpeaking();
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      analyserRef.current = analyser;

      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 1000) return;
        setThinking(true);
        setStatusNote('Transcribing voice with Gemini...');
        try {
          const form = new FormData();
          form.append('audio', blob, 'voice.webm');
          const res = await fetch('/api/voice/transcribe', { method: 'POST', body: form });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Transcription failed');
          if (data.text?.trim()) {
            await askVoiceAssistant(data.text.trim());
          } else {
            setThinking(false);
            setStatusNote('No speech detected. Please try again.');
          }
        } catch (err) {
          setThinking(false);
          setError(err instanceof Error ? err.message : 'Transcription error.');
          setStatusNote('Ready.');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setListening(true);
      setStatusNote(
        language === 'bn-BD'
          ? 'Listening in Bengali... click stop when finished.'
          : 'Listening in English... click stop when finished.'
      );
    } catch {
      setError('Microphone permission denied or unavailable in this browser.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">AI Voice Assistant</h1>
          <p className="text-sm text-slate-400 mt-1">
            Speak in Bengali or English with live waveform audio, Gemini transcription, and natural speech playback.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setLanguage('en-US')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                language === 'en-US' ? 'bg-[#8B5CF6]/30 text-white' : 'text-slate-400'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('bn-BD')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                language === 'bn-BD' ? 'bg-[#8B5CF6]/30 text-white' : 'text-slate-400'
              }`}
            >
              বাংলা
            </button>
          </div>
          <select
            value={voiceName}
            onChange={(e) => setVoiceName(e.target.value)}
            className="h-9 px-2.5 rounded-lg bg-white/[0.05] border border-white/[0.1] text-xs text-white"
          >
            {VOICES.map((v) => (
              <option key={v} value={v} className="bg-[#0d0d1a]">
                Voice: {v}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Center Orb + Waveform Stage */}
      <div className="glass-panel rounded-3xl p-6 sm:p-8 flex flex-col items-center space-y-5">
        <AIOrb mode={orbMode} audioLevel={audioLevel} size="md" />

        <canvas ref={canvasRef} width={520} height={84} className="w-full max-w-lg h-20" />

        <p className="text-xs text-slate-300 text-center">{statusNote}</p>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMuted((v) => !v)}
            aria-label={muted ? 'Unmute AI voice' : 'Mute AI voice'}
            className="p-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-slate-200 cursor-pointer"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={listening ? stopMic : startMic}
            className={`px-7 py-3.5 rounded-full font-semibold text-sm inline-flex items-center gap-2 transition-all cursor-pointer ${
              listening
                ? 'bg-red-500 hover:bg-red-600 text-white'
                : 'bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110 text-white shadow-[0_0_28px_rgba(139,92,246,0.45)]'
            }`}
          >
            {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            <span>{listening ? 'Stop Recording' : 'Start Speaking'}</span>
          </button>

          {speaking && (
            <button
              type="button"
              onClick={stopSpeaking}
              className="inline-flex items-center gap-1.5 px-4 py-3 rounded-full bg-white/[0.08] border border-white/[0.12] text-xs font-medium text-white cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop AI</span>
            </button>
          )}
        </div>

        {/* Text fallback input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = typedInput;
            setTypedInput('');
            askVoiceAssistant(v);
          }}
          className="w-full max-w-lg flex items-center gap-2 pt-2"
        >
          <input
            type="text"
            value={typedInput}
            onChange={(e) => setTypedInput(e.target.value)}
            placeholder={language === 'bn-BD' ? 'বাংলায় লিখুন এবং AI থেকে উত্তর শুনুন...' : 'Or type a message for spoken AI reply...'}
            className="flex-1 h-10 px-4 rounded-xl bg-black/40 border border-white/[0.1] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]/60"
          />
          <button
            type="submit"
            disabled={!typedInput.trim() || thinking}
            className="p-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] text-white disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Transcript */}
      {turns.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-white">Conversation Transcript</h2>
          <div className="space-y-2.5">
            {turns.map((t, i) => (
              <div
                key={i}
                className={`p-4 rounded-xl border text-sm leading-relaxed ${
                  t.role === 'user'
                    ? 'bg-[#8B5CF6]/15 border-[#8B5CF6]/30 text-white'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-200'
                }`}
              >
                <p className="text-[11px] text-slate-400 mb-1">
                  {t.role === 'user' ? 'You' : `〆VIP FAHIM〆 AI${t.source ? ` · ${t.source}` : ''}`}
                </p>
                <p>{t.text}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
