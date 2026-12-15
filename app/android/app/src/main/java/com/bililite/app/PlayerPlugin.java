package com.bililite.app;

import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 原生播放器桥（本机 0.4.72）：网页把 B 站 DASH 的视频/音频 URL 交给原生播放页，
 * 退出时把播放进度回传给网页（网页再把进度条挪回去）。
 */
@CapacitorPlugin(name = "NativePlayer")
public class PlayerPlugin extends Plugin {

  /** 打开原生播放页：{videoUrl, audioUrl?, title?, at?, rate?, referer?, ua?} → {position} */
  @PluginMethod
  public void open(PluginCall call) {
    String videoUrl = call.getString("videoUrl");
    if (videoUrl == null || videoUrl.isEmpty()) {
      call.reject("缺少视频地址");
      return;
    }
    Intent intent = new Intent(getContext(), PlayerActivity.class);
    intent.putExtra(PlayerActivity.EXTRA_VIDEO, videoUrl);
    intent.putExtra(PlayerActivity.EXTRA_AUDIO, call.getString("audioUrl", ""));
    // 0.4.111：线路列表（主线路 + 备份）；原生页主线路失败会自动换下一条
    intent.putStringArrayListExtra(PlayerActivity.EXTRA_VIDEO_LIST, stringList(call, "videoUrls", videoUrl));
    intent.putStringArrayListExtra(PlayerActivity.EXTRA_AUDIO_LIST, stringList(call, "audioUrls", call.getString("audioUrl", "")));
    intent.putExtra(PlayerActivity.EXTRA_TITLE, call.getString("title", ""));
    intent.putExtra(PlayerActivity.EXTRA_AT, call.getDouble("at", 0d));
    intent.putExtra(PlayerActivity.EXTRA_RATE, call.getDouble("rate", 1d));
    intent.putExtra(PlayerActivity.EXTRA_REFERER, call.getString("referer", "https://www.bilibili.com/"));
    intent.putExtra(PlayerActivity.EXTRA_UA, call.getString("ua", ""));
    try {
      startActivityForResult(call, intent, "openResult");
    } catch (Exception e) {
      call.reject("打开原生播放页失败：" + e.getMessage());
    }
  }

  @ActivityCallback
  private void openResult(PluginCall call, ActivityResult result) {
    if (call == null) return;
    JSObject res = new JSObject();
    double position = 0;
    String error = "";
    if (result != null && result.getResultCode() == android.app.Activity.RESULT_OK && result.getData() != null) {
      position = result.getData().getLongExtra(PlayerActivity.RESULT_POSITION, 0);
      String err = result.getData().getStringExtra(PlayerActivity.EXTRA_ERROR);
      if (err != null) error = err;
    }
    res.put("position", position);
    res.put("error", error);
    call.resolve(res);
  }

  // ================= 0.4.112：嵌入式 ExoPlayer =================
  // 画面（PlayerView/TextureView）垫在 WebView 的播放区下面（WebView 变透明），
  // 网页控制条、笔记、分P、简介都继续画在 WebView 里（在上面）。网页通过 embed* 方法遥控播放。
  private static final String EMBED_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
  private androidx.media3.exoplayer.ExoPlayer embedPlayer;
  private androidx.media3.ui.PlayerView embedView;
  private android.view.ViewGroup embedParent;
  private android.graphics.drawable.Drawable embedParentBg;
  private androidx.media3.datasource.DefaultHttpDataSource.Factory embedHttp;
  private final java.util.List<String> embedVideos = new java.util.ArrayList<>();
  private final java.util.List<String> embedAudios = new java.util.ArrayList<>();
  private int embedVi = 0;
  private int embedAi = 0;
  private String embedError = "";
  private float embedRate = 1f;
  private float embedVolume = 1f;
  private boolean embedMuted = false;

  private void runUi(Runnable r) {
    try {
      android.app.Activity a = getActivity();
      if (a != null) a.runOnUiThread(r);
      else r.run();
    } catch (Throwable t) {
      try { r.run(); } catch (Throwable ignored) {}
    }
  }

  private JSObject makeEmbedState() {
    JSObject res = new JSObject();
    try {
      if (embedPlayer != null) {
        long pos = embedPlayer.getCurrentPosition();
        long dur = embedPlayer.getDuration();
        long buf = embedPlayer.getBufferedPosition();
        res.put("position", pos < 0 ? 0d : pos / 1000.0);
        res.put("duration", dur < 0 || dur > 86400000L ? 0d : dur / 1000.0);
        res.put("buffered", buf < 0 || buf > 86400000L ? 0d : buf / 1000.0);
        res.put("isPlaying", embedPlayer.isPlaying());
        res.put("playWhenReady", embedPlayer.getPlayWhenReady());
        res.put("ended", embedPlayer.getPlaybackState() == androidx.media3.common.Player.STATE_ENDED);
      }
      res.put("error", embedError == null ? "" : embedError);
      res.put("ok", embedPlayer != null);
    } catch (Throwable e) {
      res.put("error", e == null ? "状态读取失败" : String.valueOf(e.getMessage()));
    }
    return res;
  }

  private void applyEmbedRect(JSObject r) {
    if (embedView == null || embedParent == null || r == null) return;
    try {
      float density = getContext().getResources().getDisplayMetrics().density;
      float x = (float) r.optDouble("x", 0d) * density;
      float y = (float) r.optDouble("y", 0d) * density;
      int w = (int) Math.max(0, Math.round(r.optDouble("w", 0d) * density));
      int h = (int) Math.max(0, Math.round(r.optDouble("h", 0d) * density));
      android.view.ViewGroup.LayoutParams lp = embedView.getLayoutParams();
      if (lp == null) {
        lp = new android.view.ViewGroup.LayoutParams(w, h);
        embedView.setLayoutParams(lp);
      } else {
        lp.width = w;
        lp.height = h;
      }
      embedView.setX(x);
      embedView.setY(y);
      embedView.requestLayout();
    } catch (Throwable ignored) {}
  }

  private void applyEmbedSource(double at) {
    if (embedPlayer == null || embedVideos.isEmpty()) return;
    int vIdx = Math.max(0, Math.min(embedVi, embedVideos.size() - 1));
    String vurl = embedVideos.get(vIdx);
    androidx.media3.exoplayer.source.MediaSource vsrc =
      new androidx.media3.exoplayer.source.ProgressiveMediaSource.Factory(embedHttp)
        .createMediaSource(androidx.media3.common.MediaItem.fromUri(android.net.Uri.parse(vurl)));
    androidx.media3.exoplayer.source.MediaSource src = vsrc;
    if (!embedAudios.isEmpty()) {
      int aIdx = Math.max(0, Math.min(embedAi, embedAudios.size() - 1));
      String aurl = embedAudios.get(aIdx);
      if (aurl != null && !aurl.isEmpty()) {
        androidx.media3.exoplayer.source.MediaSource asrc =
          new androidx.media3.exoplayer.source.ProgressiveMediaSource.Factory(embedHttp)
            .createMediaSource(androidx.media3.common.MediaItem.fromUri(android.net.Uri.parse(aurl)));
        src = new androidx.media3.exoplayer.source.MergingMediaSource(vsrc, asrc);
      }
    }
    embedPlayer.setMediaSource(src, true);
    embedPlayer.setPlaybackParameters(new androidx.media3.common.PlaybackParameters(embedRate));
    embedPlayer.setVolume(embedMuted ? 0f : embedVolume);
    embedPlayer.seekTo((long) (Math.max(0d, at) * 1000));
    embedPlayer.setPlayWhenReady(true);
    embedPlayer.prepare();
  }

  private void embedOnError(androidx.media3.common.PlaybackException error) {
    String m = error == null ? "未知错误" : error.getMessage();
    embedError = m == null ? "未知错误" : m;
    long posMs = 0;
    try {
      posMs = embedPlayer == null ? 0 : Math.max(0, embedPlayer.getCurrentPosition());
    } catch (Throwable ignored) {}
    boolean switched = false;
    if (embedVi + 1 < embedVideos.size()) {
      embedVi++;
      switched = true;
    } else if (embedAi + 1 < embedAudios.size()) {
      embedAi++;
      switched = true;
    }
    if (switched) {
      embedError = "";
      try {
        applyEmbedSource(posMs / 1000.0);
      } catch (Throwable ignored) {}
    }
  }

  private void embedStopInternal() {
    try {
      if (embedPlayer != null) embedPlayer.release();
    } catch (Throwable ignored) {}
    embedPlayer = null;
    try {
      if (embedView != null) {
        embedView.setPlayer(null);
        if (embedParent != null) embedParent.removeView(embedView);
      }
    } catch (Throwable ignored) {}
    embedView = null;
    try {
      if (embedParent != null) embedParent.setBackground(embedParentBg);
    } catch (Throwable ignored) {}
    embedParentBg = null;
    embedParent = null;
    embedVideos.clear();
    embedAudios.clear();
    embedVi = 0;
    embedAi = 0;
    embedError = "";
  }

  /** 启动嵌入式原生播放：{videoUrl, videoUrls?, audioUrl?, audioUrls?, at?, rate?, volume?, muted?, autoplay?, rect:{x,y,w,h}, bg?} */
  @PluginMethod
  public void embedStart(PluginCall call) {
    final String videoUrl = call.getString("videoUrl", "");
    final String audioUrl = call.getString("audioUrl", "");
    final double at = call.getDouble("at", 0d);
    final double rate = call.getDouble("rate", 1d);
    final double volume = call.getDouble("volume", 1d);
    final boolean muted = Boolean.TRUE.equals(call.getBoolean("muted", false));
    final String bg = call.getString("bg", "");
    final java.util.ArrayList<String> vl = stringList(call, "videoUrls", videoUrl);
    final java.util.ArrayList<String> al = stringList(call, "audioUrls", audioUrl);
    final com.getcapacitor.JSObject rect = call.getObject("rect");
    runUi(() -> {
      try {
        embedStopInternal();
        embedVideos.addAll(vl);
        embedAudios.addAll(al);
        embedRate = (float) (rate > 0 ? rate : 1d);
        embedVolume = (float) Math.max(0d, Math.min(1d, volume));
        embedMuted = muted;
        if (embedVideos.isEmpty()) {
          call.reject("没有视频地址");
          return;
        }
        android.webkit.WebView web = getBridge().getWebView();
        if (web == null) {
          call.reject("找不到网页视图");
          return;
        }
        android.view.ViewParent parent = web.getParent();
        if (!(parent instanceof android.view.ViewGroup)) {
          call.reject("找不到播放容器");
          return;
        }
        embedParent = (android.view.ViewGroup) parent;
        embedParentBg = embedParent.getBackground();
        try {
          if (bg != null && !bg.isEmpty()) embedParent.setBackgroundColor(android.graphics.Color.parseColor(bg));
        } catch (Throwable ignored) {}
        web.setBackgroundColor(android.graphics.Color.TRANSPARENT);
        // TextureView 版 PlayerView 只能从 XML 布局拿（setSurfaceType / SURFACE_TYPE_* 不是公开 API）
        androidx.media3.ui.PlayerView pv = (androidx.media3.ui.PlayerView)
          android.view.LayoutInflater.from(getContext()).inflate(R.layout.view_native_stage, null, false);
        pv.setUseController(false);
        pv.setResizeMode(androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_FIT);
        pv.setShutterBackgroundColor(android.graphics.Color.TRANSPARENT);
        embedView = pv;
        embedParent.addView(pv, 0, new android.view.ViewGroup.LayoutParams(0, 0));
        java.util.Map<String, String> headers = new java.util.HashMap<>();
        headers.put("Referer", "https://www.bilibili.com/");
        headers.put("User-Agent", EMBED_UA);
        embedHttp = new androidx.media3.datasource.DefaultHttpDataSource.Factory()
          .setUserAgent(EMBED_UA)
          .setDefaultRequestProperties(headers)
          .setAllowCrossProtocolRedirects(true);
        embedPlayer = new androidx.media3.exoplayer.ExoPlayer.Builder(getContext()).build();
        pv.setPlayer(embedPlayer);
        embedPlayer.addListener(new androidx.media3.common.Player.Listener() {
          @Override
          public void onPlayerError(androidx.media3.common.PlaybackException error) {
            embedOnError(error);
          }
        });
        applyEmbedRect(rect);
        applyEmbedSource(at);
        call.resolve(makeEmbedState());
      } catch (Throwable e) {
        embedStopInternal();
        call.reject("原生嵌入播放启动失败：" + (e == null ? "未知错误" : e.getMessage()));
      }
    });
  }

  @PluginMethod
  public void embedSetRect(PluginCall call) {
    com.getcapacitor.JSObject r = new com.getcapacitor.JSObject();
    r.put("x", call.getDouble("x", 0d));
    r.put("y", call.getDouble("y", 0d));
    r.put("w", call.getDouble("w", 0d));
    r.put("h", call.getDouble("h", 0d));
    runUi(() -> {
      applyEmbedRect(r);
      call.resolve();
    });
  }

  @PluginMethod
  public void embedPlay(PluginCall call) {
    runUi(() -> {
      try {
        if (embedPlayer != null) {
          if (embedPlayer.getPlaybackState() == androidx.media3.common.Player.STATE_ENDED) embedPlayer.seekTo(0);
          embedPlayer.setPlayWhenReady(true);
        }
      } catch (Throwable ignored) {}
      call.resolve();
    });
  }

  @PluginMethod
  public void embedPause(PluginCall call) {
    runUi(() -> {
      try {
        if (embedPlayer != null) embedPlayer.setPlayWhenReady(false);
      } catch (Throwable ignored) {}
      call.resolve();
    });
  }

  @PluginMethod
  public void embedSeek(PluginCall call) {
    final double sec = call.getDouble("sec", 0d);
    runUi(() -> {
      try {
        if (embedPlayer != null) embedPlayer.seekTo((long) (Math.max(0d, sec) * 1000));
      } catch (Throwable ignored) {}
      call.resolve();
    });
  }

  @PluginMethod
  public void embedSetRate(PluginCall call) {
    final double r = call.getDouble("rate", 1d);
    runUi(() -> {
      embedRate = (float) (r > 0 ? r : 1d);
      try {
        if (embedPlayer != null) embedPlayer.setPlaybackParameters(new androidx.media3.common.PlaybackParameters(embedRate));
      } catch (Throwable ignored) {}
      call.resolve();
    });
  }

  @PluginMethod
  public void embedSetVolume(PluginCall call) {
    final double v = call.getDouble("volume", 1d);
    runUi(() -> {
      embedVolume = (float) Math.max(0d, Math.min(1d, v));
      try {
        if (embedPlayer != null) embedPlayer.setVolume(embedMuted ? 0f : embedVolume);
      } catch (Throwable ignored) {}
      call.resolve();
    });
  }

  @PluginMethod
  public void embedSetMuted(PluginCall call) {
    final boolean m = Boolean.TRUE.equals(call.getBoolean("muted", false));
    runUi(() -> {
      embedMuted = m;
      try {
        if (embedPlayer != null) embedPlayer.setVolume(embedMuted ? 0f : embedVolume);
      } catch (Throwable ignored) {}
      call.resolve();
    });
  }

  @PluginMethod
  public void embedGetState(PluginCall call) {
    runUi(() -> call.resolve(makeEmbedState()));
  }

  @PluginMethod
  public void embedStop(PluginCall call) {
    runUi(() -> {
      embedStopInternal();
      call.resolve();
    });
  }

  @Override
  protected void handleOnDestroy() {
    try {
      runUi(this::embedStopInternal);
    } catch (Throwable ignored) {}
    super.handleOnDestroy();
  }

  /** 0.4.111：JS 传进来的地址数组 → ArrayList，空时退回单个地址 */
  private java.util.ArrayList<String> stringList(PluginCall call, String key, String fallback) {
    java.util.ArrayList<String> out = new java.util.ArrayList<>();
    try {
      com.getcapacitor.JSArray arr = call.getArray(key);
      if (arr != null) {
        for (int i = 0; i < arr.length(); i++) {
          String s = arr.getString(i);
          if (s != null && !s.isEmpty()) out.add(s);
        }
      }
    } catch (Throwable ignored) {}
    if (out.isEmpty() && fallback != null && !fallback.isEmpty()) out.add(fallback);
    return out;
  }
}
