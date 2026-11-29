package com.unscriptednitt.app;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;

/**
 * Short speech-to-text bursts for Word Forge (one sentence at a time).
 * Prefers the recogniser that runs on the phone (Android 12+); falls back to
 * the normal one, which may use the internet. Must be used on the main thread.
 */
final class ArenaSpeech {

    interface Sink { void send(JSONObject message); }

    private SpeechRecognizer rec;
    private Sink sink;
    private String lang = "en-IN";
    private boolean triedFallback = false;
    private long lastRms = 0;

    static boolean onDeviceAvailable(Context c) {
        return Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(c);
    }

    static boolean anyAvailable(Context c) {
        return onDeviceAvailable(c) || SpeechRecognizer.isRecognitionAvailable(c);
    }

    /** Starts listening. Returns false if this phone has no speech recogniser. */
    boolean start(Context c, String language, Sink out) {
        stop();
        sink = out;
        lang = language == null || language.isEmpty() ? "en-IN" : language;
        triedFallback = false;
        if (onDeviceAvailable(c)) return begin(c, true);
        if (SpeechRecognizer.isRecognitionAvailable(c)) return begin(c, false);
        return false;
    }

    private boolean begin(final Context c, boolean onDevice) {
        try {
            rec = onDevice && Build.VERSION.SDK_INT >= 31
                    ? SpeechRecognizer.createOnDeviceSpeechRecognizer(c)
                    : SpeechRecognizer.createSpeechRecognizer(c);
        } catch (Exception e) {
            rec = null;
            return false;
        }
        final boolean wasOnDevice = onDevice;
        rec.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle params) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onBufferReceived(byte[] buffer) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int eventType, Bundle params) { }

            @Override
            public void onRmsChanged(float rmsdB) {
                long now = System.currentTimeMillis();
                if (now - lastRms < 90) return;
                lastRms = now;
                emit("rms", (double) rmsdB, null);
            }

            @Override
            public void onError(int error) {
                // The on-device recogniser may not have this language yet: try the normal one once.
                if (wasOnDevice && !triedFallback && (error == 12 || error == 13) && SpeechRecognizer.isRecognitionAvailable(c)) {
                    triedFallback = true;
                    destroy();
                    if (begin(c, false)) return;
                }
                String why = (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) ? "nomatch" : "unavailable";
                emit("error", null, why);
                destroy();
            }

            @Override
            public void onPartialResults(Bundle partial) {
                ArrayList<String> list = partial.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (list != null && !list.isEmpty() && list.get(0) != null && !list.get(0).isEmpty()) emit("partial", null, list.get(0));
            }

            @Override
            public void onResults(Bundle results) {
                ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                try {
                    JSONObject m = new JSONObject();
                    m.put("type", "speech");
                    m.put("final", list == null || list.isEmpty() ? "" : list.get(0));
                    JSONArray alts = new JSONArray();
                    if (list != null) for (int i = 1; i < list.size(); i++) alts.put(list.get(i));
                    m.put("alts", alts);
                    if (sink != null) sink.send(m);
                } catch (Exception ignored) { /* never */ }
                destroy();
            }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, c.getPackageName());
        try {
            rec.startListening(i);
            return true;
        } catch (Exception e) {
            destroy();
            return false;
        }
    }

    private void emit(String key, Double number, String text) {
        if (sink == null) return;
        try {
            JSONObject m = new JSONObject();
            m.put("type", "speech");
            if (number != null) m.put(key, number); else m.put(key, text);
            sink.send(m);
        } catch (Exception ignored) { /* never */ }
    }

    private void destroy() {
        if (rec == null) return;
        try { rec.destroy(); } catch (Exception ignored) { /* already gone */ }
        rec = null;
    }

    /** Stops listening and frees the microphone. */
    void stop() {
        if (rec != null) {
            try { rec.cancel(); } catch (Exception ignored) { /* already stopped */ }
        }
        destroy();
    }
}
