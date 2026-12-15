package com.bililite.app;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.media.AudioManager;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 朗读插件（本机定制 0.4.89）：用系统 TTS 读英文名句。
 *
 * 0.4.89 新增：
 * 1. 设置 AudioAttributes（辅助功能/语音），部分 ROM 不设就「返回成功但没声音」；
 * 2. 调用后等 onStart，1.6 秒内没真正开始 → 返回「引擎没出声」，界面据此跳语音设置；
 * 3. openSettings 尝试多个入口，并把结果（成功/失败原因）返回给 JS，不再静默失败。
 */
@CapacitorPlugin(name = "Speech")
public class SpeechPlugin extends Plugin {

  private TextToSpeech tts = null;
  private volatile boolean ready = false;
  private volatile boolean failed = false;
  private volatile String error = null;
  private volatile String engineName = "";
  private volatile String langUsed = "";
  private final List<PluginCall> waiting = new ArrayList<>();
  private final Map<String, PluginCall> pending = Collections.synchronizedMap(new HashMap<>());
  private final Set<String> started = Collections.synchronizedSet(new HashSet<>());
  private final Handler main = new Handler(Looper.getMainLooper());

  @Override
  public void load() {
    try {
      tts = new TextToSpeech(getContext(), status -> {
        if (status != TextToSpeech.SUCCESS || tts == null) {
          failed = true;
          error = "系统语音引擎初始化失败（可能没装文字转语音引擎）";
          return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
          try {
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build();
            tts.setAudioAttributes(attrs);
          } catch (Throwable ignored) {
          }
        }
        Locale[] tries = new Locale[] { Locale.US, Locale.UK, Locale.ENGLISH, Locale.getDefault() };
        String used = "";
        for (Locale l : tries) {
          int r = tts.setLanguage(l);
          if (r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED) {
            used = l.toString();
            break;
          }
        }
        langUsed = used;
        if (used.isEmpty()) {
          failed = true;
          error = "手机没有可用的英语语音（设置 → 无障碍 → 文字转语音 → 安装语音数据）";
          return;
        }
        try {
          tts.setSpeechRate(1.0f);
          tts.setPitch(1.0f);
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            engineName = tts.getDefaultEngine();
          }
          tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String utteranceId) {
              started.add(utteranceId);
              PluginCall c = pending.remove(utteranceId);
              if (c != null) {
                JSObject out = new JSObject();
                out.put("ok", true);
                out.put("lang", langUsed);
                try {
                  c.resolve(out);
                } catch (Throwable ignored) {
                }
              }
            }

            @Override
            public void onDone(String utteranceId) {
            }

            @Override
            public void onError(String utteranceId) {
              PluginCall c = pending.remove(utteranceId);
              if (c != null) {
                JSObject out = new JSObject();
                out.put("ok", false);
                out.put("reason", "语音引擎报错（可能缺少语音数据）");
                try {
                  c.resolve(out);
                } catch (Throwable ignored) {
                }
              }
            }
          });
          ready = true;
          flushWaiting();
        } catch (Throwable e) {
          failed = true;
          error = "系统语音引擎不可用：" + e.getMessage();
        }
      });
    } catch (Throwable e) {
      failed = true;
      error = "系统语音引擎不可用：" + e.getMessage();
    }
  }

  private synchronized void flushWaiting() {
    List<PluginCall> list = new ArrayList<>(waiting);
    waiting.clear();
    for (PluginCall c : list) doSpeak(c);
  }

  @Override
  protected void handleOnDestroy() {
    if (tts != null) {
      try {
        tts.stop();
        tts.shutdown();
      } catch (Throwable ignored) {
      }
      tts = null;
    }
    super.handleOnDestroy();
  }

  @PluginMethod
  public void speak(PluginCall call) {
    String text = call.getString("text", "");
    if (text == null || text.trim().isEmpty()) {
      call.reject("没有要朗读的文字");
      return;
    }
    if (failed) {
      resolveFail(call);
      return;
    }
    if (!ready || tts == null) {
      synchronized (this) {
        waiting.add(call);
      }
      return;
    }
    doSpeak(call);
  }

  private void doSpeak(PluginCall call) {
    String text = call.getString("text", "");
    double rate = 1.0;
    Double r = call.getDouble("rate");
    if (r != null) rate = r;
    try {
      tts.setSpeechRate((float) Math.max(0.3, Math.min(2.0, rate)));
      String utt = "quote-" + System.nanoTime();
      final AtomicBoolean resolved = new AtomicBoolean(false);
      pending.put(utt, call);
      int code = tts.speak(text == null ? "" : text, TextToSpeech.QUEUE_FLUSH, null, utt);
      if (code != TextToSpeech.SUCCESS) {
        pending.remove(utt);
        JSObject out = new JSObject();
        out.put("ok", false);
        out.put("reason", "系统拒绝了朗读请求（code " + code + "）");
        call.resolve(out);
        return;
      }
      // 1.6 秒内没有 onStart：认为引擎没出声（常见于没装语音数据/静音流）
      main.postDelayed(() -> {
        if (started.contains(utt)) return;
        if (!resolved.compareAndSet(false, true)) return;
        PluginCall still = pending.remove(utt);
        if (still == null) return;
        try {
          if (tts != null) tts.stop();
        } catch (Throwable ignored) {
        }
        JSObject out = new JSObject();
        out.put("ok", false);
        out.put("reason", "语音引擎没有出声（可能缺少语音数据，点一次会打开语音设置）");
        try {
          still.resolve(out);
        } catch (Throwable ignored) {
        }
      }, 1600);
    } catch (Throwable e) {
      JSObject out = new JSObject();
      out.put("ok", false);
      out.put("reason", "朗读失败：" + e.getMessage());
      call.resolve(out);
    }
  }

  private void resolveFail(PluginCall call) {
    JSObject out = new JSObject();
    out.put("ok", false);
    out.put("reason", error == null ? "系统语音引擎不可用" : error);
    call.resolve(out);
  }

  @PluginMethod
  public void stop(PluginCall call) {
    try {
      if (tts != null) tts.stop();
    } catch (Throwable ignored) {
    }
    synchronized (this) {
      pending.clear();
      started.clear();
      waiting.clear();
    }
    call.resolve();
  }

  @PluginMethod
  public void status(PluginCall call) {
    JSObject out = new JSObject();
    out.put("ready", ready);
    out.put("failed", failed);
    out.put("engine", engineName);
    out.put("lang", langUsed);
    out.put("error", error == null ? "" : error);
    call.resolve(out);
  }

  /** 跳到系统「文字转语音」设置页（装语音数据用），并把成功/失败原因返回给 JS */
  @PluginMethod
  public void openSettings(PluginCall call) {
    String[] actions = new String[] {
      "com.android.settings.TTS_SETTINGS",
      Settings.ACTION_ACCESSIBILITY_SETTINGS,
      Settings.ACTION_SETTINGS,
    };
    for (String action : actions) {
      try {
        Intent i = new Intent(action);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        JSObject out = new JSObject();
        out.put("ok", true);
        out.put("via", action);
        call.resolve(out);
        return;
      } catch (Throwable ignored) {
      }
    }
    JSObject out = new JSObject();
    out.put("ok", false);
    out.put("reason", "这台设备打不开系统语音设置页");
    call.resolve(out);
  }

  /** 列出设备上安装的所有 TTS 引擎（含默认引擎标记），用于排查/自检 */
  @PluginMethod
  public void engines(PluginCall call) {
    JSArray arr = new JSArray();
    String def = engineName == null ? "" : engineName;
    try {
      Intent intent = new Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE);
      List<ResolveInfo> list = getContext().getPackageManager().queryIntentServices(intent, 0);
      for (ResolveInfo ri : list) {
        if (ri.serviceInfo == null || ri.serviceInfo.packageName == null) continue;
        JSObject o = new JSObject();
        o.put("pkg", ri.serviceInfo.packageName);
        o.put("isDefault", ri.serviceInfo.packageName.equals(def));
        arr.put(o);
      }
    } catch (Throwable ignored) {
    }
    JSObject out = new JSObject();
    out.put("engines", arr);
    try {
      AudioManager am = (AudioManager) getContext().getSystemService(android.content.Context.AUDIO_SERVICE);
      if (am != null) {
        out.put("musicVolume", am.getStreamVolume(AudioManager.STREAM_MUSIC));
        out.put("musicMax", am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
      }
    } catch (Throwable ignored) {
    }
    call.resolve(out);
  }

  /** 朗读自检：依次用设备上的各个 TTS 引擎试读同一句英文，第一个真正出声的引擎返回成功 */
  @PluginMethod
  public void selfTest(PluginCall call) {
    final String text = "It's never too late to learn.";
    List<String> pkgs = new ArrayList<>();
    try {
      Intent intent = new Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE);
      for (ResolveInfo ri : getContext().getPackageManager().queryIntentServices(intent, 0)) {
        if (ri.serviceInfo != null && ri.serviceInfo.packageName != null) pkgs.add(ri.serviceInfo.packageName);
      }
    } catch (Throwable ignored) {
    }
    String def = engineName == null ? "" : engineName;
    if (def != null && !def.isEmpty()) {
      pkgs.remove(def);
      pkgs.add(0, def);
    }
    final JSArray tried = new JSArray();
    tryOneEngine(pkgs, 0, call, tried, text);
  }

  private void tryOneEngine(final List<String> pkgs, final int idx, final PluginCall call, final JSArray tried, final String text) {
    if (idx >= pkgs.size()) {
      JSObject out = new JSObject();
      out.put("ok", false);
      out.put("reason", "所有语音引擎都没出声（可能都没装英语语音数据）");
      out.put("tried", tried);
      call.resolve(out);
      return;
    }
    final String pkg = pkgs.get(idx);
    final TextToSpeech[] box = new TextToSpeech[1];
    final AtomicBoolean finished = new AtomicBoolean(false);
    final Runnable nextStep = () -> {
      try {
        TextToSpeech p = box[0];
        if (p != null) {
          try {
            p.stop();
            p.shutdown();
          } catch (Throwable ignored) {
          }
        }
      } catch (Throwable ignored) {
      }
      JSObject one = new JSObject();
      one.put("pkg", pkg);
      one.put("ok", false);
      tried.put(one);
      tryOneEngine(pkgs, idx + 1, call, tried, text);
    };
    try {
      box[0] = new TextToSpeech(getContext(), status -> {
        if (finished.get()) return;
        if (status != TextToSpeech.SUCCESS || box[0] == null) {
          nextStep.run();
          return;
        }
        final TextToSpeech p = box[0];
        int lr = p.setLanguage(Locale.US);
        if (lr == TextToSpeech.LANG_MISSING_DATA || lr == TextToSpeech.LANG_NOT_SUPPORTED) lr = p.setLanguage(Locale.UK);
        if (lr == TextToSpeech.LANG_MISSING_DATA || lr == TextToSpeech.LANG_NOT_SUPPORTED) lr = p.setLanguage(Locale.ENGLISH);
        if (lr == TextToSpeech.LANG_MISSING_DATA || lr == TextToSpeech.LANG_NOT_SUPPORTED) {
          nextStep.run();
          return;
        }
        final String langTag = p.getLanguage() == null ? "" : p.getLanguage().toLanguageTag();
        p.setSpeechRate(1.0f);
        final String utt = "selftest-" + System.nanoTime();
        p.setOnUtteranceProgressListener(new UtteranceProgressListener() {
          @Override
          public void onStart(String id) {
            if (!finished.compareAndSet(false, true)) return;
            JSObject ok = new JSObject();
            ok.put("ok", true);
            ok.put("engine", pkg);
            ok.put("lang", langTag);
            ok.put("tried", tried);
            call.resolve(ok);
            try {
              p.stop();
              p.shutdown();
            } catch (Throwable ignored) {
            }
          }

          @Override
          public void onDone(String id) {
          }

          @Override
          public void onError(String id) {
            if (finished.compareAndSet(false, true)) nextStep.run();
          }
        });
        int code = p.speak(text, TextToSpeech.QUEUE_FLUSH, null, utt);
        if (code != TextToSpeech.SUCCESS) {
          if (finished.compareAndSet(false, true)) nextStep.run();
          return;
        }
        main.postDelayed(() -> {
          if (finished.compareAndSet(false, true)) nextStep.run();
        }, 1800);
      }, pkg);
    } catch (Throwable e) {
      nextStep.run();
    }
  }
}
